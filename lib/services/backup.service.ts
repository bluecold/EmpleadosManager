import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { invalidateCache } from "@/lib/server-cache";

const BACKUP_FORMAT = "empleadosmanager-respaldo";
const BACKUP_VERSION = 1;
const MAX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024;
const INSERT_CHUNK = 500;
const TX_OPTIONS = { maxWait: 10_000, timeout: 55_000 };

/** Parámetros, feriados y datos de base, en orden de dependencias (padres primero). */
const CONFIG_TABLES = ["globalSettings", "performanceConfig", "holiday"] as const;
const STRUCTURE_TABLES = [
  "branch",
  "branchShiftTemplate",
  "employee",
  "salaryHistory",
  "employeeWorkSchedule",
] as const;
const MOVEMENT_TABLES = [
  "plannedShift",
  "compensatoryAdjustment",
  "scheduleAttendance",
  "vacationRecord",
  "advanceBonus",
  "payroll",
  "payrollItem",
  "payrollItemBranchShare",
  "payrollPayment",
  "branchMonthlySales",
  "sellerPerformanceReview",
] as const;

/** Tablas que se reemplazan al restaurar. `appUser` se trata aparte (ver `restoreBackup`). */
export const DATA_TABLES = [...CONFIG_TABLES, ...STRUCTURE_TABLES, ...MOVEMENT_TABLES] as const;
export const BACKUP_TABLES = [...DATA_TABLES, "appUser"] as const;

type BackupTable = (typeof BACKUP_TABLES)[number];
type Row = Record<string, unknown>;

export interface BackupFile {
  format: string;
  version: number;
  createdAt: string;
  tables: Partial<Record<BackupTable, Row[]>>;
}

interface TableDelegate {
  findMany(): Promise<Row[]>;
  createMany(args: { data: Row[] }): Promise<unknown>;
  deleteMany(): Promise<unknown>;
}

/** Acceso genérico por nombre de modelo (los nombres salen de las listas de arriba). */
function delegate(tx: Prisma.TransactionClient, table: BackupTable): TableDelegate {
  return tx[table] as unknown as TableDelegate;
}

function invalidateAll() {
  invalidateCache(
    "app-users",
    "settings",
    "branches",
    "holidays",
    "employees",
    "planning",
    "attendance",
    "vacations",
    "advances",
    "payroll",
    "performance",
  );
}

// ── Respaldo ─────────────────────────────────────────────────────────────────

/** Copia completa de la base (JSON comprimido), leída en un único instante consistente. */
export async function createBackup(): Promise<Buffer> {
  const tables = await prisma.$transaction(
    async (tx) => {
      const result: BackupFile["tables"] = {};
      for (const table of BACKUP_TABLES) {
        result[table] = await delegate(tx, table).findMany();
      }
      return result;
    },
    { ...TX_OPTIONS, isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );

  const file: BackupFile = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    tables,
  };
  return promisify(gzip)(JSON.stringify(file));
}

/** "respaldo-sueldos-2026-12-28-1530.json.gz", en hora argentina. */
export function backupFileName(now: Date = new Date()): string {
  const stamp = new Date(now.getTime() - 3 * 3_600_000).toISOString();
  return `respaldo-sueldos-${stamp.slice(0, 10)}-${stamp.slice(11, 16).replace(":", "")}.json.gz`;
}

// ── Restauración ─────────────────────────────────────────────────────────────

/** Descomprime y valida un respaldo. Lanza un error legible si el archivo no sirve. */
export async function parseBackup(content: Uint8Array): Promise<BackupFile> {
  let data: unknown;
  try {
    const json = await promisify(gunzip)(content, { maxOutputLength: MAX_UNCOMPRESSED_BYTES });
    data = JSON.parse(json.toString("utf8"));
  } catch {
    throw new Error("El archivo está dañado o no es un respaldo de esta app (.json.gz).");
  }

  const file = data as Partial<BackupFile> | null;
  if (file?.format !== BACKUP_FORMAT || !file.tables || typeof file.tables !== "object") {
    throw new Error("El archivo no es un respaldo de esta app.");
  }
  if (file.version !== BACKUP_VERSION) {
    throw new Error("El respaldo es de una versión de la app que no se puede restaurar.");
  }
  const known: readonly string[] = BACKUP_TABLES;
  for (const [table, rows] of Object.entries(file.tables)) {
    if (!known.includes(table) || !Array.isArray(rows)) {
      throw new Error("El respaldo tiene datos que esta versión de la app no reconoce.");
    }
  }
  return file as BackupFile;
}

/** Prisma no acepta `null` en campos JSON: los vacíos se omiten y quedan en NULL. */
function withoutNulls(row: Row): Row {
  return Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null));
}

/**
 * Reemplaza todos los datos por los del respaldo, en una transacción: si algo
 * falla, queda todo como estaba.
 *
 * Los usuarios actuales nunca se borran ni cambian de permisos, para no dejar
 * afuera a quien restaura ni reactivar accesos dados de baja. Los que solo
 * están en el respaldo vuelven desactivados.
 */
export async function restoreBackup(file: BackupFile): Promise<void> {
  try {
    await prisma.$transaction(async (tx) => {
      const currentUsers = await tx.appUser.findMany();

      for (const table of DATA_TABLES.toReversed()) {
        await delegate(tx, table).deleteMany();
      }
      for (const table of DATA_TABLES) {
        const rows = (file.tables[table] ?? []).map(withoutNulls);
        for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
          await delegate(tx, table).createMany({ data: rows.slice(i, i + INSERT_CHUNK) });
        }
      }

      // Al borrar las sucursales, los encargados quedaron sin la suya: se la devuelve.
      const branchIds = new Set((file.tables.branch ?? []).map((b) => b.id));
      const backupUsers = (file.tables.appUser ?? []) as unknown as typeof currentUsers;
      for (const user of currentUsers) {
        const saved = backupUsers.find((b) => b.email === user.email);
        const branchId = [user.branchId, saved?.branchId].find((id) => id && branchIds.has(id));
        if (branchId) await tx.appUser.update({ where: { id: user.id }, data: { branchId } });
      }
      const missing = backupUsers.filter(
        (b) =>
          !currentUsers.some(
            (u) =>
              u.id === b.id ||
              u.email === b.email ||
              (u.supabaseUserId && u.supabaseUserId === b.supabaseUserId),
          ),
      );
      if (missing.length > 0) {
        await tx.appUser.createMany({ data: missing.map((u) => ({ ...u, active: false })) });
      }
    }, TX_OPTIONS);
  } catch (e) {
    console.error("Error al restaurar el respaldo:", e);
    throw new Error("No se pudo restaurar el respaldo. No se modificó ningún dato.");
  } finally {
    invalidateAll();
  }
}

// ── Limpieza ─────────────────────────────────────────────────────────────────

export type ResetScope = "movements" | "all";

/**
 * Borra datos para empezar de cero.
 * - `movements`: planificación, asistencia, vacaciones, adelantos, liquidaciones y ventas.
 * - `all`: además, empleados y sucursales.
 * Siempre conserva parámetros, feriados y usuarios. Los certificados adjuntos
 * quedan en Storage para que un respaldo anterior se pueda restaurar completo.
 */
export async function resetData(scope: ResetScope): Promise<void> {
  const tables =
    scope === "all" ? [...STRUCTURE_TABLES, ...MOVEMENT_TABLES] : [...MOVEMENT_TABLES];
  try {
    await prisma.$transaction(async (tx) => {
      for (const table of tables.toReversed()) {
        await delegate(tx, table).deleteMany();
      }
    }, TX_OPTIONS);
  } catch (e) {
    console.error("Error al borrar los datos:", e);
    throw new Error("No se pudieron borrar los datos. No se modificó nada.");
  } finally {
    invalidateAll();
  }
}
