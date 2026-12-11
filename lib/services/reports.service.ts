import { prisma } from "@/lib/prisma";
import { sumMoneyStrings } from "@/lib/money";
import { cachedQuery } from "@/lib/server-cache";

const HABERES_FIELDS = [
  "baseAmount",
  "hoursAmount",
  "holidaysAmount",
  "attendanceBonus",
  "performanceBonus",
  "otherAdditions",
  "vacationPlus",
  "sacAmount",
] as const;

const DESCUENTOS_FIELDS = [
  "absencesDeduction",
  "advancesDeduction",
  "otherDeductions",
] as const;

type MoneyLike = { toString(): string };

export interface BranchCostItem {
  branchName: string | null;
  baseAmount: MoneyLike;
  hoursAmount: MoneyLike;
  holidaysAmount: MoneyLike;
  attendanceBonus: MoneyLike;
  performanceBonus: MoneyLike;
  otherAdditions: MoneyLike;
  vacationPlus: MoneyLike;
  sacAmount: MoneyLike;
  absencesDeduction: MoneyLike;
  advancesDeduction: MoneyLike;
  otherDeductions: MoneyLike;
  manualAdjustmentAmount: MoneyLike;
  netTotal: MoneyLike;
  paidCash: MoneyLike;
  paidTransfer: MoneyLike;
  employee: { fullName: string };
}

export interface BranchCostRow {
  branchName: string;
  employeeCount: number;
  haberes: string;
  descuentos: string;
  manualAdjustment: string;
  netTotal: string;
  paid: string;
  pending: string;
}

/** Costo laboral por sucursal (según la sucursal snapshot de cada ítem). */
export function summarizeBranchCosts(items: BranchCostItem[]): BranchCostRow[] {
  const byBranch = new Map<string, BranchCostItem[]>();
  for (const item of items) {
    const name = item.branchName ?? "Sin sucursal";
    const list = byBranch.get(name) ?? [];
    list.push(item);
    byBranch.set(name, list);
  }

  const rows: BranchCostRow[] = [...byBranch.entries()].map(([branchName, list]) => {
    const haberes = sumMoneyStrings(
      HABERES_FIELDS.flatMap((f) => list.map((i) => i[f].toString())),
    );
    const descuentos = sumMoneyStrings(
      DESCUENTOS_FIELDS.flatMap((f) => list.map((i) => i[f].toString())),
    );
    const manualAdjustment = sumMoneyStrings(list.map((i) => i.manualAdjustmentAmount.toString()));
    const netTotal = sumMoneyStrings(list.map((i) => i.netTotal.toString()));
    const paid = sumMoneyStrings([
      sumMoneyStrings(list.map((i) => i.paidCash.toString())),
      sumMoneyStrings(list.map((i) => i.paidTransfer.toString())),
    ]);
    const pending = sumMoneyStrings([netTotal, `-${paid}`]);
    return {
      branchName,
      employeeCount: list.length,
      haberes,
      descuentos,
      manualAdjustment,
      netTotal,
      paid,
      pending,
    };
  });

  return rows.sort((a, b) => Number(b.netTotal) - Number(a.netTotal));
}

export interface CashSummary {
  netTotal: string;
  paidCash: string;
  paidTransfer: string;
  paidTotal: string;
  pendingTotal: string;
  /** Restante esperado en efectivo (preferencia del empleado), sin pagos ya hechos. */
  pendingCashExpected: string;
  pendingTransferExpected: string;
  /** Restante de empleados con preferencia mixta (el reparto se define al pagar). */
  pendingMixed: string;
}

type CashItem = {
  netTotal: { toString(): string };
  paidCash: { toString(): string };
  paidTransfer: { toString(): string };
  employee: { preferredPaymentMethod: string };
};

/** Resumen de caja: lo pagado por canal y lo que falta según preferencia de cobro. */
export function summarizeCash(items: CashItem[]): CashSummary {
  const paidCash = sumMoneyStrings(items.map((i) => i.paidCash.toString()));
  const paidTransfer = sumMoneyStrings(items.map((i) => i.paidTransfer.toString()));
  const paidTotal = sumMoneyStrings([paidCash, paidTransfer]);
  const netTotal = sumMoneyStrings(items.map((i) => i.netTotal.toString()));
  const pendingTotal = sumMoneyStrings([netTotal, `-${paidTotal}`]);

  const remainingOf = (i: CashItem) =>
    sumMoneyStrings([
      i.netTotal.toString(),
      `-${sumMoneyStrings([i.paidCash.toString(), i.paidTransfer.toString()])}`,
    ]);

  const pendingCashExpected = sumMoneyStrings(
    items
      .filter((i) => i.employee.preferredPaymentMethod === "cash")
      .map(remainingOf),
  );
  const pendingTransferExpected = sumMoneyStrings(
    items
      .filter((i) => i.employee.preferredPaymentMethod === "transfer")
      .map(remainingOf),
  );
  const pendingMixed = sumMoneyStrings(
    items
      .filter((i) => i.employee.preferredPaymentMethod === "mixed")
      .map(remainingOf),
  );

  return {
    netTotal,
    paidCash,
    paidTransfer,
    paidTotal,
    pendingTotal,
    pendingCashExpected,
    pendingTransferExpected,
    pendingMixed,
  };
}

type PendingSourceItem = {
  id: string;
  employeeId: string;
  branchName: string | null;
  netTotal: { toString(): string };
  paidCash: { toString(): string };
  paidTransfer: { toString(): string };
  paymentStatus: "pending" | "partial" | "paid";
  employee: {
    id: string;
    fullName: string;
    dni: string;
    paymentAlias: string | null;
    preferredPaymentMethod: "cash" | "transfer" | "mixed";
  };
};

/** Deriva empleados con saldo pendiente en memoria a partir de los ítems ya cargados. */
export function extractPendingPayments(items: PendingSourceItem[]) {
  return items
    .map((item) => {
      const paid = sumMoneyStrings([
        item.paidCash.toString(),
        item.paidTransfer.toString(),
      ]);
      const remaining = sumMoneyStrings([item.netTotal.toString(), `-${paid}`]);
      return {
        itemId: item.id,
        employeeId: item.employeeId,
        fullName: item.employee.fullName,
        dni: item.employee.dni,
        branchName: item.branchName ?? "Sin sucursal",
        paymentAlias: item.employee.paymentAlias,
        preferredPaymentMethod: item.employee.preferredPaymentMethod,
        netTotal: item.netTotal.toString(),
        paidCash: item.paidCash.toString(),
        paidTransfer: item.paidTransfer.toString(),
        remaining,
        paymentStatus: item.paymentStatus,
      };
    })
    .filter((row) => Number(row.remaining) > 0);
}

/** Empleados con saldo pendiente, con alias/CBU a mano para copiar rápido. */
export async function listPendingPayments(payrollId: string) {
  const items = await prisma.payrollItem.findMany({
    where: { payrollId },
    include: {
      employee: {
        select: {
          id: true,
          fullName: true,
          dni: true,
          paymentAlias: true,
          preferredPaymentMethod: true,
        },
      },
    },
    orderBy: { employee: { fullName: "asc" } },
  });

  return extractPendingPayments(items);
}

const payrollItemsInclude = {
  items: {
    include: {
      employee: {
        select: {
          id: true,
          fullName: true,
          dni: true,
          role: true,
          paymentAlias: true,
          preferredPaymentMethod: true,
          branchId: true,
          branch: { select: { name: true } },
        },
      },
    },
    orderBy: { employee: { fullName: "asc" as const } },
  },
};

/** Última liquidación (solo cabecera). */
export async function getLatestPayrollPeriod() {
  return cachedQuery(
    "reports:latest-period",
    ["payroll"],
    () =>
      prisma.payroll.findFirst({
        orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
        select: { id: true, periodMonth: true, periodYear: true, status: true },
      }),
    60_000,
  );
}

/** Última liquidación completa en un solo query (evita waterfall en dashboard y reportes). */
export async function getLatestPayrollWithItems() {
  return cachedQuery(
    "reports:latest-with-items",
    ["payroll", "employees", "branches"],
    () =>
      prisma.payroll.findFirst({
        orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
        include: payrollItemsInclude,
      }),
    60_000,
  );
}

/** Ítems completos de un período (para reportes, dashboard y exportaciones). */
export async function getPayrollItemsByPeriod(month: number, year: number) {
  return cachedQuery(
    `reports:period:${year}-${month}`,
    ["payroll", "employees", "branches"],
    () =>
      prisma.payroll.findUnique({
        where: { periodMonth_periodYear: { periodMonth: month, periodYear: year } },
        include: payrollItemsInclude,
      }),
    60_000,
  );
}

export interface MonthlyComparisonRow {
  payrollId: string;
  periodMonth: number;
  periodYear: number;
  status: "draft" | "closed";
  employeeCount: number;
  haberes: string;
  descuentos: string;
  netTotal: string;
  paid: string;
  pending: string;
  unjustifiedAbsences: number;
  lateArrivals: number;
  vacationDays: number;
  /** Variación porcentual del neto respecto al período anterior, o null si no aplica. */
  deltaNetPercent: number | null;
  byBranch: Record<string, string>;
}

export interface MonthlyComparison {
  months: MonthlyComparisonRow[];
  branchNames: string[];
}

type ComparisonPayrollSource = {
  id: string;
  periodMonth: number;
  periodYear: number;
  status: "draft" | "closed";
  items: (Omit<BranchCostItem, "employee"> & {
    unjustifiedAbsences: number;
    lateArrivals: number;
    vacationDays: number;
  })[];
};

/** Construye la serie histórica comparativa (orden cronológico ascendente) en memoria. */
export function buildMonthlyComparison(
  payrollsDesc: ComparisonPayrollSource[],
): MonthlyComparison {
  const chronological = [...payrollsDesc].reverse();
  const branchSet = new Set<string>();

  const months: MonthlyComparisonRow[] = chronological.map((p, idx) => {
    const haberes = sumMoneyStrings(
      HABERES_FIELDS.flatMap((f) => p.items.map((i) => i[f].toString())),
    );
    const descuentos = sumMoneyStrings(
      DESCUENTOS_FIELDS.flatMap((f) => p.items.map((i) => i[f].toString())),
    );
    const netTotal = sumMoneyStrings(p.items.map((i) => i.netTotal.toString()));
    const paid = sumMoneyStrings([
      sumMoneyStrings(p.items.map((i) => i.paidCash.toString())),
      sumMoneyStrings(p.items.map((i) => i.paidTransfer.toString())),
    ]);
    const pending = sumMoneyStrings([netTotal, `-${paid}`]);

    const byBranch: Record<string, string> = {};
    const grouped = new Map<string, string[]>();
    for (const item of p.items) {
      const bName = item.branchName ?? "Sin sucursal";
      branchSet.add(bName);
      const list = grouped.get(bName) ?? [];
      list.push(item.netTotal.toString());
      grouped.set(bName, list);
    }
    for (const [bName, vals] of grouped.entries()) {
      byBranch[bName] = sumMoneyStrings(vals);
    }

    let deltaNetPercent: number | null = null;
    if (idx > 0) {
      const prevNet = Number(
        sumMoneyStrings(chronological[idx - 1].items.map((i) => i.netTotal.toString())),
      );
      const curNet = Number(netTotal);
      if (prevNet > 0) {
        deltaNetPercent = Math.round(((curNet - prevNet) / prevNet) * 1000) / 10;
      }
    }

    return {
      payrollId: p.id,
      periodMonth: p.periodMonth,
      periodYear: p.periodYear,
      status: p.status,
      employeeCount: p.items.length,
      haberes,
      descuentos,
      netTotal,
      paid,
      pending,
      unjustifiedAbsences: p.items.reduce((s, i) => s + i.unjustifiedAbsences, 0),
      lateArrivals: p.items.reduce((s, i) => s + i.lateArrivals, 0),
      vacationDays: p.items.reduce((s, i) => s + i.vacationDays, 0),
      deltaNetPercent,
      byBranch,
    };
  });

  return {
    months,
    branchNames: [...branchSet].sort((a, b) => a.localeCompare(b)),
  };
}

/** Últimos `limit` períodos liquidados para reportes históricos comparativos. */
export async function listMonthlyComparison(limit = 12): Promise<MonthlyComparison> {
  return cachedQuery(
    `reports:comparison:${limit}`,
    ["payroll", "employees", "branches"],
    async () => {
      const payrolls = await prisma.payroll.findMany({
        orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
        take: limit,
        select: {
          id: true,
          periodMonth: true,
          periodYear: true,
          status: true,
          items: {
            select: {
              branchName: true,
              baseAmount: true,
              hoursAmount: true,
              holidaysAmount: true,
              attendanceBonus: true,
              performanceBonus: true,
              otherAdditions: true,
              vacationPlus: true,
              sacAmount: true,
              absencesDeduction: true,
              advancesDeduction: true,
              otherDeductions: true,
              manualAdjustmentAmount: true,
              netTotal: true,
              paidCash: true,
              paidTransfer: true,
              unjustifiedAbsences: true,
              lateArrivals: true,
              vacationDays: true,
            },
          },
        },
      });
      return buildMonthlyComparison(payrolls);
    },
    60_000,
  );
}
