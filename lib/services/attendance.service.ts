import { Prisma, type AttendanceStatus, type EmployeeRole, type PayType } from "@prisma/client";

import {
  buildMonFriWeeklyPattern,
  computeHoursFromTimeRange,
  parseHHMM,
  resolveDayFromSchedule,
  resolveEffectiveSchedule,
  resolvePayableAttendanceHours,
} from "@/domain/schedules";
import { addDays, getWeekDays, isEmployedOn, startOfWeekMonday } from "@/domain/week";
import { isDateInPeriods } from "@/domain/periods";
import { formatDate } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { cachedQuery, invalidateCache } from "@/lib/server-cache";
import { listHolidaysBetween } from "./holidays.service";
import { assertDatesOpen, listClosedPeriods } from "./period-lock.service";
import { getCompensatoryBalancesMap } from "./planning.service";
import { listVacationsBetween } from "./vacations.service";

export interface AttendanceInput {
  employeeId: string;
  branchId: string;
  date: Date;
  shiftLabel: string | null;
  startTime?: string | null;
  endTime?: string | null;
  status: AttendanceStatus;
  /** String normalizado para Decimal, o null. */
  hoursWorked: string | null;
  /** Horas trabajadas enviadas al saldo compensatorio (+) en lugar de pagarse en el mes. */
  bankedHours?: string | null;
  /** Horas tomadas como franco compensatorio (−) este día. */
  compensatedHours?: string | null;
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
  role: EmployeeRole;
  payType: PayType;
  hireDate: Date;
  terminationDate: Date | null;
  branchId: string;
  defaultShift: string | null;
  defaultHours: { toString(): string } | null;
};

const employeeLiteSelect = {
  id: true,
  fullName: true,
  role: true,
  payType: true,
  hireDate: true,
  terminationDate: true,
  branchId: true,
  defaultShift: true,
  defaultHours: true,
} as const;

async function getEmployeeLite(id: string): Promise<EmployeeLite> {
  const emp = await prisma.employee.findUnique({
    where: { id },
    select: employeeLiteSelect,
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
  if (
    !Number.isInteger(input.lateMinutes) ||
    input.lateMinutes < 0 ||
    input.lateMinutes > 720
  ) {
    throw new Error("Los minutos de llegada tarde deben ser un entero entre 0 y 720.");
  }
  const fraction = Number(input.holidayFraction);
  if (input.isHoliday && fraction !== 1 && fraction !== 0.5) {
    throw new Error(
      "El feriado trabajado puede ser jornada completa (1) o media jornada (0.5).",
    );
  }
  if (input.startTime && parseHHMM(input.startTime) == null) {
    throw new Error("La hora de entrada debe tener formato HH:mm.");
  }
  if (input.endTime && parseHHMM(input.endTime) == null) {
    throw new Error("La hora de salida debe tener formato HH:mm.");
  }
}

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
  const compOff = input.status === "compensatory_off";

  const cleanStart = worked && input.startTime?.trim() ? input.startTime.trim() : null;
  const cleanEnd = worked && input.endTime?.trim() ? input.endTime.trim() : null;

  let hoursWorked: string | null = null;
  if (worked) {
    const rawHours =
      input.hoursWorked ??
      (cleanStart && cleanEnd ? computeHoursFromTimeRange(cleanStart, cleanEnd) : null);
    if (rawHours != null) {
      const h = Number(rawHours);
      if (!Number.isFinite(h) || h <= 0 || h > 24) {
        throw new Error("Las horas trabajadas deben ser mayores a 0 y hasta 24.");
      }
      hoursWorked = rawHours;
    }
  }
  if (worked && employee.payType === "hourly" && hoursWorked == null) {
    throw new Error(
      "Para el personal por hora es obligatorio cargar las horas trabajadas (o entrada y salida).",
    );
  }

  const bankedHours = worked && input.bankedHours ? input.bankedHours : "0.00";
  const compensatedHours =
    compOff && input.compensatedHours
      ? input.compensatedHours
      : compOff
        ? (employee.defaultHours?.toString() ?? "7.00")
        : "0.00";

  // Valida coherencia entre estado, horas trabajadas, horas al banco y horas compensadas
  resolvePayableAttendanceHours({
    status: input.status,
    hoursWorked,
    bankedHours,
    compensatedHours,
  });

  const isHoliday = worked && (input.isHoliday || Boolean(holidayOnDate));

  return {
    employeeId: input.employeeId,
    branchId: input.branchId,
    date: input.date,
    shiftLabel: worked && input.shiftLabel?.trim() ? input.shiftLabel.trim() : null,
    startTime: cleanStart,
    endTime: cleanEnd,
    status: input.status,
    hoursWorked: worked ? hoursWorked : null,
    bankedHours,
    compensatedHours,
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

/**
 * Crea un registro (`recordId` null) o edita el indicado. Si se cambia la fecha o
 * el empleado, mueve ese mismo registro. Nunca pisa otro ya cargado.
 */
export async function saveAttendance(input: AttendanceInput, recordId: string | null) {
  const current = recordId
    ? await prisma.scheduleAttendance.findUnique({
        where: { id: recordId },
        select: { employeeId: true, date: true },
      })
    : null;
  if (recordId && !current) {
    throw new Error("El registro que estabas editando ya no existe. Volvé a la grilla.");
  }
  await assertDatesOpen(current ? [current.date, input.date] : [input.date]);
  const data = await normalizeAttendance(input);
  const moved =
    current != null &&
    (current.employeeId !== data.employeeId || current.date.getTime() !== data.date.getTime());

  try {
    const saved = recordId
      ? await prisma.scheduleAttendance.update({
          where: { id: recordId },
          // El vínculo de cambio de franco pertenece al día y empleado originales.
          data: moved ? { ...data, swappedWithId: null } : data,
        })
      : await prisma.scheduleAttendance.create({ data });
    invalidateCache("attendance", "branches", "employees");
    return saved;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new Error(
        `Ese empleado ya tiene un registro el ${formatDate(data.date)}. Abrilo desde la grilla para editarlo.`,
      );
    }
    throw e;
  }
}

export async function getAttendance(id: string) {
  return prisma.scheduleAttendance.findUnique({
    where: { id },
    include: {
      employee: {
        select: {
          id: true,
          fullName: true,
          payType: true,
          branchId: true,
          defaultShift: true,
          defaultHours: true,
        },
      },
      branch: { select: { id: true, name: true } },
    },
  });
}

export async function deleteAttendance(id: string) {
  const current = await prisma.scheduleAttendance.findUnique({
    where: { id },
    select: { date: true },
  });
  if (!current) throw new Error("El registro no existe.");
  await assertDatesOpen([current.date]);
  const deleted = await prisma.scheduleAttendance.delete({
    where: { id },
    select: { id: true, attachmentPath: true },
  });
  invalidateCache("attendance", "branches", "employees");
  return deleted;
}

export interface WeeklyGrid {
  weekStart: Date;
  weekDays: Date[];
  employees: EmployeeLite[];
  attendances: (Awaited<
    ReturnType<typeof prisma.scheduleAttendance.findMany>
  >[number] & {
    branch: { id: string; name: string };
  })[];
  plannedShifts: (Awaited<ReturnType<typeof prisma.plannedShift.findMany>>[number] & {
    branch: { id: string; name: string };
  })[];
  compensatoryByEmployee: Record<string, string>;
  vacations: Awaited<ReturnType<typeof listVacationsBetween>>;
  holidays: Awaited<ReturnType<typeof listHolidaysBetween>>;
}

export async function getWeeklyGrid(
  branchId: string,
  anyDateInWeek: Date,
): Promise<WeeklyGrid> {
  const weekStart = startOfWeekMonday(anyDateInWeek);
  const weekKey = `attendance:grid:${branchId}:${weekStart.toISOString().slice(0, 10)}`;

  return cachedQuery(
    weekKey,
    ["attendance", "planning", "employees", "branches", "vacations", "holidays"],
    async () => {
      const weekDays = getWeekDays(weekStart);
      const weekEnd = weekDays[6];

      const [
        principalEmployees,
        weekAttendances,
        weekPlannedShifts,
        vacations,
        holidays,
      ] = await Promise.all([
        prisma.employee.findMany({
          where: {
            branchId,
            hireDate: { lte: weekEnd },
            OR: [{ terminationDate: null }, { terminationDate: { gte: weekStart } }],
          },
          orderBy: { fullName: "asc" },
          select: employeeLiteSelect,
        }),
        prisma.scheduleAttendance.findMany({
          where: {
            date: { gte: weekStart, lte: weekEnd },
            OR: [{ branchId }, { employee: { branchId } }],
          },
          orderBy: { date: "asc" },
          include: {
            employee: { select: employeeLiteSelect },
            branch: { select: { id: true, name: true } },
          },
        }),
        prisma.plannedShift.findMany({
          where: {
            date: { gte: weekStart, lte: weekEnd },
            OR: [{ branchId }, { employee: { branchId } }],
          },
          orderBy: { date: "asc" },
          include: {
            employee: { select: employeeLiteSelect },
            branch: { select: { id: true, name: true } },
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
      for (const p of weekPlannedShifts) {
        if (p.branchId === branchId && !byId.has(p.employeeId)) {
          byId.set(p.employeeId, p.employee);
        }
      }
      const employees = [...byId.values()].sort((a, b) =>
        a.fullName.localeCompare(b.fullName),
      );

      const balancesMap = await getCompensatoryBalancesMap(employees.map((e) => e.id));
      const compensatoryByEmployee = Object.fromEntries(balancesMap.entries());

      return {
        weekStart,
        weekDays,
        employees,
        attendances: weekAttendances,
        plannedShifts: weekPlannedShifts,
        compensatoryByEmployee,
        vacations,
        holidays,
      };
    },
    60_000,
  );
}

export interface MarkNormalResult {
  created: number;
  workedCreated: number;
  dayOffCreated: number;
  skippedExisting: number;
  skippedVacation: number;
  skippedNoDefaultHours: number;
  /** Días omitidos por pertenecer a un mes con liquidación cerrada. */
  skippedClosedDays: number;
}

/**
 * Confirma la asistencia de un rango de fechas según:
 * 1) El `PlannedShift` publicado para ese empleado/fecha en esta sucursal (incluye coberturas desde otro local y francos asignados).
 * 2) Si no hay plan mensual para ese día, el `EmployeeWorkSchedule` vigente del empleado (ej. Lun–Vie para administrativos).
 * 3) Fallback a horas/turno habitual del legajo (respetando franco Sáb/Dom para administrativos).
 * Nunca sobrescribe registros ya cargados (`skipDuplicates: true`).
 */
async function markNormalAttendanceForDates(
  branchId: string,
  requestedDates: Date[],
): Promise<MarkNormalResult> {
  const closed = await listClosedPeriods();
  const dates = requestedDates.filter((d) => !isDateInPeriods(d, closed));
  if (dates.length === 0) await assertDatesOpen(requestedDates);

  const result: MarkNormalResult = {
    created: 0,
    workedCreated: 0,
    dayOffCreated: 0,
    skippedExisting: 0,
    skippedVacation: 0,
    skippedNoDefaultHours: 0,
    skippedClosedDays: requestedDates.length - dates.length,
  };
  if (dates.length === 0) return result;

  const from = dates[0];
  const to = dates[dates.length - 1];

  const [branchTemplates, principalEmployees, plannedInBranch, existingAtt, vacations, holidays] =
    await Promise.all([
      prisma.branchShiftTemplate.findMany({ where: { branchId } }),
      prisma.employee.findMany({
        where: { branchId, active: true },
        include: { workSchedules: { orderBy: { effectiveFrom: "desc" } } },
      }),
      prisma.plannedShift.findMany({
        where: {
          date: { gte: from, lte: to },
          OR: [{ branchId }, { employee: { branchId } }],
        },
        include: {
          employee: {
            include: { workSchedules: { orderBy: { effectiveFrom: "desc" } } },
          },
        },
      }),
      prisma.scheduleAttendance.findMany({
        where: { date: { gte: from, lte: to } },
        select: { employeeId: true, date: true },
      }),
      listVacationsBetween(from, to),
      listHolidaysBetween(from, to),
    ]);

  const existingSet = new Set(
    existingAtt.map((a) => `${a.employeeId}|${a.date.toISOString().slice(0, 10)}`),
  );
  const holidayIsoSet = new Set(holidays.map((h) => h.date.toISOString().slice(0, 10)));

  const vacationsByEmployee = new Map<string, { startDate: Date; endDate: Date }[]>();
  for (const v of vacations) {
    const list = vacationsByEmployee.get(v.employeeId) ?? [];
    list.push({ startDate: v.startDate, endDate: v.endDate });
    vacationsByEmployee.set(v.employeeId, list);
  }

  const planByKey = new Map<string, (typeof plannedInBranch)[number]>();
  const employeesMap = new Map<string, (typeof principalEmployees)[number]>();
  for (const e of principalEmployees) employeesMap.set(e.id, e);
  for (const p of plannedInBranch) {
    planByKey.set(`${p.employeeId}|${p.date.toISOString().slice(0, 10)}`, p);
    if (p.branchId === branchId && !employeesMap.has(p.employeeId)) {
      employeesMap.set(p.employeeId, p.employee);
    }
  }

  const rows: {
    employeeId: string;
    branchId: string;
    date: Date;
    shiftLabel: string | null;
    startTime: string | null;
    endTime: string | null;
    status: "worked" | "day_off";
    hoursWorked: string | null;
    lateMinutes: number;
    isHoliday: boolean;
    holidayFraction: string;
    notes: string | null;
  }[] = [];

  for (const date of dates) {
    const iso = date.toISOString().slice(0, 10);
    const isHoliday = holidayIsoSet.has(iso);

    for (const emp of employeesMap.values()) {
      if (!isEmployedOn(emp, date)) continue;
      const key = `${emp.id}|${iso}`;
      if (existingSet.has(key)) {
        result.skippedExisting += 1;
        continue;
      }

      const empVacations = vacationsByEmployee.get(emp.id) ?? [];
      if (empVacations.some((v) => date >= v.startDate && date <= v.endDate)) {
        result.skippedVacation += 1;
        continue;
      }

      const plan = planByKey.get(key);
      if (plan) {
        // Si ese día está planificado en OTRA sucursal, no se confirma desde esta sucursal.
        if (plan.branchId !== branchId) continue;

        if (plan.status === "day_off") {
          rows.push({
            employeeId: emp.id,
            branchId,
            date,
            shiftLabel: null,
            startTime: null,
            endTime: null,
            status: "day_off",
            hoursWorked: null,
            lateMinutes: 0,
            isHoliday: false,
            holidayFraction: "1",
            notes: plan.notes,
          });
          result.dayOffCreated += 1;
        } else {
          const hrs = plan.plannedHours.toString();
          if (emp.payType === "hourly" && Number(hrs) <= 0) {
            result.skippedNoDefaultHours += 1;
            continue;
          }
          rows.push({
            employeeId: emp.id,
            branchId,
            date,
            shiftLabel: plan.shiftLabel,
            startTime: plan.startTime,
            endTime: plan.endTime,
            status: "worked",
            hoursWorked: Number(hrs) > 0 ? hrs : emp.defaultHours?.toString() ?? null,
            lateMinutes: 0,
            isHoliday,
            holidayFraction: "1",
            notes: plan.notes,
          });
          result.workedCreated += 1;
        }
        continue;
      }

      // Sin plan mensual: solo aplica a empleados propios de esta sucursal según su régimen vigente
      if (emp.branchId !== branchId) continue;

      const eff = resolveEffectiveSchedule(emp.workSchedules, date);
      if (eff) {
        const resolved = resolveDayFromSchedule(eff, date, branchTemplates);
        if (resolved.status === "day_off") {
          rows.push({
            employeeId: emp.id,
            branchId,
            date,
            shiftLabel: null,
            startTime: null,
            endTime: null,
            status: "day_off",
            hoursWorked: null,
            lateMinutes: 0,
            isHoliday: false,
            holidayFraction: "1",
            notes: null,
          });
          result.dayOffCreated += 1;
        } else {
          rows.push({
            employeeId: emp.id,
            branchId,
            date,
            shiftLabel: resolved.shiftLabel,
            startTime: resolved.startTime,
            endTime: resolved.endTime,
            status: "worked",
            hoursWorked: resolved.plannedHours,
            lateMinutes: 0,
            isHoliday,
            holidayFraction: "1",
            notes: null,
          });
          result.workedCreated += 1;
        }
        continue;
      }

      // Fallback final (legajo sin plan ni régimen explícito)
      if (emp.role === "administrativo") {
        const fallbackHours = emp.defaultHours?.toString() ?? "6.00";
        const resolved = resolveDayFromSchedule(
          {
            effectiveFrom: emp.hireDate,
            kind: "fixed_weekly",
            dailyHours: fallbackHours,
            shiftLabel: emp.defaultShift ?? "Administración",
            startTime: "09:00",
            endTime: null,
            restWeekday: 0,
            weeklyPattern: buildMonFriWeeklyPattern(
              fallbackHours,
              "09:00",
              emp.defaultShift ?? "Administración",
            ),
          },
          date,
          branchTemplates,
        );
        if (resolved.status === "day_off") {
          rows.push({
            employeeId: emp.id,
            branchId,
            date,
            shiftLabel: null,
            startTime: null,
            endTime: null,
            status: "day_off",
            hoursWorked: null,
            lateMinutes: 0,
            isHoliday: false,
            holidayFraction: "1",
            notes: null,
          });
          result.dayOffCreated += 1;
        } else {
          rows.push({
            employeeId: emp.id,
            branchId,
            date,
            shiftLabel: resolved.shiftLabel,
            startTime: resolved.startTime,
            endTime: resolved.endTime,
            status: "worked",
            hoursWorked: resolved.plannedHours,
            lateMinutes: 0,
            isHoliday,
            holidayFraction: "1",
            notes: null,
          });
          result.workedCreated += 1;
        }
        continue;
      }

      if (emp.payType === "hourly" && emp.defaultHours == null) {
        result.skippedNoDefaultHours += 1;
        continue;
      }

      rows.push({
        employeeId: emp.id,
        branchId,
        date,
        shiftLabel: emp.defaultShift,
        startTime: null,
        endTime: null,
        status: "worked",
        hoursWorked: emp.defaultHours?.toString() ?? null,
        lateMinutes: 0,
        isHoliday,
        holidayFraction: "1",
        notes: null,
      });
      result.workedCreated += 1;
    }
  }

  if (rows.length > 0) {
    const { count } = await prisma.scheduleAttendance.createMany({
      data: rows,
      skipDuplicates: true,
    });
    result.created = count;
    if (count > 0) invalidateCache("attendance", "branches", "employees");
  }
  return result;
}

export async function markNormalAttendanceForDay(
  branchId: string,
  date: Date,
): Promise<MarkNormalResult> {
  return markNormalAttendanceForDates(branchId, [date]);
}

export async function markNormalAttendanceForWeek(
  branchId: string,
  anyDateInWeek: Date,
): Promise<MarkNormalResult> {
  return markNormalAttendanceForDates(branchId, getWeekDays(anyDateInWeek));
}

export function weekRange(anyDateInWeek: Date): { start: Date; end: Date } {
  const start = startOfWeekMonday(anyDateInWeek);
  return { start, end: addDays(start, 6) };
}
