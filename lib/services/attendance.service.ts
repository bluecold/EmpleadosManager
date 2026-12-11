import type { AttendanceStatus, PayType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/dates";
import { cachedQuery, invalidateCache } from "@/lib/server-cache";
import { addDays, getWeekDays, isEmployedOn, startOfWeekMonday } from "@/domain/week";
import { listVacationsBetween } from "./vacations.service";
import { listHolidaysBetween } from "./holidays.service";

export interface AttendanceInput {
  employeeId: string;
  branchId: string;
  date: Date;
  shiftLabel: string | null;
  status: AttendanceStatus;
  /** String normalizado para Decimal, o null. */
  hoursWorked: string | null;
  lateMinutes: number;
  isHoliday: boolean;
  /** "1" jornada completa | "0.5" media jornada (solo si es feriado trabajado). */
  holidayFraction: string;
  notes: string | null;
  /** undefined = conservar actual; null = borrar; string = nuevo archivo en Storage. */
  attachmentPath?: string | null;
  attachmentName?: string | null;
}

type EmployeeLite = {
  id: string;
  fullName: string;
  payType: PayType;
  hireDate: Date;
  terminationDate: Date | null;
  branchId: string;
  defaultShift: string | null;
  defaultHours: { toString(): string } | null;
};

async function getEmployeeLite(id: string): Promise<EmployeeLite> {
  const emp = await prisma.employee.findUnique({
    where: { id },
    select: {
      id: true, fullName: true, payType: true, hireDate: true,
      terminationDate: true, branchId: true, defaultShift: true, defaultHours: true,
    },
  });
  if (!emp) throw new Error("El empleado seleccionado no existe.");
  return emp;
}

function validateCommon(employee: EmployeeLite, input: AttendanceInput) {
  if (!isEmployedOn(employee, input.date)) {
    throw new Error(
      `El empleado no estaba en relación laboral el ${formatDate(input.date)} (ingreso/baja).`,
    );
  }
  if (!Number.isInteger(input.lateMinutes) || input.lateMinutes < 0 || input.lateMinutes > 720) {
    throw new Error("Los minutos de llegada tarde deben ser un entero entre 0 y 720.");
  }
  const fraction = Number(input.holidayFraction);
  if (input.isHoliday && fraction !== 1 && fraction !== 0.5) {
    throw new Error("El feriado trabajado puede ser jornada completa (1) o media jornada (0.5).");
  }
}

/**
 * Normaliza y valida un registro diario:
 * - Si no trabajó: sin horas ni tarde.
 * - Por hora trabajado: horas obligatorias (>0, ≤24).
 * - Un día dentro de vacaciones registradas no admite registro manual
 *   (la fuente de verdad es VacationRecord).
 * - `isHoliday` se fuerza si la fecha está en el calendario de feriados.
 */
async function normalizeAttendance(input: AttendanceInput) {
  const employee = await getEmployeeLite(input.employeeId);
  const branch = await prisma.branch.findUnique({
    where: { id: input.branchId },
    select: { id: true },
  });
  if (!branch) throw new Error("La sucursal seleccionada no existe.");

  validateCommon(employee, input);

  const vacation = await prisma.vacationRecord.findFirst({
    where: {
      employeeId: input.employeeId,
      startDate: { lte: input.date },
      endDate: { gte: input.date },
    },
    select: { startDate: true, endDate: true },
  });
  if (vacation) {
    throw new Error(
      `El empleado está de vacaciones del ${formatDate(vacation.startDate)} al ${formatDate(vacation.endDate)}. Editá el registro en Vacaciones si hay un error.`,
    );
  }

  const holidayOnDate = await prisma.holiday.findFirst({
    where: { date: input.date },
    select: { id: true },
  });
  const worked = input.status === "worked";

  let hoursWorked: string | null = null;
  if (worked && input.hoursWorked != null) {
    const h = Number(input.hoursWorked);
    if (!Number.isFinite(h) || h <= 0 || h > 24) {
      throw new Error("Las horas trabajadas deben ser mayores a 0 y hasta 24.");
    }
    hoursWorked = input.hoursWorked;
  }
  if (worked && employee.payType === "hourly" && hoursWorked == null) {
    throw new Error(
      "Para el personal por hora es obligatorio cargar las horas trabajadas.",
    );
  }

  const isHoliday = worked && (input.isHoliday || Boolean(holidayOnDate));

  return {
    employeeId: input.employeeId,
    branchId: input.branchId,
    date: input.date,
    shiftLabel: input.shiftLabel?.trim() ? input.shiftLabel.trim() : null,
    status: input.status,
    hoursWorked: worked ? hoursWorked : null,
    lateMinutes: worked ? input.lateMinutes : 0,
    isHoliday,
    holidayFraction: isHoliday ? input.holidayFraction : "1",
    notes: input.notes?.trim() ? input.notes.trim() : null,
    ...(input.attachmentPath !== undefined
      ? {
          attachmentPath: input.attachmentPath,
          attachmentName: input.attachmentName ?? null,
        }
      : {}),
  };
}

/** Alta o edición del registro de un empleado en una fecha (único por empleado+fecha). */
export async function upsertAttendance(input: AttendanceInput) {
  const data = await normalizeAttendance(input);
  const saved = await prisma.scheduleAttendance.upsert({
    where: { employeeId_date: { employeeId: data.employeeId, date: data.date } },
    create: data,
    update: data,
  });
  invalidateCache("attendance", "branches");
  return saved;
}

export async function getAttendance(id: string) {
  return prisma.scheduleAttendance.findUnique({
    where: { id },
    include: {
      employee: { select: { id: true, fullName: true, payType: true, branchId: true, defaultShift: true, defaultHours: true } },
      branch: { select: { id: true, name: true } },
    },
  });
}

export async function deleteAttendance(id: string) {
  const deleted = await prisma.scheduleAttendance.delete({
    where: { id },
    select: { id: true, attachmentPath: true },
  });
  invalidateCache("attendance", "branches");
  return deleted;
}

export interface WeeklyGrid {
  weekStart: Date;
  weekDays: Date[];
  /** Empleados con sucursal principal = la consultada, más quienes cubrieron turnos ahí en la semana. */
  employees: EmployeeLite[];
  attendances: (Awaited<ReturnType<typeof prisma.scheduleAttendance.findMany>>[number] & {
    branch: { id: string; name: string };
  })[];
  vacations: Awaited<ReturnType<typeof listVacationsBetween>>;
  holidays: Awaited<ReturnType<typeof listHolidaysBetween>>;
}

const employeeLiteSelect = {
  id: true, fullName: true, payType: true, hireDate: true,
  terminationDate: true, branchId: true, defaultShift: true, defaultHours: true,
} as const;

/** Datos de la grilla semanal de una sucursal (empleados + registros + vacaciones + feriados). */
export async function getWeeklyGrid(branchId: string, anyDateInWeek: Date): Promise<WeeklyGrid> {
  const weekStart = startOfWeekMonday(anyDateInWeek);
  const weekKey = `attendance:grid:${branchId}:${weekStart.toISOString().slice(0, 10)}`;

  return cachedQuery(
    weekKey,
    ["attendance", "employees", "branches", "vacations", "holidays"],
    async () => {
      const weekDays = getWeekDays(weekStart);
      const weekEnd = weekDays[6];

      const [principalEmployees, weekAttendances, vacations, holidays] = await Promise.all([
        prisma.employee.findMany({
          where: {
            branchId,
            hireDate: { lte: weekEnd },
            OR: [{ terminationDate: null }, { terminationDate: { gte: weekStart } }],
          },
          orderBy: { fullName: "asc" },
          select: employeeLiteSelect,
        }),
        // Trae tanto turnos trabajados EN esta sucursal (coberturas entrantes) como
        // turnos de empleados propios cubriendo OTRA sucursal (evita mostrar celdas vacías y pisarlas).
        prisma.scheduleAttendance.findMany({
          where: {
            date: { gte: weekStart, lte: weekEnd },
            OR: [
              { branchId },
              { employee: { branchId } },
            ],
          },
          orderBy: { date: "asc" },
          include: {
            employee: {
              select: { ...employeeLiteSelect },
            },
            branch: {
              select: { id: true, name: true },
            },
          },
        }),
        listVacationsBetween(weekStart, weekEnd),
        listHolidaysBetween(weekStart, weekEnd),
      ]);

      const byId = new Map<string, EmployeeLite>();
      for (const e of principalEmployees) byId.set(e.id, e);
      for (const a of weekAttendances) {
        if (a.branchId === branchId && !byId.has(a.employeeId)) {
          byId.set(a.employeeId, a.employee);
        }
      }
      const employees = [...byId.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));

      return { weekStart, weekDays, employees, attendances: weekAttendances, vacations, holidays };
    },
    60_000,
  );
}

export interface MarkNormalResult {
  created: number;
  skippedExisting: number;
  skippedVacation: number;
  skippedNoDefaultHours: number;
}

/**
 * Marca la asistencia normal para un rango de fechas en una sola tanda de DB
 * (1 lectura paralela + 1 createMany con skipDuplicates).
 */
async function markNormalAttendanceForDates(
  branchId: string,
  dates: Date[],
): Promise<MarkNormalResult> {
  const result: MarkNormalResult = {
    created: 0,
    skippedExisting: 0,
    skippedVacation: 0,
    skippedNoDefaultHours: 0,
  };
  if (dates.length === 0) return result;

  const from = dates[0];
  const to = dates[dates.length - 1];

  const [employees, vacations, holidays] = await Promise.all([
    prisma.employee.findMany({
      where: { branchId, active: true },
      select: employeeLiteSelect,
    }),
    listVacationsBetween(from, to),
    listHolidaysBetween(from, to),
  ]);

  const holidayIsoSet = new Set(holidays.map((h) => h.date.toISOString().slice(0, 10)));
  const vacationsByEmployee = new Map<string, { startDate: Date; endDate: Date }[]>();
  for (const v of vacations) {
    const list = vacationsByEmployee.get(v.employeeId) ?? [];
    list.push({ startDate: v.startDate, endDate: v.endDate });
    vacationsByEmployee.set(v.employeeId, list);
  }

  const rows = [];
  for (const date of dates) {
    const isHoliday = holidayIsoSet.has(date.toISOString().slice(0, 10));
    for (const e of employees) {
      if (!isEmployedOn(e, date)) continue;
      const empVacations = vacationsByEmployee.get(e.id) ?? [];
      if (empVacations.some((v) => date >= v.startDate && date <= v.endDate)) {
        result.skippedVacation += 1;
        continue;
      }
      if (e.payType === "hourly" && e.defaultHours == null) {
        result.skippedNoDefaultHours += 1;
        continue;
      }
      rows.push({
        employeeId: e.id,
        branchId,
        date,
        shiftLabel: e.defaultShift,
        status: "worked" as const,
        hoursWorked: e.payType === "hourly" ? e.defaultHours : null,
        lateMinutes: 0,
        isHoliday,
        holidayFraction: "1",
        notes: null,
      });
    }
  }

  if (rows.length > 0) {
    // createMany + skipDuplicates: si ya existe registro ese día, no lo toca.
    const { count } = await prisma.scheduleAttendance.createMany({
      data: rows,
      skipDuplicates: true,
    });
    result.created = count;
    result.skippedExisting = rows.length - count;
    if (count > 0) invalidateCache("attendance", "branches");
  }
  return result;
}

/**
 * Marca la asistencia normal de un día para la sucursal: crea registros
 * `worked` SOLO donde no hay ninguno (nunca pisa excepciones cargadas),
 * usando turno y horas habituales del legajo. Saltea vacaciones registradas
 * y a quienes están por hora sin horas habituales cargadas.
 */
export async function markNormalAttendanceForDay(
  branchId: string,
  date: Date,
): Promise<MarkNormalResult> {
  return markNormalAttendanceForDates(branchId, [date]);
}

/** Igual al anterior, para los 7 días de la semana (Lun–Dom) en una sola tanda. */
export async function markNormalAttendanceForWeek(
  branchId: string,
  anyDateInWeek: Date,
): Promise<MarkNormalResult> {
  return markNormalAttendanceForDates(branchId, getWeekDays(anyDateInWeek));
}

/** Rango Lun–Dom para una fecha cualquiera (helper de navegación en la UI). */
export function weekRange(anyDateInWeek: Date): { start: Date; end: Date } {
  const start = startOfWeekMonday(anyDateInWeek);
  return { start, end: addDays(start, 6) };
}
