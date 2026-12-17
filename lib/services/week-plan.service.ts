import { computeHoursFromTimeRange, parseHHMM } from "@/domain/schedules";
import { addDays, getWeekDays, isEmployedOn, startOfWeekMonday } from "@/domain/week";
import {
  repeatWeek,
  sameDayPlan,
  shiftForMovedRest,
  workStreakAt,
  type DatedPlan,
  type DayPlan,
} from "@/domain/week-plan";
import { formatDate, toDateInputValue } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { invalidateCache } from "@/lib/server-cache";

const MAX_REPEAT_DAYS = 92;

/** Todo lo que necesita el editor semanal de un empleado. Sin caché: se edita sobre datos al día. */
export async function getEmployeeWeekPlan(employeeId: string, anyDate: Date) {
  const days = getWeekDays(anyDate);
  const [start, end] = [days[0], days[6]];
  const [employee, branches, shifts, vacations, attendance, holidays] = await Promise.all([
    prisma.employee.findUnique({
      where: { id: employeeId },
      include: { branch: { select: { id: true, name: true } } },
    }),
    prisma.branch.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      include: { shiftTemplates: { orderBy: { startTime: "asc" } } },
    }),
    prisma.plannedShift.findMany({
      where: {
        OR: [
          // Semanas vecinas del empleado: para contar los días seguidos.
          { employeeId, date: { gte: addDays(start, -14), lte: addDays(end, 14) } },
          { date: { gte: start, lte: end }, status: "work", employee: { active: true } },
        ],
      },
      orderBy: { date: "asc" },
    }),
    prisma.vacationRecord.findMany({
      where: { startDate: { lte: end }, endDate: { gte: start } },
      select: { employeeId: true, startDate: true, endDate: true },
    }),
    prisma.scheduleAttendance.findMany({
      where: { employeeId, date: { gte: start, lte: end } },
      select: { date: true },
    }),
    prisma.holiday.findMany({
      where: { date: { gte: start, lte: end } },
      select: { date: true, name: true },
    }),
  ]);
  if (!employee) return null;

  const onVacation = (id: string, date: Date) =>
    vacations.some((v) => v.employeeId === id && date >= v.startDate && date <= v.endDate);

  return {
    employee,
    branches,
    days,
    shifts: shifts.filter((s) => s.employeeId === employeeId),
    /** Claves "sucursal|fecha" que ya cubre algún compañero. */
    coveredByOthers: [
      ...new Set(
        shifts
          .filter((s) => s.employeeId !== employeeId && !onVacation(s.employeeId, s.date))
          .map((s) => `${s.branchId}|${toDateInputValue(s.date)}`),
      ),
    ],
    attendanceDates: attendance.map((a) => toDateInputValue(a.date)),
    holidays,
    isOnVacation: (date: Date) => onVacation(employeeId, date),
  };
}

function normalizeDay(day: DatedPlan): DatedPlan {
  if (day.status === "day_off") {
    return { ...day, shiftLabel: null, startTime: null, endTime: null, plannedHours: "0.00" };
  }
  const when = formatDate(day.date);
  for (const t of [day.startTime, day.endTime]) {
    if (t && parseHHMM(t) == null) throw new Error(`El horario del ${when} no es válido.`);
  }
  const computed =
    day.startTime && day.endTime ? computeHoursFromTimeRange(day.startTime, day.endTime) : null;
  const hours = day.plannedHours || computed || "";
  if (!(Number(hours) > 0 && Number(hours) <= 24)) {
    throw new Error(`Indicá las horas del ${when} (mayores a 0 y hasta 24).`);
  }
  return { ...day, shiftLabel: day.shiftLabel?.trim() || null, plannedHours: hours };
}

export interface SaveWeekResult {
  changed: number;
  repeated: number;
  /** Días de las semanas siguientes que se respetaron por estar editados a mano. */
  keptManual: number;
  attendanceDates: Date[];
}

/**
 * Guarda la semana de un empleado.
 * - Sin `repeatUntil`: los días que cambian quedan marcados como excepción (`manual`).
 * - Con `repeatUntil`: la semana pasa a ser la rutina hasta esa fecha, sin pisar
 *   las excepciones de las semanas siguientes.
 */
export async function saveEmployeeWeek(params: {
  employeeId: string;
  weekStart: Date;
  days: DatedPlan[];
  repeatUntil: Date | null;
}): Promise<SaveWeekResult> {
  const monday = startOfWeekMonday(params.weekStart);
  const sunday = addDays(monday, 6);
  const last = params.repeatUntil && params.repeatUntil > sunday ? params.repeatUntil : sunday;
  if (params.repeatUntil && params.repeatUntil <= sunday) {
    throw new Error("La fecha hasta la que se repite debe ser posterior a esta semana.");
  }
  if (last > addDays(monday, MAX_REPEAT_DAYS)) {
    throw new Error("Podés repetir la semana hasta 3 meses hacia adelante.");
  }
  if (params.days.some((d) => d.date < monday || d.date > sunday)) {
    throw new Error("Hay días que no pertenecen a esta semana.");
  }

  const [employee, vacations, attendance, branches] = await Promise.all([
    prisma.employee.findUnique({ where: { id: params.employeeId } }),
    prisma.vacationRecord.findMany({
      where: {
        employeeId: params.employeeId,
        startDate: { lte: last },
        endDate: { gte: monday },
      },
    }),
    prisma.scheduleAttendance.findMany({
      where: { employeeId: params.employeeId, date: { gte: monday, lte: last } },
      select: { date: true },
    }),
    prisma.branch.findMany({ where: { active: true }, select: { id: true } }),
  ]);
  if (!employee) throw new Error("El empleado no existe.");
  const branchIds = new Set(branches.map((b) => b.id));

  const editable = (date: Date) =>
    isEmployedOn(employee, date) &&
    !vacations.some((v) => date >= v.startDate && date <= v.endDate);
  const week = params.days.map(normalizeDay);
  if (week.some((d) => !branchIds.has(d.branchId))) {
    throw new Error("Una de las sucursales elegidas no existe o está inactiva.");
  }

  const result = await prisma.$transaction(
    async (tx) => {
      const existing = new Map(
        (
          await tx.plannedShift.findMany({
            where: { employeeId: employee.id, date: { gte: monday, lte: last } },
          })
        ).map((s) => [toDateInputValue(s.date), s]),
      );
      const rows: (DatedPlan & { manual: boolean; notes: string | null })[] = [];
      let keptManual = 0;

      for (const day of week.filter((d) => editable(d.date))) {
        const prev = existing.get(toDateInputValue(day.date));
        const same =
          prev != null &&
          sameDayPlan(day, { ...prev, plannedHours: prev.plannedHours.toString() });
        const manual = params.repeatUntil == null;
        if (same && (manual || !prev.manual)) continue;
        rows.push({ ...day, manual, notes: same ? prev.notes : null });
      }
      const changed = rows.length;

      if (params.repeatUntil) {
        for (const day of repeatWeek(monday, week, params.repeatUntil)) {
          if (!editable(day.date)) continue;
          const prev = existing.get(toDateInputValue(day.date));
          if (prev?.manual) {
            keptManual += 1;
            continue;
          }
          if (prev && sameDayPlan(day, { ...prev, plannedHours: prev.plannedHours.toString() })) {
            continue;
          }
          rows.push({ ...day, manual: false, notes: null });
        }
      }

      if (rows.length > 0) {
        await tx.plannedShift.deleteMany({
          where: { employeeId: employee.id, date: { in: rows.map((r) => r.date) } },
        });
        await tx.plannedShift.createMany({
          data: rows.map((r) => ({ ...r, employeeId: employee.id })),
        });
      }
      const touched = new Set(rows.map((r) => toDateInputValue(r.date)));
      return {
        changed,
        repeated: rows.length - changed,
        keptManual,
        attendanceDates: attendance
          .map((a) => a.date)
          .filter((d) => touched.has(toDateInputValue(d))),
      };
    },
    { maxWait: 10_000, timeout: 20_000 },
  );
  invalidateCache("planning", "attendance");
  return result;
}

export interface MoveRestResult {
  streak: number;
  attendanceDates: Date[];
}

/** Mueve el franco de una persona: trabaja en `from` y descansa en `to`. */
export async function moveRestDay(params: {
  employeeId: string;
  from: Date;
  to: Date;
}): Promise<MoveRestResult> {
  const { employeeId, from, to } = params;
  if (from.getTime() === to.getTime()) {
    throw new Error("Elegí un día distinto para el nuevo franco.");
  }
  if (Math.abs(to.getTime() - from.getTime()) > 31 * 86_400_000) {
    throw new Error("El nuevo franco tiene que estar a no más de 31 días del original.");
  }
  const [employee, vacations, attendance, templates] = await Promise.all([
    prisma.employee.findUnique({ where: { id: employeeId } }),
    prisma.vacationRecord.findMany({
      where: {
        employeeId,
        OR: [from, to].map((d) => ({ startDate: { lte: d }, endDate: { gte: d } })),
      },
    }),
    prisma.scheduleAttendance.findMany({
      where: { employeeId, date: { in: [from, to] } },
      select: { date: true },
    }),
    prisma.branchShiftTemplate.findMany(),
  ]);
  if (!employee) throw new Error("El empleado no existe.");
  for (const date of [from, to]) {
    if (!isEmployedOn(employee, date)) {
      throw new Error(`El empleado no estaba activo el ${formatDate(date)}.`);
    }
    if (vacations.some((v) => date >= v.startDate && date <= v.endDate)) {
      throw new Error(`El empleado está de vacaciones el ${formatDate(date)}.`);
    }
  }
  const byBranch = new Map<string, typeof templates>();
  for (const t of templates) byBranch.set(t.branchId, [...(byBranch.get(t.branchId) ?? []), t]);

  const streak = await prisma.$transaction(async (tx) => {
    const [low, high] = from < to ? [from, to] : [to, from];
    const plans = (
      await tx.plannedShift.findMany({
        where: { employeeId, date: { gte: addDays(low, -14), lte: addDays(high, 14) } },
      })
    ).map((s) => ({ ...s, plannedHours: s.plannedHours.toString() }));
    const at = (d: Date) => plans.find((p) => p.date.getTime() === d.getTime());
    const rest = at(from);
    const target = at(to);
    if (!rest || !target) {
      throw new Error(
        `Primero planificá el ${formatDate(rest ? to : from)}: todavía no tiene turno cargado.`,
      );
    }
    if (rest.status !== "day_off") {
      throw new Error(`El ${formatDate(from)} ya no es franco. Actualizá la página.`);
    }
    if (target.status !== "work") throw new Error(`El ${formatDate(to)} ya es franco.`);

    const shift: DayPlan = shiftForMovedRest(
      from,
      target,
      plans.filter((p) => p.date.getTime() !== to.getTime()),
      byBranch,
    );
    const notes = `Franco movido del ${formatDate(from)} al ${formatDate(to)}`;
    await tx.plannedShift.update({
      where: { id: rest.id },
      data: { ...shift, manual: true, notes },
    });
    await tx.plannedShift.update({
      where: { id: target.id },
      data: {
        status: "day_off",
        shiftLabel: null,
        startTime: null,
        endTime: null,
        plannedHours: "0.00",
        manual: true,
        notes,
      },
    });
    const workDates = plans
      .filter((p) => p.status === "work" && p.date.getTime() !== to.getTime())
      .map((p) => p.date);
    return workStreakAt([...workDates, from], from);
  });
  invalidateCache("planning", "attendance");
  return { streak, attendanceDates: attendance.map((a) => a.date) };
}
