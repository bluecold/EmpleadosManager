import { describe, expect, it } from "vitest";
import { estimateSac, nextSacPeriod } from "./liabilities.service";

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("nextSacPeriod", () => {
  it("elige el próximo mes de SAC sin cerrar", () => {
    const today = d("2026-12-28");
    expect(nextSacPeriod(today, [7, 12], [])).toEqual({ month: 12, year: 2026 });
    expect(nextSacPeriod(today, [7, 12], [{ month: 12, year: 2026, status: "closed" }])).toEqual({
      month: 7,
      year: 2027,
    });
  });

  it("mantiene el mes anterior solo si quedó en borrador", () => {
    const today = d("2027-01-03");
    expect(nextSacPeriod(today, [7, 12], [{ month: 12, year: 2026, status: "draft" }])).toEqual({
      month: 12,
      year: 2026,
    });
    expect(nextSacPeriod(today, [7, 12], [])).toEqual({ month: 7, year: 2027 });
  });
});

describe("estimateSac", () => {
  const december = { month: 12, year: 2026 };
  const old = { hireDate: d("2020-01-01"), terminationDate: null };
  const gross = (month: number, amount: string, override: string | null = null) => ({
    month,
    year: 2026,
    gross: amount,
    override,
  });

  it("usa la mejor remuneración del semestre", () => {
    const history = [gross(5, "9000"), gross(8, "1000"), gross(9, "1200"), gross(10, "1100")];
    expect(estimateSac(december, old, history)).toEqual({ amount: "600.00", basis: "semester" });
  });

  it("prorratea a quien ingresó a mitad del semestre", () => {
    const recent = { hireDate: d("2026-10-03"), terminationDate: null };
    expect(estimateSac(december, recent, [gross(11, "1200")])?.amount).toBe("300.00");
  });

  it("respeta el valor manual, recurre al último mes anterior y avisa si no hay datos", () => {
    expect(estimateSac(december, old, [gross(9, "1200"), gross(12, "100", "2000")])?.amount).toBe(
      "1000.00",
    );
    expect(estimateSac(december, old, [gross(4, "5000"), gross(6, "800")])).toEqual({
      amount: "400.00",
      basis: "previous",
    });
    expect(estimateSac(december, old, [])).toBeNull();
  });
});
