import { describe, expect, it } from "vitest";
import {
  seniorityYears,
  suggestedVacationDays,
  vacationDaysInPeriod,
} from "./vacation";

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const REF = d("2026-12-10");

describe("suggestedVacationDays", () => {
  it("menos de 5 años de antigüedad → 14 días", () => {
    expect(suggestedVacationDays(d("2023-03-01"), REF)).toBe(14);
  });

  it("5-10 años → 21 días", () => {
    expect(suggestedVacationDays(d("2019-06-01"), REF)).toBe(21);
  });

  it("10-20 años → 28 días", () => {
    expect(suggestedVacationDays(d("2012-01-15"), REF)).toBe(28);
  });

  it("más de 20 años → 35 días", () => {
    expect(suggestedVacationDays(d("2001-05-20"), REF)).toBe(35);
  });

  it("ingreso en el mismo año con menos de 6 meses → 1 día cada 20 trabajados", () => {
    // 03/11/2026 → 10/12/2026 = 38 días → floor(38/20) = 1
    expect(suggestedVacationDays(d("2026-11-03"), REF)).toBe(1);
  });

  it("ingreso en el mismo año con 6+ meses ya aplica la tabla por antigüedad", () => {
    expect(suggestedVacationDays(d("2026-01-05"), REF)).toBe(14);
  });
});

describe("vacationDaysInPeriod", () => {
  it("recorta al período (vacaciones a caballo de mes)", () => {
    // Vacaciones 28/12/2026–05/01/2027; en diciembre caen 4 días.
    expect(
      vacationDaysInPeriod(d("2026-12-28"), d("2027-01-05"), d("2026-12-01"), d("2026-12-31")),
    ).toBe(4);
    expect(
      vacationDaysInPeriod(d("2026-12-28"), d("2027-01-05"), d("2027-01-01"), d("2027-01-31")),
    ).toBe(5);
  });

  it("sin solape → 0", () => {
    expect(
      vacationDaysInPeriod(d("2026-03-01"), d("2026-03-14"), d("2026-12-01"), d("2026-12-31")),
    ).toBe(0);
  });
});

describe("seniorityYears", () => {
  it("cuenta años cumplidos según el día/mes de ingreso", () => {
    expect(seniorityYears(d("2020-12-10"), REF)).toBe(6);
    expect(seniorityYears(d("2020-12-11"), REF)).toBe(5);
  });
});
