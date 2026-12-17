import { describe, expect, it } from "vitest";
import { isDateInPeriods, missingSemesterMonths, rangeChangeTouchesPeriod } from "./periods";

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const r = (a: string, b: string) => ({ startDate: d(a), endDate: d(b) });
const NOV = { month: 11, year: 2026 };

describe("períodos cerrados", () => {
  it("detecta fechas dentro del mes cerrado, incluidos los bordes", () => {
    expect(isDateInPeriods(d("2026-11-01"), [NOV])).toBe(true);
    expect(isDateInPeriods(d("2026-11-30"), [NOV])).toBe(true);
    expect(isDateInPeriods(d("2026-12-01"), [NOV])).toBe(false);
    expect(isDateInPeriods(d("2025-11-15"), [NOV])).toBe(false);
  });

  it("vacaciones: bloquea altas y bajas que tocan el mes cerrado", () => {
    const v = r("2026-11-25", "2026-12-05");
    expect(rangeChangeTouchesPeriod(null, v, NOV)).toBe(true);
    expect(rangeChangeTouchesPeriod(v, null, NOV)).toBe(true);
    expect(rangeChangeTouchesPeriod(null, r("2026-12-01", "2026-12-05"), NOV)).toBe(false);
  });

  it("vacaciones: permite cambiar solo el tramo del mes abierto", () => {
    const v = r("2026-11-25", "2026-12-05");
    expect(rangeChangeTouchesPeriod(v, r("2026-11-25", "2026-12-10"), NOV)).toBe(false);
    expect(rangeChangeTouchesPeriod(v, r("2026-11-26", "2026-12-05"), NOV)).toBe(true);
  });
});

describe("meses faltantes para el SAC", () => {
  const second = { start: d("2026-07-01"), end: d("2026-12-31") };
  const first = { start: d("2026-01-01"), end: d("2026-06-30") };

  it("en diciembre exige jul–nov cerrados y no cuenta diciembre", () => {
    const months = missingSemesterMonths(second, { month: 12, year: 2026 }, [NOV]).map((p) => p.month);
    expect(months).toEqual([7, 8, 9, 10]);
  });

  it("en julio exige todo el primer semestre", () => {
    const months = missingSemesterMonths(first, { month: 7, year: 2026 }, []).map((p) => p.month);
    expect(months).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
