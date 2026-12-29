import { calculateSac } from "@/domain/payroll";
import type { Period } from "@/domain/periods";
import { todayDbDate } from "@/lib/dates";
import { roundMoney, sumMoneyStrings } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { employedOverlapDays, grossOfItem, semesterRange } from "@/lib/services/payroll.service";
import { compensatoryHourlyRate, getCompensatoryBalancesMap } from "@/lib/services/planning.service";
import { getSettings } from "@/lib/services/settings.service";
import { listVacationSuggestions } from "@/lib/services/vacations.service";

type PayrollRef = Period & { status: "draft" | "closed" };

const indexOf = (p: Period) => p.year * 12 + p.month - 1;

/**
 * Próximo mes de pago de SAC sin cerrar, desde el mes actual. El mes anterior
 * solo cuenta si su liquidación quedó en borrador.
 */
export function nextSacPeriod(
  today: Date,
  sacMonths: number[],
  payrolls: PayrollRef[],
): Period | null {
  const current = indexOf({ month: today.getUTCMonth() + 1, year: today.getUTCFullYear() });
  for (let i = current - 1; i <= current + 12; i++) {
    const period = { month: (i % 12) + 1, year: Math.floor(i / 12) };
    if (!sacMonths.includes(period.month)) continue;
    const status = payrolls.find((p) => indexOf(p) === i)?.status;
    if (status === "closed" || (i < current && status !== "draft")) continue;
    return period;
  }
  return null;
}

export interface MonthlyGross extends Period {
  gross: string;
  /** Mejor remuneración cargada a mano para el SAC de ese mes. */
  override: string | null;
}

export interface SacEstimate {
  amount: string;
  /** `previous`: sin meses del semestre todavía; se usa el último mes liquidado. */
  basis: "semester" | "previous";
}

/** Estima el SAC de un empleado suponiendo que sigue trabajando hasta fin del semestre. */
export function estimateSac(
  period: Period,
  employee: { hireDate: Date; terminationDate: Date | null },
  history: MonthlyGross[],
): SacEstimate | null {
  const { start, end } = semesterRange(period.month, period.year);
  const first = indexOf({ month: start.getUTCMonth() + 1, year: start.getUTCFullYear() });
  const last = indexOf({ month: end.getUTCMonth() + 1, year: end.getUTCFullYear() });
  const days = employedOverlapDays(employee.hireDate, employee.terminationDate, start, end);

  const override = history.find((h) => indexOf(h) === indexOf(period))?.override;
  if (override) return { amount: calculateSac(override, days), basis: "semester" };

  const paid = history.filter((h) => Number(h.gross) > 0);
  const inSemester = paid.filter((h) => indexOf(h) >= first && indexOf(h) <= last);
  if (inSemester.length > 0) {
    const best = inSemester.reduce((a, b) => (Number(b.gross) > Number(a.gross) ? b : a));
    return { amount: calculateSac(best.gross, days), basis: "semester" };
  }
  const previous = paid.filter((h) => indexOf(h) < first);
  if (previous.length === 0) return null;
  const latest = previous.reduce((a, b) => (indexOf(b) > indexOf(a) ? b : a));
  return { amount: calculateSac(latest.gross, days), basis: "previous" };
}

export interface LiabilityRow {
  employeeId: string;
  fullName: string;
  branchName: string;
  active: boolean;
  balanceHours: number;
  /** Solo saldos a favor del empleado; si debe horas, "0.00". */
  balanceAmount: string;
  vacation: { suggested: number; taken: number; remaining: number } | null;
  sac: SacEstimate | null;
}

/** Lo que se debe hoy (horas y vacaciones) y el próximo aguinaldo, por empleado. */
export async function getLiabilitiesReport() {
  const today = todayDbDate();
  const vacationYear = today.getUTCFullYear();
  const [settings, employees, payrolls, vacations] = await Promise.all([
    getSettings(),
    prisma.employee.findMany({
      orderBy: { fullName: "asc" },
      include: { branch: { select: { name: true } } },
    }),
    prisma.payroll.findMany({
      where: { periodYear: { gte: vacationYear - 1 } },
      select: { id: true, periodMonth: true, periodYear: true, status: true },
    }),
    listVacationSuggestions(vacationYear),
  ]);
  const [balances, items] = await Promise.all([
    getCompensatoryBalancesMap(employees.map((e) => e.id)),
    prisma.payrollItem.findMany({
      where: { payrollId: { in: payrolls.map((p) => p.id) }, employee: { active: true } },
    }),
  ]);

  const periods = new Map(
    payrolls.map((p) => [p.id, { month: p.periodMonth, year: p.periodYear, status: p.status }]),
  );
  const sacPeriod = nextSacPeriod(today, settings.sacMonths, [...periods.values()]);

  const rows: LiabilityRow[] = employees
    .map((e) => {
      const balanceHours = Number(balances.get(e.id) ?? 0);
      const vacation = vacations.find((v) => v.employeeId === e.id);
      const history = items
        .filter((i) => i.employeeId === e.id)
        .map((i) => ({
          ...periods.get(i.payrollId)!,
          gross: grossOfItem(i),
          override: i.sacBestRemunerationOverride?.toString() ?? null,
        }));
      return {
        employeeId: e.id,
        fullName: e.fullName,
        branchName: e.branch.name,
        active: e.active,
        balanceHours,
        balanceAmount: roundMoney(Math.max(0, balanceHours) * compensatoryHourlyRate(e)),
        vacation: vacation
          ? {
              suggested: vacation.suggested,
              taken: vacation.takenInYear,
              remaining: vacation.remaining,
            }
          : null,
        sac: e.active && sacPeriod ? estimateSac(sacPeriod, e, history) : null,
      };
    })
    // Quien se fue solo aparece si le quedó saldo de horas.
    .filter((r) => r.active || r.balanceHours !== 0);

  const active = rows.filter((r) => r.active);
  return {
    vacationYear,
    sacPeriod,
    rows,
    totals: {
      balanceHours: rows.reduce((sum, r) => sum + Math.max(0, r.balanceHours), 0),
      balanceAmount: sumMoneyStrings(rows.map((r) => r.balanceAmount)),
      vacationDays: rows.reduce((sum, r) => sum + Math.max(0, r.vacation?.remaining ?? 0), 0),
      sacAmount: sumMoneyStrings(rows.flatMap((r) => (r.sac ? [r.sac.amount] : []))),
      sacWithoutData: active.filter((r) => !r.sac).length,
      sacFromPrevious: active.some((r) => r.sac?.basis === "previous"),
    },
  };
}
