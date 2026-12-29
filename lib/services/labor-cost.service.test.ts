import { describe, expect, it } from "vitest";
import { buildLaborCost, type LaborCostItem } from "./labor-cost.service";

const item = (over: Partial<LaborCostItem>): LaborCostItem => ({
  branchId: "a",
  branchName: "Local A",
  baseAmount: "0",
  hoursAmount: "0",
  holidaysAmount: "0",
  attendanceBonus: "0",
  performanceBonus: "0",
  otherAdditions: "0",
  vacationPlus: "0",
  manualAdjustmentAmount: "0",
  absencesDeduction: "0",
  sacAmount: "0",
  branchShares: [],
  ...over,
});
const saleA = { branchId: "a", branchName: "Local A", amount: "1000" };

describe("buildLaborCost", () => {
  it("resta faltas, suma el ajuste manual y deja el SAC aparte", () => {
    const { rows } = buildLaborCost(
      [item({ baseAmount: "200", absencesDeduction: "20", manualAdjustmentAmount: "-10", sacAmount: "100" })],
      [saleA],
    );
    expect(rows).toEqual([
      { key: "a", branchName: "Local A", cost: "170.00", sac: "100.00", sales: "1000.00", percent: 17 },
    ]);
  });

  it("reparte por horas sin perder centavos y une por sucursal aunque cambie el nombre", () => {
    const { rows, company } = buildLaborCost(
      [
        item({
          hoursAmount: "100",
          branchShares: [
            { branchId: "a", branchName: "Nombre viejo", hoursWorked: "10" },
            { branchId: "b", branchName: "Local B", hoursWorked: "20" },
          ],
        }),
      ],
      [saleA],
    );
    expect(rows.map((r) => [r.branchName, r.cost, r.percent])).toEqual([
      ["Local A", "33.33", 3.3],
      ["Local B", "66.67", null],
    ]);
    expect(company.cost).toBe("100.00");
  });

  it("separa las sucursales con ventas del total de la empresa", () => {
    const { selling, company } = buildLaborCost(
      [item({ hoursAmount: "100" }), item({ hoursAmount: "300", branchId: "o", branchName: "Oficina" })],
      [saleA, { branchId: "o", branchName: "Oficina", amount: "0" }],
    );
    expect(selling.percent).toBe(10);
    expect(company.percent).toBe(40);
  });
});
