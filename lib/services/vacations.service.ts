import { prisma } from "@/lib/prisma";
import { inclusiveDays } from "@/lib/dates";
import { cachedQuery, invalidateCache } from "@/lib/server-cache";
import { dateRangesOverlap } from "@/domain/week";
import { assertRangeChangeOpen } from "@/lib/services/period-lock.service";
import {
  seniorityYears,
  suggestedVacationDays,
  vacationDaysInPeriod,
} from "@/domain/vacation";

export interface VacationInput {
  employeeId: string;
  startDate: Date;
  endDate: Date;
  notes: string | null;
}

const vacationInclude = {
  employee: {
    select: {
      id: true,
      fullName: true,
      hireDate: true,
      payType: true,
      branch: { select: { id: true, name: true } },
    },
  },
} as const;

async function validate(
  input: VacationInput,
  excludeId?: string,
): Promise<{ employee: { id: string; hireDate: Date } }> {
  if (input.endDate < input.startDate) {
    throw new Error("La fecha de fin no puede ser anterior a la de inicio.");
  }
  const employee = await prisma.employee.findUnique({
    where: { id: input.employeeId },
    select: { id: true, hireDate: true },
  });
  if (!employee) throw new Error("El empleado seleccionado no existe.");
  if (input.startDate < employee.hireDate) {
    throw new Error("Las vacaciones no pueden empezar antes de la fecha de ingreso.");
  }
  const overlaps = await prisma.vacationRecord.findMany({
    where: { employeeId: input.employeeId, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { startDate: true, endDate: true },
  });
  const clash = overlaps.find((v) =>
    dateRangesOverlap(v.startDate, v.endDate, input.startDate, input.endDate),
  );
  if (clash) {
    throw new Error(
      "Ese período se superpone con unas vacaciones ya registradas para el empleado.",
    );
  }
  // Integridad con la asistencia: no puede haber días trabajados dentro de las vacaciones.
  const worked = await prisma.scheduleAttendance.count({
    where: {
      employeeId: input.employeeId,
      status: "worked",
      date: { gte: input.startDate, lte: input.endDate },
    },
  });
  if (worked > 0) {
    throw new Error(
      "Hay días marcados como trabajados dentro de ese período. Eliminá (o corregí) esos registros de asistencia antes de cargar las vacaciones.",
    );
  }
  return { employee };
}

async function getVacationRange(id: string) {
  const current = await prisma.vacationRecord.findUnique({
    where: { id },
    select: { employeeId: true, startDate: true, endDate: true },
  });
  if (!current) throw new Error("El registro de vacaciones no existe.");
  return current;
}

export async function createVacation(input: VacationInput) {
  await validate(input);
  await assertRangeChangeOpen(null, input);
  const created = await prisma.vacationRecord.create({
    data: {
      employeeId: input.employeeId,
      startDate: input.startDate,
      endDate: input.endDate,
      daysCount: inclusiveDays(input.startDate, input.endDate),
      notes: input.notes,
    },
    include: vacationInclude,
  });
  invalidateCache("vacations", "attendance");
  return created;
}

export async function updateVacation(id: string, input: VacationInput) {
  await validate(input, id);
  const current = await getVacationRange(id);
  if (current.employeeId === input.employeeId) {
    await assertRangeChangeOpen(current, input);
  } else {
    await assertRangeChangeOpen(current, null);
    await assertRangeChangeOpen(null, input);
  }
  const updated = await prisma.vacationRecord.update({
    where: { id },
    data: {
      employeeId: input.employeeId,
      startDate: input.startDate,
      endDate: input.endDate,
      daysCount: inclusiveDays(input.startDate, input.endDate),
      notes: input.notes,
    },
    include: vacationInclude,
  });
  invalidateCache("vacations", "attendance");
  return updated;
}

export async function deleteVacation(id: string) {
  await assertRangeChangeOpen(await getVacationRange(id), null);
  await prisma.vacationRecord.delete({ where: { id } });
  invalidateCache("vacations", "attendance");
}

export async function getVacation(id: string) {
  return prisma.vacationRecord.findUnique({ where: { id }, include: vacationInclude });
}

/** Vacaciones que se cruzan con [from, to] (para la grilla y el parte diario). */
export async function listVacationsBetween(from: Date, to: Date) {
  const key = `vacations:between:${from.toISOString().slice(0, 10)}:${to.toISOString().slice(0, 10)}`;
  return cachedQuery(
    key,
    ["vacations", "employees", "branches"],
    () =>
      prisma.vacationRecord.findMany({
        where: { startDate: { lte: to }, endDate: { gte: from } },
        include: vacationInclude,
        orderBy: { startDate: "asc" },
      }),
    60_000,
  );
}

/**
 * Todos los registros, opcionalmente filtrados por empleado y/o por solape
 * con el año indicado (sirve para el resumen anual).
 */
export async function listVacations(filters: { employeeId?: string; year?: number } = {}) {
  const key = `vacations:list:${filters.employeeId ?? ""}:${filters.year ?? ""}`;
  return cachedQuery(
    key,
    ["vacations", "employees", "branches"],
    () => {
      const where: Record<string, unknown> = {};
      if (filters.employeeId) where.employeeId = filters.employeeId;
      if (filters.year) {
        where.startDate = { lte: new Date(Date.UTC(filters.year, 11, 31)) };
        where.endDate = { gte: new Date(Date.UTC(filters.year, 0, 1)) };
      }
      return prisma.vacationRecord.findMany({
        where,
        include: vacationInclude,
        orderBy: [{ startDate: "desc" }],
      });
    },
    60_000,
  );
}

export interface VacationSuggestion {
  employeeId: string;
  fullName: string;
  hireDate: Date;
  seniorityYears: number;
  suggested: number;
  /** Días ya tomados dentro del año consultado (recortados al año). */
  takenInYear: number;
  remaining: number;
}

/** Calcula sugerencia LCT vs. días tomados en el año en memoria (evita queries duplicados). */
export function computeVacationSuggestions(
  year: number,
  employees: { id: string; fullName: string; hireDate: Date }[],
  records: { employeeId: string; startDate: Date; endDate: Date }[],
): VacationSuggestion[] {
  const reference = new Date(Date.UTC(year, 11, 31));
  const periodStart = new Date(Date.UTC(year, 0, 1));
  return employees.map((e) => {
    const suggested = suggestedVacationDays(e.hireDate, reference);
    const takenInYear = records
      .filter((r) => r.employeeId === e.id)
      .reduce(
        (sum, r) => sum + vacationDaysInPeriod(r.startDate, r.endDate, periodStart, reference),
        0,
      );
    return {
      employeeId: e.id,
      fullName: e.fullName,
      hireDate: e.hireDate,
      seniorityYears: seniorityYears(e.hireDate, reference),
      suggested,
      takenInYear,
      remaining: suggested - takenInYear,
    };
  });
}

/** Sugerencia LCT vs. días tomados en el año, para todos los empleados activos. */
export async function listVacationSuggestions(year: number): Promise<VacationSuggestion[]> {
  const reference = new Date(Date.UTC(year, 11, 31));
  const periodStart = new Date(Date.UTC(year, 0, 1));
  const [employees, records] = await Promise.all([
    prisma.employee.findMany({
      where: { active: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, hireDate: true },
    }),
    prisma.vacationRecord.findMany({
      where: {
        startDate: { lte: reference },
        endDate: { gte: periodStart },
      },
      select: { employeeId: true, startDate: true, endDate: true },
    }),
  ]);

  return computeVacationSuggestions(year, employees, records);
}
