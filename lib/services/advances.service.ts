import type { AdvanceType, RecordPaymentMethod } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/dates";
import { sumMoneyStrings } from "@/lib/money";
import { cachedQuery, invalidateCache } from "@/lib/server-cache";
import { assertDatesOpen } from "@/lib/services/period-lock.service";
import { isEmployedOn } from "@/domain/week";
import { ADVANCE_TYPE_LABELS, isAdvanceAddition } from "@/lib/labels";

export interface AdvanceInput {
  employeeId: string;
  type: AdvanceType;
  /** String normalizado para Decimal (siempre positivo; el tipo define el signo). */
  amount: string;
  date: Date;
  paymentMethod: RecordPaymentMethod;
  description: string | null;
}

const advanceInclude = {
  employee: {
    select: {
      id: true,
      fullName: true,
      branchId: true,
      branch: { select: { id: true, name: true } },
    },
  },
} as const;

async function validate(input: AdvanceInput) {
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("El monto debe ser mayor a 0.");
  }
  const employee = await prisma.employee.findUnique({
    where: { id: input.employeeId },
    select: { id: true, hireDate: true, terminationDate: true, fullName: true },
  });
  if (!employee) throw new Error("El empleado seleccionado no existe.");
  if (!isEmployedOn(employee, input.date)) {
    throw new Error(
      `${employee.fullName} no estaba en relación laboral el ${formatDate(input.date)}.`,
    );
  }
  return employee;
}

/** El período de liquidación se deriva siempre de la fecha del movimiento. */
function toData(input: AdvanceInput) {
  return {
    employeeId: input.employeeId,
    type: input.type,
    amount: input.amount,
    date: input.date,
    periodMonth: input.date.getUTCMonth() + 1,
    periodYear: input.date.getUTCFullYear(),
    paymentMethod: input.paymentMethod,
    description: input.description?.trim() ? input.description.trim() : null,
  };
}

async function getAdvanceDate(id: string): Promise<Date> {
  const current = await prisma.advanceBonus.findUnique({
    where: { id },
    select: { date: true },
  });
  if (!current) throw new Error("El concepto no existe.");
  return current.date;
}

export async function createAdvance(input: AdvanceInput) {
  await validate(input);
  await assertDatesOpen([input.date]);
  const created = await prisma.advanceBonus.create({ data: toData(input), include: advanceInclude });
  invalidateCache("advances");
  return created;
}

export async function updateAdvance(id: string, input: AdvanceInput) {
  await validate(input);
  await assertDatesOpen([await getAdvanceDate(id), input.date]);
  const updated = await prisma.advanceBonus.update({
    where: { id },
    data: toData(input),
    include: advanceInclude,
  });
  invalidateCache("advances");
  return updated;
}

export async function deleteAdvance(id: string) {
  await assertDatesOpen([await getAdvanceDate(id)]);
  await prisma.advanceBonus.delete({ where: { id } });
  invalidateCache("advances");
}

export async function getAdvance(id: string) {
  return prisma.advanceBonus.findUnique({ where: { id }, include: advanceInclude });
}

export interface AdvanceFilters {
  periodMonth: number;
  periodYear: number;
  employeeId?: string;
  type?: AdvanceType;
}

export async function listAdvances(filters: AdvanceFilters) {
  const key = `advances:list:${filters.periodYear}-${filters.periodMonth}:${filters.employeeId ?? ""}:${filters.type ?? ""}`;
  return cachedQuery(
    key,
    ["advances", "employees", "branches"],
    () =>
      prisma.advanceBonus.findMany({
        where: {
          periodMonth: filters.periodMonth,
          periodYear: filters.periodYear,
          ...(filters.employeeId ? { employeeId: filters.employeeId } : {}),
          ...(filters.type ? { type: filters.type } : {}),
        },
        include: advanceInclude,
        orderBy: [{ employee: { fullName: "asc" } }, { date: "asc" }, { createdAt: "asc" }],
      }),
    60_000,
  );
}

export interface PeriodAdvanceTotals {
  byType: Record<AdvanceType, string>;
  counts: Record<AdvanceType, number>;
  additions: string;
  deductions: string;
  /** additions - deductions (puede ser negativo). */
  netVariable: string;
}

/** Calcula los totales del período en memoria a partir de los movimientos ya cargados. */
export function computePeriodAdvanceTotals(
  rows: { type: AdvanceType; amount: { toString(): string } }[],
): PeriodAdvanceTotals {
  const byType: Record<AdvanceType, string> = {
    advance: "0.00",
    performance_bonus: "0.00",
    other_addition: "0.00",
    other_deduction: "0.00",
  };
  const counts: Record<AdvanceType, number> = {
    advance: 0,
    performance_bonus: 0,
    other_addition: 0,
    other_deduction: 0,
  };
  for (const t of Object.keys(byType) as AdvanceType[]) {
    const matching = rows.filter((r) => r.type === t);
    byType[t] = sumMoneyStrings(matching.map((r) => r.amount.toString()));
    counts[t] = matching.length;
  }

  const additions = sumMoneyStrings([
    byType.performance_bonus,
    byType.other_addition,
  ]);
  const deductions = sumMoneyStrings([byType.advance, byType.other_deduction]);
  const netVariable = sumMoneyStrings([
    additions,
    `-${deductions}`,
  ]);

  return { byType, counts, additions, deductions, netVariable };
}

/** Totales del período por tipo de concepto (sin filtros, para el resumen). */
export async function getPeriodAdvanceTotals(
  periodMonth: number,
  periodYear: number,
): Promise<PeriodAdvanceTotals> {
  const rows = await prisma.advanceBonus.findMany({
    where: { periodMonth, periodYear },
    select: { type: true, amount: true },
  });
  return computePeriodAdvanceTotals(rows);
}

/** Subtotales de una lista de movimientos (para agrupar por empleado en la UI). */
export function summarizeAdvances(
  rows: { type: AdvanceType; amount: { toString(): string } }[],
) {
  const additions = sumMoneyStrings(
    rows.filter((r) => isAdvanceAddition(r.type)).map((r) => r.amount.toString()),
  );
  const deductions = sumMoneyStrings(
    rows.filter((r) => !isAdvanceAddition(r.type)).map((r) => r.amount.toString()),
  );
  return {
    additions,
    deductions,
    net: sumMoneyStrings([additions, `-${deductions}`]),
    labels: ADVANCE_TYPE_LABELS,
  };
}
