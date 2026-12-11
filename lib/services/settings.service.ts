import type { AttendanceBonusType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { cachedQuery, invalidateCache } from "@/lib/server-cache";

/** Parámetros globales (singleton id=1). Crea el registro con defaults si falta. */
export async function getSettings() {
  return cachedQuery(
    "settings:1",
    ["settings"],
    async () => {
      const existing = await prisma.globalSettings.findUnique({ where: { id: 1 } });
      if (existing) return existing;
      return prisma.globalSettings.create({ data: { id: 1 } });
    },
    300_000,
  );
}

export interface SettingsInput {
  businessName: string;
  businessLegalName: string | null;
  receiptFooter: string;
  attendanceBonusType: AttendanceBonusType;
  /** String normalizado para Decimal (ej. "8.33"). */
  attendanceBonusValue: string;
  maxUnjustifiedAbsences: number;
  maxLateArrivals: number;
  /** String normalizado para Decimal (ej. "25"). */
  holidayDivisorMonthly: string;
  sacMonths: number[];
}

export function validateSettings(input: SettingsInput): void {
  if (!input.businessName.trim()) throw new Error("El nombre del comercio es obligatorio.");
  if (!input.receiptFooter.trim()) throw new Error("El texto del comprobante es obligatorio.");

  const bonus = Number(input.attendanceBonusValue);
  if (!Number.isFinite(bonus) || bonus < 0) {
    throw new Error("El valor de presentismo debe ser mayor o igual a 0.");
  }
  if (input.attendanceBonusType === "percentage" && bonus > 100) {
    throw new Error("El porcentaje de presentismo no puede superar el 100%.");
  }

  if (!Number.isInteger(input.maxUnjustifiedAbsences) || input.maxUnjustifiedAbsences < 0) {
    throw new Error("El máximo de faltas injustificadas debe ser un entero ≥ 0.");
  }
  if (!Number.isInteger(input.maxLateArrivals) || input.maxLateArrivals < 0) {
    throw new Error("El máximo de llegadas tarde debe ser un entero ≥ 0.");
  }

  const divisor = Number(input.holidayDivisorMonthly);
  if (!Number.isFinite(divisor) || divisor <= 0) {
    throw new Error("El divisor de feriado mensual debe ser mayor a 0 (ej. 25 o 30).");
  }

  if (input.sacMonths.length === 0) {
    throw new Error("Marcá al menos un mes de pago de SAC (aguinaldo).");
  }
  if (input.sacMonths.some((m) => m < 1 || m > 12)) {
    throw new Error("Los meses de SAC deben estar entre 1 y 12.");
  }
}

export async function updateSettings(input: SettingsInput) {
  validateSettings(input);
  const sacMonths = [...new Set(input.sacMonths)].sort((a, b) => a - b);
  const updated = await prisma.globalSettings.upsert({
    where: { id: 1 },
    update: { ...input, sacMonths },
    create: { id: 1, ...input, sacMonths },
  });
  invalidateCache("settings");
  return updated;
}
