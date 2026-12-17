import { periodLabel } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { isDateInPeriods, rangeChangeTouchesPeriod, type DateRange, type Period } from "@/domain/periods";

/** Períodos con liquidación cerrada. Se lee siempre de la base (sin caché). */
export async function listClosedPeriods(): Promise<Period[]> {
  const rows = await prisma.payroll.findMany({
    where: { status: "closed" },
    select: { periodMonth: true, periodYear: true },
  });
  return rows.map((r) => ({ month: r.periodMonth, year: r.periodYear }));
}

function closedError(month: number, year: number, hint: string): Error {
  return new Error(
    `La liquidación de ${periodLabel(month, year)} ya está cerrada: este cambio no se vería reflejado en el sueldo. ${hint}`,
  );
}

/** Rechaza movimientos con fecha dentro de un mes ya liquidado y cerrado. */
export async function assertDatesOpen(
  dates: Date[],
  hint = "Cargalo con fecha de un mes abierto o usá un ajuste manual en la próxima liquidación.",
): Promise<void> {
  const closed = await listClosedPeriods();
  for (const date of dates) {
    if (isDateInPeriods(date, closed)) {
      throw closedError(date.getUTCMonth() + 1, date.getUTCFullYear(), hint);
    }
  }
}

/**
 * Para registros con rango (vacaciones): solo rechaza si cambian los días que
 * caen dentro de un mes cerrado. Permite, por ejemplo, extender el tramo abierto.
 */
export async function assertRangeChangeOpen(
  before: DateRange | null,
  after: DateRange | null,
): Promise<void> {
  const closed = await listClosedPeriods();
  const hit = closed.find((p) => rangeChangeTouchesPeriod(before, after, p));
  if (hit) {
    throw closedError(
      hit.month,
      hit.year,
      "Cargá por separado solo los días de los meses que siguen abiertos.",
    );
  }
}
