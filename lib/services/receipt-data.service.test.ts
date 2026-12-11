import { describe, expect, it } from "vitest";
import { buildReceiptData, type ReceiptItemInput } from "./receipt-data.service";

function makeItem(manualAdjustmentAmount: string): ReceiptItemInput {
  return {
    payTypeSnapshot: "monthly",
    baseRateSnapshot: "1000000.00",
    baseAmount: "1000000.00",
    hoursAmount: "0.00",
    holidaysAmount: "0.00",
    attendanceBonus: "83300.00",
    performanceBonus: "0.00",
    otherAdditions: "0.00",
    vacationPlus: "0.00",
    sacAmount: "0.00",
    manualAdjustmentAmount,
    absencesDeduction: "0.00",
    advancesDeduction: "50000.00",
    otherDeductions: "0.00",
    netTotal: "1023300.00",
    paidCash: "0.00",
    paidTransfer: "0.00",
    paymentStatus: "pending",
    employee: {
      fullName: "María González",
      dni: "30111222",
      role: "vendedor",
      paymentAlias: "maria.mp",
      preferredPaymentMethod: "transfer",
    },
  };
}

describe("buildReceiptData", () => {
  const period = { periodMonth: 12, periodYear: 2026 };
  const settings = { businessName: "Mi Comercio", receiptFooter: "Sin validez fiscal" };

  it("ubica un ajuste manual negativo en Descuentos sin doble signo negativo", () => {
    const data = buildReceiptData(makeItem("-10000.00"), period, settings, "Centro");

    expect(data.haberes.some((l) => l.label === "Ajuste")).toBe(false);
    const adj = data.descuentos.find((l) => l.label === "Ajuste");
    expect(adj).toBeDefined();
    expect(adj!.amount.startsWith("− ")).toBe(true);
    expect(adj!.amount).not.toContain("--");
    expect(adj!.amount).not.toContain("− -");
  });

  it("ubica un ajuste manual positivo en Haberes", () => {
    const data = buildReceiptData(makeItem("15000.00"), period, settings, "Centro");

    const adj = data.haberes.find((l) => l.label === "Ajuste");
    expect(adj).toBeDefined();
    expect(adj!.amount).not.toContain("−");
    expect(data.descuentos.some((l) => l.label === "Ajuste")).toBe(false);
  });

  it("omite el ajuste cuando es 0", () => {
    const data = buildReceiptData(makeItem("0.00"), period, settings, "Centro");
    expect(data.haberes.some((l) => l.label === "Ajuste")).toBe(false);
    expect(data.descuentos.some((l) => l.label === "Ajuste")).toBe(false);
  });
});
