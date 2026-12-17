/** Lógica pura del editor semanal: mover francos, repetir semanas y avisos. */

import type { PlannedStatusLiteral, ShiftTemplateLite } from "./schedules";
import { addDays } from "./week";

const DAY_MS = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

export interface DayPlan {
  status: PlannedStatusLiteral;
  branchId: string;
  shiftLabel: string | null;
  startTime: string | null;
  endTime: string | null;
  plannedHours: string;
}

export interface DatedPlan extends DayPlan {
  date: Date;
}

export function sameDayPlan(a: DayPlan, b: DayPlan): boolean {
  if (a.status !== b.status || a.branchId !== b.branchId) return false;
  if (a.status === "day_off") return true;
  return (
    (a.shiftLabel ?? "") === (b.shiftLabel ?? "") &&
    (a.startTime ?? "") === (b.startTime ?? "") &&
    (a.endTime ?? "") === (b.endTime ?? "") &&
    Number(a.plannedHours) === Number(b.plannedHours)
  );
}

/**
 * Turno que corresponde trabajar en `restDate` cuando ese franco pasa a `target`.
 * En principio es el turno que queda libre; pero si su franja no existe ese día
 * (ej. "Domingo ½ día" un martes) se usa el turno trabajado más cercano que sí
 * corresponda, o una franja de la sucursal válida para ese día.
 */
export function shiftForMovedRest(
  restDate: Date,
  target: DatedPlan,
  nearby: DatedPlan[],
  templatesByBranch: Map<string, ShiftTemplateLite[]>,
): DayPlan {
  const weekday = restDate.getUTCDay();
  const fits = (p: DayPlan) => {
    const tpl = templatesByBranch.get(p.branchId)?.find((t) => t.name === p.shiftLabel);
    return !tpl || tpl.daysOfWeek.includes(weekday);
  };
  const distance = (p: DatedPlan) => Math.abs(p.date.getTime() - restDate.getTime());
  const candidates = [
    target,
    ...nearby.filter((p) => p.status === "work").sort((a, b) => distance(a) - distance(b)),
  ];
  const match = candidates.find(fits);
  if (match) {
    const { status, branchId, shiftLabel, startTime, endTime, plannedHours } = match;
    return { status, branchId, shiftLabel, startTime, endTime, plannedHours };
  }
  const tpl = templatesByBranch
    .get(target.branchId)
    ?.find((t) => t.daysOfWeek.includes(weekday));
  return {
    status: "work",
    branchId: target.branchId,
    shiftLabel: tpl?.name ?? target.shiftLabel,
    startTime: tpl?.startTime ?? target.startTime,
    endTime: tpl?.endTime ?? target.endTime,
    plannedHours: tpl?.hours.toString() ?? target.plannedHours,
  };
}

/** Repite el patrón de la semana (por día de semana) en las semanas siguientes, hasta `until`. */
export function repeatWeek(monday: Date, week: DatedPlan[], until: Date): DatedPlan[] {
  const byWeekday = new Map(week.map((d) => [d.date.getUTCDay(), d]));
  const out: DatedPlan[] = [];
  for (let date = addDays(monday, 7); date <= until; date = addDays(date, 1)) {
    const day = byWeekday.get(date.getUTCDay());
    if (day) out.push({ ...day, date });
  }
  return out;
}

/** Días seguidos de trabajo de la racha que incluye a `date` (0 si no trabaja). */
export function workStreakAt(workDates: Iterable<Date>, date: Date): number {
  const set = new Set([...workDates].map(iso));
  if (!set.has(iso(date))) return 0;
  let count = 1;
  for (const step of [-1, 1]) {
    for (let t = date.getTime() + step * DAY_MS; set.has(iso(new Date(t))); t += step * DAY_MS) {
      count += 1;
    }
  }
  return count;
}
