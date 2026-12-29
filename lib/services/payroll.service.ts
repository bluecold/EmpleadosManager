import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";

import { calculatePayroll, type EmployeePayrollInput } from "@/domain/payroll";
import {
  allocatePayrollBranchShares,
  buildMonFriWeeklyPattern,
  resolveDayFromSchedule,
  resolveEffectiveSchedule,
  resolvePayableAttendanceHours,
  type BranchHoursBucket,
} from "@/domain/schedules";
import { missingSemesterMonths } from "@/domain/periods";
import { vacationDaysInPeriod } from "@/domain/vacation";
import { isEmployedOn } from "@/domain/week";
import { inclusiveDays } from "@/lib/dates";
import { sumMoneyStrings } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { cachedQuery, invalidateCache } from "@/lib/server-cache";
import { listClosedPeriods } from "@/lib/services/period-lock.service";
import { getSettings } from "@/lib/services/settings.service";

const DEC0 = "0.00";

export function periodRange(month: number, year: number) {
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 0));
  return { start, end };
}

export function semesterRange(month: number, year: number) {
  const firstHalf = month <= 7;
  const start = firstHalf
    ? new Date(Date.UTC(year, 0, 1))
    : new Date(Date.UTC(year, 6, 1));
  const end = firstHalf
    ? new Date(Date.UTC(year, 5, 30))
    : new Date(Date.UTC(year, 11, 31));
  return { start, end };
}

export function employedOverlapDays(
  hireDate: Date,
  terminationDate: Date | null,
  rangeStart: Date,
  rangeEnd: Date,
): number {
  const start = hireDate > rangeStart ? hireDate : rangeStart;
  const end =
    terminationDate && terminationDate < rangeEnd ? terminationDate : rangeEnd;
  if (end < start) return 0;
  return inclusiveDays(start, end);
}

/** Remuneración del mes sin SAC: base para la mejor remuneración del semestre. */
export function grossOfItem(item: {
  baseAmount: Prisma.Decimal;
  hoursAmount: Prisma.Decimal;
  holidaysAmount: Prisma.Decimal;
  attendanceBonus: Prisma.Decimal;
  performanceBonus: Prisma.Decimal;
  otherAdditions: Prisma.Decimal;
  vacationPlus: Prisma.Decimal;
  manualAdjustmentAmount: Prisma.Decimal;
}): string {
  return sumMoneyStrings([
    item.baseAmount.toString(),
    item.hoursAmount.toString(),
    item.holidaysAmount.toString(),
    item.attendanceBonus.toString(),
    item.performanceBonus.toString(),
    item.otherAdditions.toString(),
    item.vacationPlus.toString(),
    item.manualAdjustmentAmount.toString(),
  ]);
}

export async function listPayrolls() {
  return cachedQuery(
    "payroll:list",
    ["payroll"],
    async () => {
      const payrolls = await prisma.payroll.findMany({
        orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
        include: {
          items: {
            select: { netTotal: true, paidCash: true, paidTransfer: true },
          },
          _count: { select: { items: true } },
        },
      });
      return payrolls.map((p) => {
        const net = sumMoneyStrings(p.items.map((i) => i.netTotal.toString()));
        const paid = sumMoneyStrings([
          ...p.items.map((i) => i.paidCash.toString()),
          ...p.items.map((i) => i.paidTransfer.toString()),
        ]);
        const pending = sumMoneyStrings([net, `-${paid}`]);
        const { items, ...rest } = p;
        void items;
        return {
          ...rest,
          employeeCount: p._count.items,
          netTotal: net,
          paidTotal: paid,
          pendingTotal: pending,
        };
      });
    },
    60_000,
  );
}

export async function getPayrollById(id: string) {
  return cachedQuery(
    `payroll:detail:${id}`,
    ["payroll", "employees", "branches"],
    () =>
      prisma.payroll.findUnique({
        where: { id },
        include: {
          items: {
            include: {
              employee: { include: { branch: { select: { id: true, name: true } } } },
              payments: { orderBy: { createdAt: "desc" } },
              branchShares: { orderBy: { netAmount: "desc" } },
            },
            orderBy: { employee: { fullName: "asc" } },
          },
        },
      }),
    60_000,
  );
}

export async function getPayrollByPeriod(month: number, year: number) {
  const payroll = await prisma.payroll.findUnique({
    where: { periodMonth_periodYear: { periodMonth: month, periodYear: year } },
    select: { id: true },
  });
  return payroll;
}

/** Meses del semestre sin liquidación cerrada: el SAC no puede considerarlos. */
export async function listMissingSacMonths(month: number, year: number) {
  return missingSemesterMonths(
    semesterRange(month, year),
    { month, year },
    await listClosedPeriods(),
  );
}

const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

type PayrollSettings = Awaited<ReturnType<typeof getSettings>>;

/** Serializa recálculo y cierre de una misma liquidación. */
async function lockPayroll(tx: Prisma.TransactionClient, payrollId: string) {
  await tx.$queryRaw`SELECT id FROM payrolls WHERE id = ${payrollId}::uuid FOR UPDATE`;
  return tx.payroll.findUnique({ where: { id: payrollId } });
}

export async function generatePayroll(month: number, year: number) {
  const settings = await getSettings();
  const result = await prisma.$transaction(
    (tx) => recalculateDraft(tx, settings, month, year),
    TX_OPTIONS,
  );
  invalidateCache("payroll");
  return result;
}

async function recalculateDraft(
  tx: Prisma.TransactionClient,
  settings: PayrollSettings,
  month: number,
  year: number,
) {
  const { start: periodStart, end: periodEnd } = periodRange(month, year);
  const sacDue = settings.sacMonths.includes(month);
  const semester = semesterRange(month, year);
  const daysInPeriod = periodEnd.getUTCDate();

    let payroll = await tx.payroll.findUnique({
      where: { periodMonth_periodYear: { periodMonth: month, periodYear: year } },
    });
    if (payroll) payroll = await lockPayroll(tx, payroll.id);
    if (payroll?.status === "closed") {
      throw new Error("Ese período ya está cerrado: no se puede recalcular.");
    }
    if (!payroll) {
      payroll = await tx.payroll.create({
        data: { periodMonth: month, periodYear: year, status: "draft" },
      });
    }

    const existingItems = await tx.payrollItem.findMany({
      where: { payrollId: payroll.id },
      select: {
        employeeId: true,
        manualAdjustmentAmount: true,
        manualAdjustmentNotes: true,
        sacBestRemunerationOverride: true,
      },
    });
    const preserved = new Map(existingItems.map((i) => [i.employeeId, i]));

    await tx.payrollItem.deleteMany({ where: { payrollId: payroll.id } });

    const employees = await tx.employee.findMany({
      where: {
        hireDate: { lte: periodEnd },
        OR: [{ terminationDate: null }, { terminationDate: { gte: periodStart } }],
      },
      include: {
        branch: {
          select: {
            id: true,
            name: true,
            shiftTemplates: true,
          },
        },
        workSchedules: { orderBy: { effectiveFrom: "desc" } },
      },
      orderBy: { fullName: "asc" },
    });
    const employeeIds = employees.map((e) => e.id);

    const [attendances, vacations, advances, holidays, priorItems] = await Promise.all([
      tx.scheduleAttendance.findMany({
        where: {
          employeeId: { in: employeeIds },
          date: { gte: periodStart, lte: periodEnd },
        },
        include: { branch: { select: { id: true, name: true } } },
        orderBy: { date: "asc" },
      }),
      tx.vacationRecord.findMany({
        where: {
          employeeId: { in: employeeIds },
          startDate: { lte: periodEnd },
          endDate: { gte: periodStart },
        },
      }),
      tx.advanceBonus.findMany({
        where: {
          employeeId: { in: employeeIds },
          periodMonth: month,
          periodYear: year,
        },
      }),
      tx.holiday.findMany({
        where: { date: { gte: periodStart, lte: periodEnd } },
      }),
      sacDue
        ? tx.payrollItem.findMany({
            where: {
              employeeId: { in: employeeIds },
              payroll: {
                status: "closed",
                periodYear: year,
                periodMonth: {
                  gte: semester.start.getUTCMonth() + 1,
                  lte: semester.end.getUTCMonth() + 1,
                },
                NOT: { periodMonth: month, periodYear: year },
              },
            },
            select: {
              employeeId: true,
              baseAmount: true,
              hoursAmount: true,
              holidaysAmount: true,
              attendanceBonus: true,
              performanceBonus: true,
              otherAdditions: true,
              vacationPlus: true,
              manualAdjustmentAmount: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const holidayMultiplierByISO = new Map<string, string>();
    for (const h of holidays) {
      const key = h.date.toISOString().slice(0, 10);
      const prev = holidayMultiplierByISO.get(key);
      if (!prev || Number(h.multiplier.toString()) > Number(prev)) {
        holidayMultiplierByISO.set(key, h.multiplier.toString());
      }
    }

    const bestByEmployee = new Map<string, string>();
    if (sacDue) {
      for (const item of priorItems) {
        const gross = grossOfItem(item);
        const prev = bestByEmployee.get(item.employeeId);
        if (!prev || Number(gross) > Number(prev)) {
          bestByEmployee.set(item.employeeId, gross);
        }
      }
    }

    const rowsToCreate: Prisma.PayrollItemCreateManyInput[] = [];
    const sharesToCreate: Prisma.PayrollItemBranchShareCreateManyInput[] = [];

    for (const emp of employees) {
      const empAtt = attendances.filter((a) => a.employeeId === emp.id);
      const worked = empAtt.filter((a) => a.status === "worked");
      const compOff = empAtt.filter((a) => a.status === "compensatory_off");
      const attDatesSet = new Set(empAtt.map((a) => a.date.toISOString().slice(0, 10)));

      let commonHours = DEC0;
      const holidayEntries: { quantity: string; multiplier: string }[] = [];
      const branchBuckets: BranchHoursBucket[] = [];

      // 1) Días trabajados (descontando horas enviadas al banco compensatorio)
      for (const a of worked) {
        const iso = a.date.toISOString().slice(0, 10);
        const isHoliday = a.isHoliday || holidayMultiplierByISO.has(iso);
        const multiplier = holidayMultiplierByISO.get(iso) ?? "2";

        if (emp.payType === "hourly") {
          const { payableHours } = resolvePayableAttendanceHours({
            status: "worked",
            hoursWorked: a.hoursWorked,
            bankedHours: a.bankedHours,
            compensatedHours: a.compensatedHours,
          });
          if (Number(payableHours) > 0) {
            if (isHoliday) {
              holidayEntries.push({ quantity: payableHours, multiplier });
            } else {
              commonHours = sumMoneyStrings([commonHours, payableHours]);
            }
            branchBuckets.push({
              branchId: a.branch.id,
              branchName: a.branch.name,
              hours: payableHours,
            });
          }
        } else {
          if (isHoliday) {
            holidayEntries.push({
              quantity: a.holidayFraction.toString(),
              multiplier,
            });
          }
          const refHours =
            a.hoursWorked?.toString() ?? emp.defaultHours?.toString() ?? "7.00";
          branchBuckets.push({
            branchId: a.branch.id,
            branchName: a.branch.name,
            hours: refHours,
          });
        }
      }

      // 2) Francos compensatorios tomados: se liquidan como horas normales pagas
      for (const c of compOff) {
        const { payableHours } = resolvePayableAttendanceHours({
          status: "compensatory_off",
          hoursWorked: null,
          bankedHours: c.bankedHours,
          compensatedHours: c.compensatedHours,
        });
        if (emp.payType === "hourly" && Number(payableHours) > 0) {
          commonHours = sumMoneyStrings([commonHours, payableHours]);
          branchBuckets.push({
            branchId: c.branch.id,
            branchName: c.branch.name,
            hours: payableHours,
          });
        }
      }

      // 3) Vacaciones del empleado en el período
      const empVacations = vacations.filter((v) => v.employeeId === emp.id);
      const vacationDays = empVacations.reduce(
        (sum, v) =>
          sum + vacationDaysInPeriod(v.startDate, v.endDate, periodStart, periodEnd),
        0,
      );

      // Para personal por hora en vacaciones: acredita las horas de sus días laborables de vacaciones según su régimen vigente
      if (emp.payType === "hourly" && vacationDays > 0) {
        const fallbackHours =
          emp.defaultHours?.toString() ??
          (emp.role === "administrativo" ? "6.00" : "7.00");
        for (let dayNum = 1; dayNum <= daysInPeriod; dayNum++) {
          const dayDate = new Date(Date.UTC(year, month - 1, dayNum));
          if (!isEmployedOn(emp, dayDate)) continue;
          const iso = dayDate.toISOString().slice(0, 10);
          if (attDatesSet.has(iso)) continue;
          const inVac = empVacations.some(
            (v) => dayDate >= v.startDate && dayDate <= v.endDate,
          );
          if (!inVac) continue;

          const eff = resolveEffectiveSchedule(emp.workSchedules, dayDate);
          const resolved = eff
            ? resolveDayFromSchedule(eff, dayDate, emp.branch.shiftTemplates)
            : emp.role === "administrativo"
              ? resolveDayFromSchedule(
                  {
                    effectiveFrom: emp.hireDate,
                    kind: "fixed_weekly",
                    dailyHours: fallbackHours,
                    shiftLabel: null,
                    startTime: "09:00",
                    endTime: null,
                    restWeekday: 0,
                    weeklyPattern: buildMonFriWeeklyPattern(fallbackHours),
                  },
                  dayDate,
                  emp.branch.shiftTemplates,
                )
              : resolveDayFromSchedule(
                  {
                    effectiveFrom: emp.hireDate,
                    kind: "rotating_6x1",
                    dailyHours: fallbackHours,
                    shiftLabel: null,
                    startTime: null,
                    endTime: null,
                    restWeekday: 0,
                    weeklyPattern: null,
                  },
                  dayDate,
                  emp.branch.shiftTemplates,
                );

          if (resolved.status === "work" && Number(resolved.plannedHours) > 0) {
            commonHours = sumMoneyStrings([commonHours, resolved.plannedHours]);
            branchBuckets.push({
              branchId: emp.branch.id,
              branchName: emp.branch.name,
              hours: resolved.plannedHours,
            });
          }
        }
      }

      const empAdvances = advances.filter((x) => x.employeeId === emp.id);
      const sumByType = (types: string[]) =>
        sumMoneyStrings(
          empAdvances
            .filter((x) => types.includes(x.type))
            .map((x) => x.amount.toString()),
        );

      const employedDays = employedOverlapDays(
        emp.hireDate,
        emp.terminationDate,
        periodStart,
        periodEnd,
      );
      const isFull =
        emp.hireDate <= periodStart &&
        (!emp.terminationDate || emp.terminationDate >= periodEnd);

      const kept = preserved.get(emp.id);
      const override = kept?.sacBestRemunerationOverride?.toString() ?? null;
      const best = sacDue ? (override ?? bestByEmployee.get(emp.id) ?? null) : null;

      const engineInput: EmployeePayrollInput = {
        payType: emp.payType,
        baseRate: emp.baseRate.toString(),
        employedDaysInPeriod: employedDays,
        isFullPeriodEmployed: isFull,
        workedRecordDays: worked.length + compOff.length,
        commonHours,
        holidayEntries,
        unjustifiedAbsences: empAtt.filter(
          (a) => a.status === "absent_unjustified",
        ).length,
        lateArrivals: worked.filter((a) => a.lateMinutes > 0).length,
        vacationDays,
        performanceBonus: sumByType(["performance_bonus"]),
        otherAdditions: sumByType(["other_addition"]),
        advancesDeduction: sumByType(["advance"]),
        otherDeductions: sumByType(["other_deduction"]),
        manualAdjustmentAmount: kept?.manualAdjustmentAmount.toString() ?? DEC0,
        sac: {
          due: sacDue,
          bestRemuneration: best,
          // El valor cargado a mano siempre manda sobre el cálculo automático.
          includeCurrentPeriod:
            override == null && periodStart >= semester.start && periodStart <= semester.end,
          daysEmployedInSemester: employedOverlapDays(
            emp.hireDate,
            emp.terminationDate,
            semester.start,
            semester.end,
          ),
        },
      };

      const calc = calculatePayroll(
        {
          attendanceBonusType: settings.attendanceBonusType,
          attendanceBonusValue: settings.attendanceBonusValue.toString(),
          maxUnjustifiedAbsences: settings.maxUnjustifiedAbsences,
          maxLateArrivals: settings.maxLateArrivals,
          holidayDivisorMonthly: settings.holidayDivisorMonthly.toString(),
        },
        engineInput,
      );

      const itemId = randomUUID();
      rowsToCreate.push({
        id: itemId,
        payrollId: payroll.id,
        employeeId: emp.id,
        branchId: emp.branch.id,
        branchName: emp.branch.name,
        payTypeSnapshot: emp.payType,
        baseRateSnapshot: emp.baseRate,
        workedDays: calc.workedDays,
        hoursWorked: calc.hoursWorked,
        holidayHours: calc.holidayHours,
        holidayDays: calc.holidayDays,
        unjustifiedAbsences: calc.unjustifiedAbsences,
        lateArrivals: calc.lateArrivals,
        vacationDays: calc.vacationDays,
        baseAmount: calc.baseAmount,
        hoursAmount: calc.hoursAmount,
        holidaysAmount: calc.holidaysAmount,
        attendanceBonus: calc.attendanceBonus,
        performanceBonus: calc.performanceBonus,
        otherAdditions: calc.otherAdditions,
        vacationPlus: calc.vacationPlus,
        sacAmount: calc.sacAmount,
        sacBestRemunerationOverride: override,
        absencesDeduction: calc.absencesDeduction,
        advancesDeduction: calc.advancesDeduction,
        otherDeductions: calc.otherDeductions,
        manualAdjustmentAmount: calc.manualAdjustmentAmount,
        manualAdjustmentNotes: kept?.manualAdjustmentNotes ?? null,
        netTotal: calc.netTotal,
      });

      const itemHaberes = sumMoneyStrings([
        calc.baseAmount,
        calc.hoursAmount,
        calc.holidaysAmount,
        calc.attendanceBonus,
        calc.performanceBonus,
        calc.otherAdditions,
        calc.vacationPlus,
        calc.sacAmount,
      ]);
      const itemDescuentos = sumMoneyStrings([
        calc.absencesDeduction,
        calc.advancesDeduction,
        calc.otherDeductions,
      ]);

      const allocated = allocatePayrollBranchShares({
        buckets: branchBuckets,
        fallbackBranch: {
          branchId: emp.branch.id,
          branchName: emp.branch.name,
        },
        haberes: itemHaberes,
        descuentos: itemDescuentos,
        manualAdjustment: calc.manualAdjustmentAmount,
        netTotal: calc.netTotal,
      });

      for (const s of allocated) {
        sharesToCreate.push({
          payrollItemId: itemId,
          branchId: s.branchId,
          branchName: s.branchName,
          hoursWorked: s.hoursWorked,
          shareRatio: s.shareRatio,
          haberesAmount: s.haberesAmount,
          descuentosAmount: s.descuentosAmount,
          manualAdjustment: s.manualAdjustment,
          netAmount: s.netAmount,
        });
      }
    }

    if (rowsToCreate.length > 0) {
      await tx.payrollItem.createMany({ data: rowsToCreate });
    }
    if (sharesToCreate.length > 0) {
      await tx.payrollItemBranchShare.createMany({ data: sharesToCreate });
    }

    return { payroll, itemCount: rowsToCreate.length, rows: rowsToCreate };
}

export async function updateDraftItemAdjustment(
  payrollId: string,
  itemId: string,
  patch: {
    manualAdjustmentAmount: string;
    manualAdjustmentNotes: string | null;
    sacBestRemunerationOverride: string | null;
  },
) {
  const payroll = await prisma.payroll.findUnique({ where: { id: payrollId } });
  if (!payroll) throw new Error("La liquidación no existe.");
  if (payroll.status === "closed") {
    throw new Error("La liquidación está cerrada: solo se pueden registrar pagos.");
  }
  const item = await prisma.payrollItem.findUnique({ where: { id: itemId } });
  if (!item || item.payrollId !== payrollId) {
    throw new Error("El ítem no existe en esta liquidación.");
  }

  await prisma.payrollItem.update({ where: { id: itemId }, data: patch });
  return generatePayroll(payroll.periodMonth, payroll.periodYear);
}

const COMPARED_FIELDS = [
  "baseRateSnapshot",
  "workedDays",
  "hoursWorked",
  "holidayHours",
  "holidayDays",
  "unjustifiedAbsences",
  "lateArrivals",
  "vacationDays",
  "baseAmount",
  "hoursAmount",
  "holidaysAmount",
  "attendanceBonus",
  "performanceBonus",
  "otherAdditions",
  "vacationPlus",
  "sacAmount",
  "absencesDeduction",
  "advancesDeduction",
  "otherDeductions",
  "manualAdjustmentAmount",
  "netTotal",
] as const;

type ComparableItem = { employeeId: string } & {
  [K in (typeof COMPARED_FIELDS)[number]]?: { toString(): string } | null;
};

/** Cantidad de empleados cuyo recibo difiere entre el borrador y el recálculo. */
export function countChangedItems(before: ComparableItem[], after: ComparableItem[]): number {
  const key = (item: ComparableItem) =>
    COMPARED_FIELDS.map((f) => Number(item[f]?.toString() ?? "0").toFixed(2)).join("|");
  const prev = new Map(before.map((i) => [i.employeeId, key(i)]));
  let changed = 0;
  for (const item of after) {
    if (prev.get(item.employeeId) !== key(item)) changed += 1;
    prev.delete(item.employeeId);
  }
  return changed + prev.size;
}

export type ClosePayrollResult =
  | { closed: true }
  | { closed: false; changedCount: number; previousNet: string; currentNet: string };

/**
 * Recalcula y cierra en una misma transacción. Si los datos cambiaron desde el
 * último cálculo, guarda el borrador actualizado y NO cierra, para que el
 * administrador revise los importes antes de congelarlos.
 */
export async function closePayroll(payrollId: string): Promise<ClosePayrollResult> {
  const settings = await getSettings();
  const result = await prisma.$transaction(async (tx): Promise<ClosePayrollResult> => {
    const payroll = await lockPayroll(tx, payrollId);
    if (!payroll) throw new Error("La liquidación no existe.");
    if (payroll.status === "closed") throw new Error("La liquidación ya estaba cerrada.");
    const before = await tx.payrollItem.findMany({ where: { payrollId } });
    if (before.length === 0) {
      throw new Error("No hay ítems para cerrar: generá primero la pre-liquidación.");
    }
    const { rows } = await recalculateDraft(
      tx,
      settings,
      payroll.periodMonth,
      payroll.periodYear,
    );
    const changedCount = countChangedItems(before, rows as ComparableItem[]);
    if (changedCount > 0) {
      return {
        closed: false,
        changedCount,
        previousNet: sumMoneyStrings(before.map((i) => i.netTotal.toString())),
        currentNet: sumMoneyStrings(rows.map((i) => i.netTotal.toString())),
      };
    }
    await tx.payroll.update({
      where: { id: payrollId },
      data: { status: "closed", closedAt: new Date() },
    });
    return { closed: true };
  }, TX_OPTIONS);
  invalidateCache("payroll");
  return result;
}

function paymentStatusFor(net: string, paidCash: string, paidTransfer: string) {
  const paid = Number(sumMoneyStrings([paidCash, paidTransfer]));
  const netNum = Number(net);
  if (paid <= 0) return "pending" as const;
  if (paid >= netNum) return "paid" as const;
  return "partial" as const;
}

async function assertClosedItem(
  payrollId: string,
  itemId: string,
  db: Prisma.TransactionClient = prisma,
) {
  const payroll = await db.payroll.findUnique({ where: { id: payrollId } });
  if (!payroll) throw new Error("La liquidación no existe.");
  if (payroll.status !== "closed") {
    throw new Error("Primero cerrá la liquidación para registrar pagos.");
  }
  const item = await db.payrollItem.findUnique({
    where: { id: itemId },
    include: {
      employee: { select: { preferredPaymentMethod: true, fullName: true } },
    },
  });
  if (!item || item.payrollId !== payrollId) {
    throw new Error("El ítem no existe en esta liquidación.");
  }
  return item;
}

/** Bloquea el ítem: dos pagos simultáneos se procesan de a uno, con saldo al día. */
async function lockClosedItem(
  tx: Prisma.TransactionClient,
  payrollId: string,
  itemId: string,
) {
  await tx.$queryRaw`SELECT id FROM payroll_items WHERE id = ${itemId}::uuid FOR UPDATE`;
  return assertClosedItem(payrollId, itemId, tx);
}

export async function registerPayment(
  payrollId: string,
  itemId: string,
  delta: { cash: string; transfer: string },
  notes: string | null = null,
) {
  const cashDelta = Number(delta.cash);
  const transferDelta = Number(delta.transfer);
  if (
    !Number.isFinite(cashDelta) ||
    cashDelta < 0 ||
    !Number.isFinite(transferDelta) ||
    transferDelta < 0
  ) {
    throw new Error("Los montos a pagar no pueden ser negativos.");
  }
  if (cashDelta === 0 && transferDelta === 0) {
    throw new Error("Indicá un monto mayor a 0 en efectivo o transferencia.");
  }
  const result = await prisma.$transaction(async (tx) => {
    const item = await lockClosedItem(tx, payrollId, itemId);
    const newCash = sumMoneyStrings([item.paidCash.toString(), delta.cash]);
    const newTransfer = sumMoneyStrings([
      item.paidTransfer.toString(),
      delta.transfer,
    ]);
    const paidTotal = Number(sumMoneyStrings([newCash, newTransfer]));
    const net = Number(item.netTotal.toString());
    if (net > 0 && paidTotal > net) {
      const remaining = sumMoneyStrings([
        item.netTotal.toString(),
        `-${sumMoneyStrings([item.paidCash.toString(), item.paidTransfer.toString()])}`,
      ]);
      throw new Error(`El pago supera el neto a cobrar. Restan ${remaining} ARS.`);
    }
    const updated = await tx.payrollItem.update({
      where: { id: itemId },
      data: {
        paidCash: newCash,
        paidTransfer: newTransfer,
        paymentStatus: paymentStatusFor(
          item.netTotal.toString(),
          newCash,
          newTransfer,
        ),
      },
    });
    await tx.payrollPayment.create({
      data: {
        payrollItemId: itemId,
        cashAmount: cashDelta > 0 ? delta.cash : DEC0,
        transferAmount: transferDelta > 0 ? delta.transfer : DEC0,
        notes: notes?.trim() || null,
      },
    });
    return updated;
  }, TX_OPTIONS);
  invalidateCache("payroll");
  return result;
}

export async function reversePayment(
  payrollId: string,
  itemId: string,
  delta: { cash: string; transfer: string },
  notes: string,
) {
  const cleanNotes = notes.trim();
  if (!cleanNotes) {
    throw new Error("Indicá el motivo de la anulación o corrección.");
  }
  const cashDelta = Number(delta.cash);
  const transferDelta = Number(delta.transfer);
  if (
    !Number.isFinite(cashDelta) ||
    cashDelta < 0 ||
    !Number.isFinite(transferDelta) ||
    transferDelta < 0
  ) {
    throw new Error("Los montos a anular deben ser positivos (ej. 50.000,00).");
  }
  if (cashDelta === 0 && transferDelta === 0) {
    throw new Error(
      "Indicá un monto mayor a 0 para anular en efectivo o transferencia.",
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const item = await lockClosedItem(tx, payrollId, itemId);
    const newCash = sumMoneyStrings([item.paidCash.toString(), `-${delta.cash}`]);
    const newTransfer = sumMoneyStrings([
      item.paidTransfer.toString(),
      `-${delta.transfer}`,
    ]);
    if (Number(newCash) < 0) {
      throw new Error(
        `No podés anular más efectivo del pagado (${item.paidCash.toString()} ARS).`,
      );
    }
    if (Number(newTransfer) < 0) {
      throw new Error(
        `No podés anular más transferencia de la pagada (${item.paidTransfer.toString()} ARS).`,
      );
    }

    const updated = await tx.payrollItem.update({
      where: { id: itemId },
      data: {
        paidCash: newCash,
        paidTransfer: newTransfer,
        paymentStatus: paymentStatusFor(
          item.netTotal.toString(),
          newCash,
          newTransfer,
        ),
      },
    });
    await tx.payrollPayment.create({
      data: {
        payrollItemId: itemId,
        cashAmount: cashDelta > 0 ? `-${delta.cash}` : DEC0,
        transferAmount: transferDelta > 0 ? `-${delta.transfer}` : DEC0,
        notes: cleanNotes,
      },
    });
    return updated;
  }, TX_OPTIONS);
  invalidateCache("payroll");
  return result;
}

export async function resetItemPayments(
  payrollId: string,
  itemId: string,
  notes: string,
) {
  const item = await assertClosedItem(payrollId, itemId);
  const paidCash = item.paidCash.toString();
  const paidTransfer = item.paidTransfer.toString();
  if (Number(paidCash) === 0 && Number(paidTransfer) === 0) {
    throw new Error("Este ítem no tiene pagos registrados para anular.");
  }
  return reversePayment(
    payrollId,
    itemId,
    { cash: paidCash, transfer: paidTransfer },
    notes,
  );
}

export async function markFullyPaid(payrollId: string, itemId: string) {
  const item = await assertClosedItem(payrollId, itemId);
  const alreadyPaid = sumMoneyStrings([
    item.paidCash.toString(),
    item.paidTransfer.toString(),
  ]);
  const remaining = sumMoneyStrings([item.netTotal.toString(), `-${alreadyPaid}`]);
  if (Number(remaining) <= 0) {
    throw new Error("Este sueldo ya está pagado por completo.");
  }
  const method = item.employee.preferredPaymentMethod;
  if (method === "mixed") {
    throw new Error(
      "El empleado cobra en forma mixta: indicá cuánto va en efectivo y cuánto por transferencia en el formulario de pagos.",
    );
  }
  return registerPayment(
    payrollId,
    itemId,
    {
      cash: method === "cash" ? remaining : DEC0,
      transfer: method === "transfer" ? remaining : DEC0,
    },
    "Pago completo",
  );
}
