import { inclusiveDays, todayDbDate } from "@/lib/dates";

/**
 * Días de vacaciones sugeridos (referencia LCT Argentina), función pura.
 *
 * - Ingresó en el mismo año calendario y trabajó menos de 6 meses:
 *   1 día cada 20 días trabajados (solo días corridos desde el ingreso).
 * - Antigüedad: < 5 años → 14 días · 5-10 → 21 · 10-20 → 28 · > 20 → 35.
 *
 * Es una *sugerencia* para la UI; el registro real vive en VacationRecord.
 */
export function suggestedVacationDays(
  hireDate: Date,
  referenceDate: Date = todayDbDate(),
): number {
  const workedDays = inclusiveDays(hireDate, referenceDate);

  const sameCalendarYear =
    hireDate.getUTCFullYear() === referenceDate.getUTCFullYear();
  if (sameCalendarYear && workedDays < 182) {
    return Math.floor(workedDays / 20);
  }

  const years =
    (referenceDate.getTime() - hireDate.getTime()) / (365.25 * 86_400_000);
  if (years < 5) return 14;
  if (years < 10) return 21;
  if (years < 20) return 28;
  return 35;
}

/**
 * Días de unas vacaciones que caen dentro de un período dado (recorte inclusivo).
 * Ej.: vacaciones 28/12–05/01 dentro de diciembre → 4 días (28,29,30,31).
 * Lo usará el motor de liquidación para el plus vacacional del mes.
 */
export function vacationDaysInPeriod(
  vacationStart: Date,
  vacationEnd: Date,
  periodStart: Date,
  periodEnd: Date,
): number {
  const start = new Date(
    Math.max(vacationStart.getTime(), periodStart.getTime()),
  );
  const end = new Date(
    Math.min(vacationEnd.getTime(), periodEnd.getTime()),
  );
  if (end < start) return 0;
  return inclusiveDays(start, end);
}

/** Años de antigüedad cumplidos en la fecha de referencia. */
export function seniorityYears(hireDate: Date, referenceDate: Date = todayDbDate()): number {
  let years = referenceDate.getUTCFullYear() - hireDate.getUTCFullYear();
  const anniversaryNotReached =
    referenceDate.getUTCMonth() < hireDate.getUTCMonth() ||
    (referenceDate.getUTCMonth() === hireDate.getUTCMonth() &&
      referenceDate.getUTCDate() < hireDate.getUTCDate());
  if (anniversaryNotReached) years -= 1;
  return Math.max(0, years);
}
