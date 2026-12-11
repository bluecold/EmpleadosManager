/**
 * Helpers de semana laboral (Lunes a Domingo), puros y en fechas calendario UTC.
 * Todas las fechas de entrada se normalizan a medianoche UTC.
 */

function toUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** Lunes de la semana que contiene a `date` (si es domingo, es el lunes previo). */
export function startOfWeekMonday(date: Date): Date {
  const day = toUtcDay(date);
  const dow = day.getUTCDay(); // 0=domingo … 6=sábado
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  return addDays(day, diffToMonday);
}

export function addDays(date: Date, days: number): Date {
  const d = toUtcDay(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

/** Los 7 días (Lun…Dom) de la semana que empieza en `monday`. */
export function getWeekDays(monday: Date): Date[] {
  const start = startOfWeekMonday(monday);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export const WEEKDAY_LABELS_ES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;

/** ¿Estaba empleado en `date`? (desde el ingreso, inclusive, hasta la baja, inclusive). */
export function isEmployedOn(
  employee: { hireDate: Date; terminationDate: Date | null },
  date: Date,
): boolean {
  const d = toUtcDay(date);
  if (d < toUtcDay(employee.hireDate)) return false;
  if (employee.terminationDate && d > toUtcDay(employee.terminationDate)) return false;
  return true;
}

/** ¿Se cruzan los rangos de fechas [aStart,aEnd] y [bStart,bEnd]? (inclusive). */
export function dateRangesOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}
