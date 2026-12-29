import { splitMoneyByHours } from "@/domain/schedules";
import { sumMoneyStrings } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { cachedQuery } from "@/lib/server-cache";

type MoneyLike = { toString(): string };

const TREND_MONTHS = 6;

/** Lo que devengó el mes: sin SAC (se informa aparte) ni adelantos (ya son sueldo pagado). */
const COST_FIELDS = [
  "baseAmount",
  "hoursAmount",
  "holidaysAmount",
  "attendanceBonus",
  "performanceBonus",
  "otherAdditions",
  "vacationPlus",
  "manualAdjustmentAmount",
] as const;

export type LaborCostItem = Record<(typeof COST_FIELDS)[number], MoneyLike> & {
  branchId: string | null;
  branchName: string | null;
  absencesDeduction: MoneyLike;
  sacAmount: MoneyLike;
  branchShares: { branchId: string | null; branchName: string; hoursWorked: MoneyLike }[];
};

export interface LaborCostSale {
  branchId: string;
  branchName: string;
  amount: MoneyLike;
}

export interface LaborCostRow {
  key: string;
  branchName: string;
  cost: string;
  sac: string;
  sales: string;
  /** Costo / ventas × 100, con un decimal. `null` si no hay ventas cargadas. */
  percent: number | null;
}

export interface LaborCostSummary {
  rows: LaborCostRow[];
  /** Solo las sucursales con ventas cargadas. */
  selling: LaborCostRow;
  /** Toda la empresa, incluidas oficinas y sucursales sin ventas. */
  company: LaborCostRow;
}

export function costPercent(cost: string, sales: string): number | null {
  return Number(sales) > 0 ? Math.round((Number(cost) / Number(sales)) * 1000) / 10 : null;
}

function totalRow(key: string, branchName: string, rows: LaborCostRow[]): LaborCostRow {
  const cost = sumMoneyStrings(rows.map((r) => r.cost));
  const sales = sumMoneyStrings(rows.map((r) => r.sales));
  return {
    key,
    branchName,
    cost,
    sac: sumMoneyStrings(rows.map((r) => r.sac)),
    sales,
    percent: costPercent(cost, sales),
  };
}

/** Costo laboral de cada sucursal (repartido por horas) contra sus ventas del mes. */
export function buildLaborCost(items: LaborCostItem[], sales: LaborCostSale[]): LaborCostSummary {
  const acc = new Map<string, { name: string; cost: string[]; sac: string[]; sales: string[] }>();
  const ensure = (id: string | null, name: string) => {
    const key = id ?? `name:${name}`;
    let entry = acc.get(key);
    if (!entry) {
      entry = { name, cost: [], sac: [], sales: [] };
      acc.set(key, entry);
    }
    return entry;
  };

  for (const s of sales) {
    if (Number(s.amount.toString()) > 0) {
      ensure(s.branchId, s.branchName).sales.push(s.amount.toString());
    }
  }
  for (const item of items) {
    const cost = sumMoneyStrings([
      ...COST_FIELDS.map((f) => item[f].toString()),
      `-${item.absencesDeduction}`,
    ]);
    const shares =
      item.branchShares.length > 0
        ? item.branchShares
        : [{ branchId: item.branchId, branchName: item.branchName ?? "Sin sucursal", hoursWorked: "0" }];
    const hours = shares.map((s) => s.hoursWorked.toString());
    const costs = splitMoneyByHours(cost, hours);
    const sacs = splitMoneyByHours(item.sacAmount.toString(), hours);
    shares.forEach((s, i) => {
      const entry = ensure(s.branchId, s.branchName);
      entry.cost.push(costs[i]);
      entry.sac.push(sacs[i]);
    });
  }

  const rows = [...acc.entries()]
    .map(([key, e]): LaborCostRow => {
      const cost = sumMoneyStrings(e.cost);
      const total = sumMoneyStrings(e.sales);
      return {
        key,
        branchName: e.name,
        cost,
        sac: sumMoneyStrings(e.sac),
        sales: total,
        percent: costPercent(cost, total),
      };
    })
    .sort((a, b) => a.branchName.localeCompare(b.branchName));

  return {
    rows,
    selling: totalRow("selling", "Sucursales con ventas", rows.filter((r) => r.percent != null)),
    company: totalRow("company", "Toda la empresa", rows),
  };
}

/** Horas trabajadas por sucursal: sin vacaciones ni francos, e incluye las guardadas en el banco. */
async function workedHoursByBranch(month: number, year: number): Promise<Record<string, number>> {
  const rows = await prisma.scheduleAttendance.findMany({
    where: {
      status: "worked",
      date: { gte: new Date(Date.UTC(year, month - 1, 1)), lte: new Date(Date.UTC(year, month, 0)) },
    },
    select: { branchId: true, hoursWorked: true, employee: { select: { defaultHours: true } } },
  });
  const hours: Record<string, number> = {};
  for (const r of rows) {
    hours[r.branchId] =
      (hours[r.branchId] ?? 0) + Number(r.hoursWorked ?? r.employee.defaultHours ?? 7);
  }
  return hours;
}

/** Costo laboral sobre ventas del período y de las liquidaciones anteriores (hasta 6 meses). */
export async function getLaborCostReport(month: number, year: number) {
  return cachedQuery(
    `reports:labor-cost:${year}-${month}`,
    ["payroll", "employees", "branches", "performance", "attendance"],
    async () => {
      const [payrolls, hoursByBranch] = await Promise.all([
        prisma.payroll.findMany({
          where: {
            OR: [{ periodYear: { lt: year } }, { periodYear: year, periodMonth: { lte: month } }],
          },
          orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
          take: TREND_MONTHS,
          include: { items: { include: { branchShares: true } } },
        }),
        workedHoursByBranch(month, year),
      ]);
      const sales = await prisma.branchMonthlySales.findMany({
        where: {
          OR: payrolls.map((p) => ({ periodMonth: p.periodMonth, periodYear: p.periodYear })),
        },
        include: { branch: { select: { name: true } } },
      });
      const months = payrolls.reverse().map((p) => ({
        month: p.periodMonth,
        year: p.periodYear,
        draft: p.status === "draft",
        summary: buildLaborCost(
          p.items,
          sales
            .filter((s) => s.periodMonth === p.periodMonth && s.periodYear === p.periodYear)
            .map((s) => ({
              branchId: s.branchId,
              branchName: s.branch.name,
              amount: s.actualAmount,
            })),
        ),
      }));
      return { months, hoursByBranch };
    },
    60_000,
  );
}
