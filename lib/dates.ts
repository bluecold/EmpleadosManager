/** Fechas es-AR: DD/MM/YYYY. Las fechas de DB son @db.Date (medianoche UTC). */

const dateFormatter = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

export function formatDate(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return dateFormatter.format(date);
}

/** "Diciembre 2026" a partir de mes (1-12) y año. */
export function periodLabel(month: number, year: number): string {
  const name = new Intl.DateTimeFormat("es-AR", {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
  return `${name[0].toUpperCase()}${name.slice(1)} ${year}`;
}

/** Valor para `<input type="date">` (yyyy-mm-dd) desde una fecha de DB (UTC). */
export function toDateInputValue(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

/**
 * Parsea el valor de un `<input type="date">` (yyyy-mm-dd) como fecha
 * calendario UTC (medianoche), consistente con los campos @db.Date.
 * Devuelve null si el formato es inválido.
 */
export function parseDateInput(value: string | null | undefined): Date | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  // Rechaza fechas inexistentes (ej. 2026-02-30 se roda a marzo).
  if (
    date.getUTCFullYear() !== Number(m[1]) ||
    date.getUTCMonth() !== Number(m[2]) - 1 ||
    date.getUTCDate() !== Number(m[3])
  ) {
    return null;
  }
  return date;
}

const BUSINESS_TIME_ZONE = "America/Argentina/Buenos_Aires";

const businessDateFormatter = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: BUSINESS_TIME_ZONE,
});

/** Día argentino (DD/MM/YYYY) de un instante real: createdAt, closedAt, etc. */
export function formatTimestampDate(value: Date): string {
  return businessDateFormatter.format(value);
}

/** Hoy en Argentina, como fecha calendario (medianoche UTC, igual que @db.Date). */
export function todayDbDate(now: Date = new Date()): Date {
  const [day, month, year] = formatTimestampDate(now).split("/").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Días calendario inclusivos entre dos fechas (solo componente fecha).
 * Usado para prorrateos y vacaciones; ignora hora y DST.
 */
export function inclusiveDays(from: Date, to: Date): number {
  const start = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const end = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  return Math.max(0, Math.round((end - start) / 86_400_000) + 1);
}
