import { describe, expect, it } from "vitest";
import { semesterRange } from "./payroll.service";

describe("semesterRange (SAC)", () => {
  it("usa el primer semestre (ene–jun) cuando el SAC se liquida en junio o julio", () => {
    for (const month of [6, 7]) {
      const { start, end } = semesterRange(month, 2026);
      expect(start.toISOString().slice(0, 10)).toBe("2026-01-01");
      expect(end.toISOString().slice(0, 10)).toBe("2026-06-30");
    }
  });

  it("usa el segundo semestre (jul–dic) cuando el SAC se liquida en diciembre", () => {
    const { start, end } = semesterRange(12, 2026);
    expect(start.toISOString().slice(0, 10)).toBe("2026-07-01");
    expect(end.toISOString().slice(0, 10)).toBe("2026-12-31");
  });
});
