/** Helpers puros de períodos de liquidación (mes/año) sobre fechas calendario UTC. */

export interface Period {
  month: number;
  year: number;
}

export interface DateRange {
  startDate: Date;
  endDate: Date;
}

export function isDateInPeriods(date: Date, periods: Period[]): boolean {
  return periods.some(
    (p) => p.month === date.getUTCMonth() + 1 && p.year === date.getUTCFullYear(),
  );
}

function clipKey(range: DateRange | null, period: Period): string | null {
  if (!range) return null;
  const start = Math.max(
    range.startDate.getTime(),
    Date.UTC(period.year, period.month - 1, 1),
  );
  const end = Math.min(range.endDate.getTime(), Date.UTC(period.year, period.month, 0));
  return end < start ? null : `${start}|${end}`;
}

/** ¿Cambian los días del rango que caen dentro del período? */
export function rangeChangeTouchesPeriod(
  before: DateRange | null,
  after: DateRange | null,
  period: Period,
): boolean {
  return clipKey(before, period) !== clipKey(after, period);
}

/** Meses del semestre previos al mes liquidado que no tienen liquidación cerrada. */
export function missingSemesterMonths(
  semester: { start: Date; end: Date },
  period: Period,
  closed: Period[],
): Period[] {
  const missing: Period[] = [];
  const year = semester.start.getUTCFullYear();
  for (let m = semester.start.getUTCMonth() + 1; m <= semester.end.getUTCMonth() + 1; m++) {
    if (year === period.year && m >= period.month) break;
    if (!closed.some((c) => c.month === m && c.year === year)) {
      missing.push({ month: m, year });
    }
  }
  return missing;
}
