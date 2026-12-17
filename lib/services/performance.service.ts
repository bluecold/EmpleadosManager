import {
  calculateSellerPerformance,
  suggestBranchTarget,
  type PerformanceConfigInput,
  type SellerBranchWorkInput,
} from "@/domain/performance";
import { resolvePayableAttendanceHours } from "@/domain/schedules";
import { periodRange } from "@/lib/services/payroll.service";
import { roundMoney, sumMoneyStrings } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { cachedQuery, invalidateCache } from "@/lib/server-cache";
import { assertDatesOpen } from "@/lib/services/period-lock.service";

export async function getPerformanceConfig() {
  return cachedQuery(
    "performance:config",
    ["performance"],
    async () => {
      const existing = await prisma.performanceConfig.findUnique({
        where: { id: 1 },
      });
      if (existing) return existing;
      return prisma.performanceConfig.create({ data: { id: 1 } });
    },
    300_000,
  );
}

export interface UpdatePerformanceConfigInput {
  bonusMaxPercent: string;
  weightBranchSales: number;
  weightIndividualSales: number;
  weightOperational: number;
  tierPartialMin: number;
  tierPartialMultiplier: number;
  tierFullMin: number;
  tierBonusMin: number;
  tierBonusMultiplier: number;
  criterion1Label: string;
  criterion2Label: string;
  criterion3Label: string;
}

export async function updatePerformanceConfig(input: UpdatePerformanceConfigInput) {
  const maxPct = Number(input.bonusMaxPercent);
  if (!Number.isFinite(maxPct) || maxPct <= 0 || maxPct > 100) {
    throw new Error("El porcentaje tope del bono debe ser mayor a 0 y hasta 100%.");
  }
  const weightSum =
    input.weightBranchSales + input.weightIndividualSales + input.weightOperational;
  if (weightSum !== 100) {
    throw new Error(
      `Los pesos de los 3 pilares deben sumar exactamente 100% (actualmente suman ${weightSum}%).`,
    );
  }
  if (
    input.tierPartialMin <= 0 ||
    input.tierPartialMin >= input.tierFullMin ||
    input.tierFullMin >= input.tierBonusMin
  ) {
    throw new Error(
      "Los umbrales de la escalera deben ser crecientes (ej. 90% < 100% < 110%).",
    );
  }
  if (
    !input.criterion1Label.trim() ||
    !input.criterion2Label.trim() ||
    !input.criterion3Label.trim()
  ) {
    throw new Error("Completá el nombre de los 3 criterios operativos.");
  }

  const saved = await prisma.performanceConfig.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      ...input,
      criterion1Label: input.criterion1Label.trim(),
      criterion2Label: input.criterion2Label.trim(),
      criterion3Label: input.criterion3Label.trim(),
    },
    update: {
      ...input,
      criterion1Label: input.criterion1Label.trim(),
      criterion2Label: input.criterion2Label.trim(),
      criterion3Label: input.criterion3Label.trim(),
    },
  });
  invalidateCache("performance");
  return saved;
}

export async function upsertBranchMonthlySales(params: {
  branchId: string;
  periodMonth: number;
  periodYear: number;
  targetAmount: string;
  actualAmount: string;
  notes: string | null;
}) {
  if (Number(params.targetAmount) < 0 || Number(params.actualAmount) < 0) {
    throw new Error("Los montos de objetivo y venta real no pueden ser negativos.");
  }
  const saved = await prisma.branchMonthlySales.upsert({
    where: {
      branchId_periodMonth_periodYear: {
        branchId: params.branchId,
        periodMonth: params.periodMonth,
        periodYear: params.periodYear,
      },
    },
    create: {
      branchId: params.branchId,
      periodMonth: params.periodMonth,
      periodYear: params.periodYear,
      targetAmount: params.targetAmount,
      actualAmount: params.actualAmount,
      notes: params.notes,
    },
    update: {
      targetAmount: params.targetAmount,
      actualAmount: params.actualAmount,
      notes: params.notes,
    },
  });
  invalidateCache("performance");
  return saved;
}

export async function upsertSellerPerformanceReview(params: {
  employeeId: string;
  periodMonth: number;
  periodYear: number;
  individualSales: string;
  individualTargetOverride: string | null;
  criterion1Score: number;
  criterion2Score: number;
  criterion3Score: number;
  notes: string | null;
}) {
  if (Number(params.individualSales) < 0) {
    throw new Error("La venta individual no puede ser negativa.");
  }
  const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n)));

  const saved = await prisma.sellerPerformanceReview.upsert({
    where: {
      employeeId_periodMonth_periodYear: {
        employeeId: params.employeeId,
        periodMonth: params.periodMonth,
        periodYear: params.periodYear,
      },
    },
    create: {
      employeeId: params.employeeId,
      periodMonth: params.periodMonth,
      periodYear: params.periodYear,
      individualSales: params.individualSales,
      individualTargetOverride: params.individualTargetOverride,
      criterion1Score: clamp(params.criterion1Score),
      criterion2Score: clamp(params.criterion2Score),
      criterion3Score: clamp(params.criterion3Score),
      notes: params.notes,
    },
    update: {
      individualSales: params.individualSales,
      individualTargetOverride: params.individualTargetOverride,
      criterion1Score: clamp(params.criterion1Score),
      criterion2Score: clamp(params.criterion2Score),
      criterion3Score: clamp(params.criterion3Score),
      notes: params.notes,
    },
  });
  invalidateCache("performance");
  return saved;
}

function priorPeriods(month: number, year: number, count: number) {
  const out: { periodMonth: number; periodYear: number }[] = [];
  for (let i = 1; i <= count; i++) {
    const d = new Date(Date.UTC(year, month - 1 - i, 1));
    out.push({
      periodMonth: d.getUTCMonth() + 1,
      periodYear: d.getUTCFullYear(),
    });
  }
  return out;
}

export async function getMonthlyPerformanceContext(month: number, year: number) {
  const { start, end } = periodRange(month, year);
  const past = priorPeriods(month, year, 3);

  return cachedQuery(
    `performance:month:${year}-${month}`,
    ["performance", "branches", "employees", "attendance", "planning", "advances", "payroll"],
    async () => {
      const [config, branches, currentSales, pastSales, sellers, reviews, payroll] =
        await Promise.all([
          getPerformanceConfig(),
          prisma.branch.findMany({
            where: { active: true },
            orderBy: { name: "asc" },
            select: { id: true, name: true, openingHours: true },
          }),
          prisma.branchMonthlySales.findMany({
            where: { periodMonth: month, periodYear: year },
          }),
          prisma.branchMonthlySales.findMany({
            where: { OR: past },
          }),
          prisma.employee.findMany({
            where: {
              role: "vendedor",
              hireDate: { lte: end },
              OR: [{ terminationDate: null }, { terminationDate: { gte: start } }],
            },
            orderBy: { fullName: "asc" },
            include: { branch: { select: { id: true, name: true } } },
          }),
          prisma.sellerPerformanceReview.findMany({
            where: { periodMonth: month, periodYear: year },
          }),
          prisma.payroll.findUnique({
            where: { periodMonth_periodYear: { periodMonth: month, periodYear: year } },
            select: { id: true, status: true },
          }),
        ]);

      const sellerIds = sellers.map((s) => s.id);
      const [attendances, plannedShifts] =
        sellerIds.length > 0
          ? await Promise.all([
              prisma.scheduleAttendance.findMany({
                where: {
                  employeeId: { in: sellerIds },
                  date: { gte: start, lte: end },
                },
                include: { branch: { select: { id: true, name: true } } },
              }),
              prisma.plannedShift.findMany({
                where: {
                  employeeId: { in: sellerIds },
                  date: { gte: start, lte: end },
                  status: "work",
                },
                include: { branch: { select: { id: true, name: true } } },
              }),
            ])
          : [[], []];

      // Horas por vendedor y por sucursal (usa asistencia real; si el vendedor aún no tiene asistencia cargada en el mes, usa el plan para proyectar)
      const sellerBranchHoursMap = new Map<
        string,
        Map<string, { branchName: string; hours: number }>
      >();
      const branchTotalSellerHours = new Map<string, number>();

      for (const seller of sellers) {
        const empAtt = attendances.filter((a) => a.employeeId === seller.id);
        const branchMap = new Map<string, { branchName: string; hours: number }>();

        const addHours = (bId: string, bName: string, h: number) => {
          if (h <= 0) return;
          const prev = branchMap.get(bId);
          if (prev) prev.hours += h;
          else branchMap.set(bId, { branchName: bName, hours: h });
          branchTotalSellerHours.set(
            bId,
            (branchTotalSellerHours.get(bId) ?? 0) + h,
          );
        };

        if (empAtt.length > 0) {
          for (const a of empAtt) {
            if (a.status === "worked" || a.status === "compensatory_off") {
              const { payableHours } = resolvePayableAttendanceHours(a);
              const hrs =
                Number(payableHours) > 0
                  ? Number(payableHours)
                  : Number(seller.defaultHours?.toString() ?? "7");
              addHours(a.branch.id, a.branch.name, hrs);
            }
          }
        } else {
          const empPlan = plannedShifts.filter((p) => p.employeeId === seller.id);
          for (const p of empPlan) {
            addHours(p.branch.id, p.branch.name, Number(p.plannedHours.toString()));
          }
        }

        sellerBranchHoursMap.set(seller.id, branchMap);
      }

      const salesByBranch = new Map(currentSales.map((s) => [s.branchId, s]));
      const pastByBranch = new Map<string, number[]>();
      for (const ps of pastSales) {
        const arr = pastByBranch.get(ps.branchId) ?? [];
        arr.push(Number(ps.actualAmount.toString()));
        pastByBranch.set(ps.branchId, arr);
      }

      const branchRows = branches.map((b) => {
        const rec = salesByBranch.get(b.id);
        const target = Number(rec?.targetAmount.toString() ?? "0");
        const actual = Number(rec?.actualAmount.toString() ?? "0");
        const totalSellerHours =
          Math.round((branchTotalSellerHours.get(b.id) ?? 0) * 100) / 100;
        const compliancePercent =
          target > 0 ? Math.round((actual / target) * 1000) / 10 : 0;
        const targetPerHour =
          target > 0 && totalSellerHours > 0
            ? Math.round((target / totalSellerHours) * 100) / 100
            : 0;
        const suggestedTarget = suggestBranchTarget(pastByBranch.get(b.id) ?? [], 0);
        const isOffice = /oficina|central|admin/i.test(b.name);

        return {
          branchId: b.id,
          branchName: b.name,
          isOffice,
          targetAmount: rec?.targetAmount.toString() ?? "0.00",
          actualAmount: rec?.actualAmount.toString() ?? "0.00",
          notes: rec?.notes ?? "",
          suggestedTarget,
          totalSellerHours,
          compliancePercent,
          targetPerHour,
        };
      });

      const cfgInput: PerformanceConfigInput = {
        bonusMaxPercent: config.bonusMaxPercent.toString(),
        weightBranchSales: config.weightBranchSales,
        weightIndividualSales: config.weightIndividualSales,
        weightOperational: config.weightOperational,
        tierPartialMin: config.tierPartialMin,
        tierPartialMultiplier: config.tierPartialMultiplier,
        tierFullMin: config.tierFullMin,
        tierBonusMin: config.tierBonusMin,
        tierBonusMultiplier: config.tierBonusMultiplier,
      };

      const reviewByEmp = new Map(reviews.map((r) => [r.employeeId, r]));

      const sellerRows = sellers.map((seller) => {
        const empAtt = attendances.filter((a) => a.employeeId === seller.id);
        const branchMap = sellerBranchHoursMap.get(seller.id) ?? new Map();
        const totalHours =
          Math.round(
            [...branchMap.values()].reduce((sum, x) => sum + x.hours, 0) * 100,
          ) / 100;

        const baseSalaryAmount =
          seller.payType === "hourly"
            ? roundMoney(
                (totalHours * Number(seller.baseRate.toString())).toFixed(2),
              )
            : roundMoney(seller.baseRate.toString());

        const branchWork: SellerBranchWorkInput[] = [...branchMap.entries()].map(
          ([bId, info]) => {
            const bSales = salesByBranch.get(bId);
            return {
              branchId: bId,
              branchName: info.branchName,
              hours: Math.round(info.hours * 100) / 100,
              branchTarget: Number(bSales?.targetAmount.toString() ?? "0"),
              branchActual: Number(bSales?.actualAmount.toString() ?? "0"),
              branchTotalSellerHours: branchTotalSellerHours.get(bId) ?? 0,
            };
          },
        );

        const unjustifiedAbsences = empAtt.filter(
          (a) => a.status === "absent_unjustified",
        ).length;
        const lateArrivals = empAtt.filter(
          (a) => a.status === "worked" && a.lateMinutes > 0,
        ).length;

        const review = reviewByEmp.get(seller.id) ?? null;
        const calc = calculateSellerPerformance(cfgInput, {
          baseSalaryAmount,
          branchWork,
          individualSales: Number(review?.individualSales.toString() ?? "0"),
          individualTargetOverride: review?.individualTargetOverride
            ? Number(review.individualTargetOverride.toString())
            : null,
          unjustifiedAbsences,
          lateArrivals,
          criterion1Score: review?.criterion1Score ?? 100,
          criterion2Score: review?.criterion2Score ?? 100,
          criterion3Score: review?.criterion3Score ?? 100,
        });

        return {
          employeeId: seller.id,
          fullName: seller.fullName,
          primaryBranchName: seller.branch.name,
          preferredPaymentMethod: seller.preferredPaymentMethod,
          payType: seller.payType,
          baseRate: seller.baseRate.toString(),
          totalHours,
          usingPlannedProjection: empAtt.length === 0 && totalHours > 0,
          baseSalaryAmount,
          branchWork,
          unjustifiedAbsences,
          lateArrivals,
          review: review
            ? {
                id: review.id,
                individualSales: review.individualSales.toString(),
                individualTargetOverride:
                  review.individualTargetOverride?.toString() ?? null,
                criterion1Score: review.criterion1Score,
                criterion2Score: review.criterion2Score,
                criterion3Score: review.criterion3Score,
                notes: review.notes ?? "",
                advanceBonusId: review.advanceBonusId,
              }
            : null,
          calc,
        };
      });

      const totalTarget = sumMoneyStrings(branchRows.map((b) => b.targetAmount));
      const totalActual = sumMoneyStrings(branchRows.map((b) => b.actualAmount));
      const totalBonuses = sumMoneyStrings(sellerRows.map((s) => s.calc.bonusAmount));

      return {
        config,
        payroll,
        branchRows,
        sellerRows,
        summary: {
          totalTarget,
          totalActual,
          totalBonuses,
          sellersCount: sellerRows.length,
          syncedCount: sellerRows.filter((s) => Boolean(s.review?.advanceBonusId))
            .length,
        },
      };
    },
    60_000,
  );
}

/**
 * Envía los bonos calculados del período a `AdvanceBonus` (`type = performance_bonus`)
 * de forma idempotente: si el vendedor ya tenía un bono sincronizado, lo actualiza sin duplicar.
 */
export async function syncPerformanceBonusesToPayroll(month: number, year: number) {
  const ctx = await getMonthlyPerformanceContext(month, year);
  if (ctx.payroll?.status === "closed") {
    throw new Error(
      "La liquidación de ese período ya está cerrada: no se pueden modificar los bonos.",
    );
  }

  const { end: periodEnd } = periodRange(month, year);
  await assertDatesOpen([periodEnd]);
  let synced = 0;

  await prisma.$transaction(async (tx) => {
    for (const row of ctx.sellerRows) {
      const amountNum = Number(row.calc.bonusAmount);
      const existingAdvanceId = row.review?.advanceBonusId ?? null;
      const description = `Bono desempeño ${row.calc.finalBonusPercent.replace(".", ",")}% (Suc. ${row.calc.branchCompliancePercent}% · Ind. ${row.calc.individualCompliancePercent}% · Op. ${row.calc.operationalScore}%)`;
      const paymentMethod =
        row.preferredPaymentMethod === "cash" ? "cash" : "transfer";

      if (amountNum <= 0) {
        if (existingAdvanceId) {
          await tx.advanceBonus.deleteMany({ where: { id: existingAdvanceId } });
        }
        if (row.review) {
          await tx.sellerPerformanceReview.update({
            where: { id: row.review.id },
            data: {
              calculatedBonus: "0.00",
              finalBonusPercent: "0.00",
              advanceBonusId: null,
            },
          });
        }
        continue;
      }

      let advanceId = existingAdvanceId;
      if (advanceId) {
        const updated = await tx.advanceBonus.updateMany({
          where: { id: advanceId },
          data: {
            amount: row.calc.bonusAmount,
            date: periodEnd,
            description,
          },
        });
        if (updated.count === 0) advanceId = null;
      }

      if (!advanceId) {
        const created = await tx.advanceBonus.create({
          data: {
            employeeId: row.employeeId,
            periodMonth: month,
            periodYear: year,
            type: "performance_bonus",
            amount: row.calc.bonusAmount,
            date: periodEnd,
            paymentMethod,
            description,
          },
        });
        advanceId = created.id;
      }

      await tx.sellerPerformanceReview.upsert({
        where: {
          employeeId_periodMonth_periodYear: {
            employeeId: row.employeeId,
            periodMonth: month,
            periodYear: year,
          },
        },
        create: {
          employeeId: row.employeeId,
          periodMonth: month,
          periodYear: year,
          individualSales: row.review?.individualSales ?? "0.00",
          individualTargetOverride: row.review?.individualTargetOverride ?? null,
          criterion1Score: row.review?.criterion1Score ?? 100,
          criterion2Score: row.review?.criterion2Score ?? 100,
          criterion3Score: row.review?.criterion3Score ?? 100,
          notes: row.review?.notes || null,
          calculatedBonus: row.calc.bonusAmount,
          finalBonusPercent: row.calc.finalBonusPercent,
          advanceBonusId: advanceId,
        },
        update: {
          calculatedBonus: row.calc.bonusAmount,
          finalBonusPercent: row.calc.finalBonusPercent,
          advanceBonusId: advanceId,
        },
      });

      synced += 1;
    }
  });

  invalidateCache("performance", "advances", "payroll");
  return { synced };
}
