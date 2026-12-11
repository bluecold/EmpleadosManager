/**
 * Generador puro de feriados nacionales argentinos (Ley 27.399) para cualquier año.
 * Calcula Carnaval, Jueves Santo y Viernes Santo con el algoritmo gregoriano de Pascua.
 * Los feriados trasladables se cargan en su fecha base y luego pueden ajustarse en la UI
 * si el calendario oficial de ese año dispone un traslado o puente.
 */

export interface NationalHolidayEntry {
  /** YYYY-MM-DD */
  dateIso: string;
  name: string;
  multiplier: string;
}

/** Domingo de Pascua (algoritmo gregoriano de Meeus/Jones/Butcher), en UTC medianoche. */
export function easterSundayUtc(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=marzo, 4=abril
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function shiftIso(base: Date, days: number): string {
  const d = new Date(base.getTime());
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Devuelve los 17 feriados nacionales base de Argentina para `year`, ordenados por fecha. */
export function getArgentineNationalHolidays(year: number): NationalHolidayEntry[] {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error("El año debe estar entre 2000 y 2100.");
  }

  const easter = easterSundayUtc(year);
  const y = String(year);

  const list: NationalHolidayEntry[] = [
    { dateIso: `${y}-01-01`, name: "Año Nuevo", multiplier: "2.00" },
    { dateIso: shiftIso(easter, -48), name: "Carnaval", multiplier: "2.00" },
    { dateIso: shiftIso(easter, -47), name: "Carnaval", multiplier: "2.00" },
    { dateIso: `${y}-03-24`, name: "Día Nacional de la Memoria", multiplier: "2.00" },
    { dateIso: `${y}-04-02`, name: "Día del Veterano y de los Caídos en Malvinas", multiplier: "2.00" },
    { dateIso: shiftIso(easter, -3), name: "Jueves Santo", multiplier: "2.00" },
    { dateIso: shiftIso(easter, -2), name: "Viernes Santo", multiplier: "2.00" },
    { dateIso: `${y}-05-01`, name: "Día del Trabajador", multiplier: "2.00" },
    { dateIso: `${y}-05-25`, name: "Día de la Revolución de Mayo", multiplier: "2.00" },
    { dateIso: `${y}-06-17`, name: "Paso a la inmortalidad del Gral. Martín de Güemes", multiplier: "2.00" },
    { dateIso: `${y}-06-20`, name: "Paso a la inmortalidad del Gral. Manuel Belgrano", multiplier: "2.00" },
    { dateIso: `${y}-07-09`, name: "Día de la Independencia", multiplier: "2.00" },
    { dateIso: `${y}-08-17`, name: "Paso a la inmortalidad del Gral. José de San Martín", multiplier: "2.00" },
    { dateIso: `${y}-10-12`, name: "Día del Respeto a la Diversidad Cultural", multiplier: "2.00" },
    { dateIso: `${y}-11-20`, name: "Día de la Soberanía Nacional", multiplier: "2.00" },
    { dateIso: `${y}-12-08`, name: "Inmaculada Concepción", multiplier: "2.00" },
    { dateIso: `${y}-12-25`, name: "Navidad", multiplier: "2.00" },
  ];

  return list.sort((a, b) =>
    a.dateIso === b.dateIso
      ? a.name.localeCompare(b.name)
      : a.dateIso.localeCompare(b.dateIso),
  );
}
