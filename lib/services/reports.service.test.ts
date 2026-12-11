import { describe, expect, it } from "vitest";
import { buildMonthlyComparison } from "./reports.service";

const zeroItem = {
  baseAmount: "0.00",
  hoursAmount: "0.00",
  holidaysAmount: "0.00",
  attendanceBonus: "0.00",
  performanceBonus: "0.00",
  otherAdditions: "0.00",
  vacationPlus: "0.00",
  sacAmount: "0.00",
  absencesDeduction: "0.00",
  advancesDeduction: "0.00",
  otherDeductions: "0.00",
  manualAdjustmentAmount: "0.00",
  paidCash: "0.00",
  paidTransfer: "0.00",
  unjustifiedAbsences: 0,
  lateArrivals: 0,
  vacationDays: 0,
};

describe("buildMonthlyComparison", () => {
  it("ordena cronológicamente, calcula variación % y agrupa por sucursal", () => {
    const result = buildMonthlyComparison([
      // Entra en orden descendente (como viene de Prisma)
      {
        id: "p-dic",
        periodMonth: 12,
        periodYear: 2026,
        status: "closed",
        items: [
          {
            ...zeroItem,
            branchName: "Centro",
            baseAmount: "1100000.00",
            netTotal: "1100000.00",
            unjustifiedAbsences: 1,
            lateArrivals: 2,
          },
          {
            ...zeroItem,
            branchName: "Norte",
            baseAmount: "1100000.00",
            netTotal: "1100000.00",
            vacationDays: 7,
          },
        ],
      },
      {
        id: "p-nov",
        periodMonth: 11,
        periodYear: 2026,
        status: "closed",
        items: [
          { ...zeroItem, branchName: "Centro", baseAmount: "1000000.00", netTotal: "1000000.00" },
          { ...zeroItem, branchName: "Norte", baseAmount: "1000000.00", netTotal: "1000000.00" },
        ],
      },
    ]);

    expect(result.branchNames).toEqual(["Centro", "Norte"]);
    expect(result.months.map((m) => m.periodMonth)).toEqual([11, 12]);
    expect(result.months[0].deltaNetPercent).toBeNull();
    expect(result.months[1].deltaNetPercent).toBe(10);
    expect(result.months[1].byBranch).toEqual({
      Centro: "1100000.00",
      Norte: "1100000.00",
    });
    expect(result.months[1].unjustifiedAbsences).toBe(1);
    expect(result.months[1].lateArrivals).toBe(2);
    expect(result.months[1].vacationDays).toBe(7);
  });
});
