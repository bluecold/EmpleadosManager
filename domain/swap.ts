import type { PlannedStatusLiteral } from "./schedules";

/** Situación de los dos empleados en el día en que uno cubre al otro. */
export interface SwapDay {
  dateLabel: string;
  /** Quien pasa a trabajar: debería tener franco ese día. */
  covering: { name: string; planned: PlannedStatusLiteral | null; attendance: string | null };
  /** Quien pasa a descansar: debería trabajar ese día. */
  resting: { name: string; planned: PlannedStatusLiteral | null; attendance: string | null };
}

const SWAPPABLE = new Set(["worked", "day_off"]);

/**
 * Devuelve el motivo por el que el cambio no corresponde, o null si es válido.
 * `planned: null` = sin plan ni régimen cargado: no se puede verificar y se permite.
 */
export function findSwapProblem(day: SwapDay): string | null {
  const { covering, resting, dateLabel } = day;
  for (const p of [covering, resting]) {
    if (p.attendance && !SWAPPABLE.has(p.attendance)) {
      return `${p.name} ya tiene una falta, licencia o franco compensatorio cargado el ${dateLabel}. Corregilo en Asistencia antes de cambiar el franco.`;
    }
  }
  if (covering.planned === "work") {
    return `${covering.name} no tiene franco el ${dateLabel}: ya le corresponde trabajar.`;
  }
  if (resting.planned === "day_off") {
    return `${resting.name} ya tiene franco el ${dateLabel}: no hay turno para cubrir.`;
  }
  return null;
}
