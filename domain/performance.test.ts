import { describe, expect, it } from "vitest";

import {
  calculateSellerPerformance,
  computePunctualityScore,
  evaluateSalesTier,
  suggestBranchTarget,
  type PerformanceConfigInput,
} from "./performance";

const DEFAULT_CFG: PerformanceConfigInput = {
  bonusMaxPercent: "12.00",
  weightBranchSales: 35,
  weightIndividualSales: 40,
  weightOperational: 25,
  tierPartialMin: 90,
  tierPartialMultiplier: 50,
  tierFullMin: 100,
  tierBonusMin: 110,
  tierBonusMultiplier: 120,
};

describe("domain/performance — tramos y puntualidad", () => {
  it("evalúa correctamente la escalera de cumplimiento de ventas", () => {
    expect(evaluateSalesTier(89.9, DEFAULT_CFG)).toBe(0);
    expect(evaluateSalesTier(90, DEFAULT_CFG)).toBe(50);
    expect(evaluateSalesTier(99.5, DEFAULT_CFG)).toBe(50);
    expect(evaluateSalesTier(100, DEFAULT_CFG)).toBe(100);
    expect(evaluateSalesTier(109.9, DEFAULT_CFG)).toBe(100);
    expect(evaluateSalesTier(110, DEFAULT_CFG)).toBe(120);
  });

  it("calcula el puntaje de puntualidad según faltas y llegadas tarde", () => {
    expect(computePunctualityScore({ unjustifiedAbsences: 0, lateArrivals: 0 })).toBe(100);
    expect(computePunctualityScore({ unjustifiedAbsences: 0, lateArrivals: 1 })).toBe(80);
    expect(computePunctualityScore({ unjustifiedAbsences: 1, lateArrivals: 0 })).toBe(40);
    expect(computePunctualityScore({ unjustifiedAbsences: 2, lateArrivals: 0 })).toBe(0);
  });

  it("sugiere objetivo en base al promedio histórico con ajuste porcentual", () => {
    expect(suggestBranchTarget([28_000_000, 30_000_000, 32_000_000], 5)).toBe(
      "31500000.00",
    );
    expect(suggestBranchTarget([], 10)).toBe("0.00");
  });
});

describe("domain/performance — cálculo mixto y equidad 7 hs vs 4 hs", () => {
  it("normaliza objetivo individual por hora y aplica acelerador al superar 110%", () => {
    // Shopping 1: objetivo 30M, real 31.2M (104% -> tramo 100%), total 600 hs -> 50k/hora
    // María (7 hs, 160 hs): obj individual = 8M, vende 9M (112.5% -> tramo 120%)
    const res = calculateSellerPerformance(DEFAULT_CFG, {
      baseSalaryAmount: "1216000.00",
      branchWork: [
        {
          branchId: "shop1",
          branchName: "Shopping 1",
          hours: 160,
          branchTarget: 30_000_000,
          branchActual: 31_200_000,
          branchTotalSellerHours: 600,
        },
      ],
      individualSales: 9_000_000,
      individualTargetOverride: null,
      unjustifiedAbsences: 0,
      lateArrivals: 1, // 80
      criterion1Score: 100,
      criterion2Score: 100,
      criterion3Score: 88, // promedio operativo = (80+100+100+88)/4 = 92
    });

    expect(res.branchCompliancePercent).toBe(104);
    expect(res.branchMultiplier).toBe(100);
    expect(res.individualTarget).toBe(8_000_000);
    expect(res.individualCompliancePercent).toBe(112.5);
    expect(res.individualMultiplier).toBe(120);
    expect(res.operationalScore).toBe(92);
    // 35%*100 + 40%*120 + 25%*92 = 35 + 48 + 23 = 106%
    expect(res.compositeScorePercent).toBe(106);
    // 12% * 106% = 12.72%
    expect(res.finalBonusPercent).toBe("12.72");
    // 1.216.000 * 12.72% = 154.675,20
    expect(res.bonusAmount).toBe("154675.20");
  });

  it("pondera correctamente a un vendedor que rotó entre dos sucursales en el mes", () => {
    // 80 hs en Shopping 1 (cumpl. 100%, 50k/h -> obj 4M) + 20 hs en Local Calle (cumpl. 120%, 40k/h -> obj 0.8M)
    // Cumpl. ponderado de sucursal = (80*100 + 20*120)/100 = 104% -> tramo 100%
    // Obj individual proporcional = 4.8M
    const res = calculateSellerPerformance(DEFAULT_CFG, {
      baseSalaryAmount: "700000.00",
      branchWork: [
        {
          branchId: "shop1",
          branchName: "Shopping 1",
          hours: 80,
          branchTarget: 30_000_000,
          branchActual: 30_000_000,
          branchTotalSellerHours: 600,
        },
        {
          branchId: "calle",
          branchName: "Sucursal Calle",
          hours: 20,
          branchTarget: 16_000_000,
          branchActual: 19_200_000,
          branchTotalSellerHours: 400,
        },
      ],
      individualSales: 4_800_000,
      individualTargetOverride: null,
      unjustifiedAbsences: 0,
      lateArrivals: 0,
      criterion1Score: 100,
      criterion2Score: 100,
      criterion3Score: 100,
    });

    expect(res.branchCompliancePercent).toBe(104);
    expect(res.individualTarget).toBe(4_800_000);
    expect(res.individualCompliancePercent).toBe(100);
    expect(res.compositeScorePercent).toBe(100);
    expect(res.finalBonusPercent).toBe("12.00");
    expect(res.bonusAmount).toBe("84000.00");
  });
});
