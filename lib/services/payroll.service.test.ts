import { describe, expect, it } from "vitest";
import { countChangedItems, semesterRange } from "./payroll.service";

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

describe("countChangedItems (cierre con datos actualizados)", () => {
  const item = (employeeId: string, netTotal: string, hoursWorked = "100") => ({
    employeeId,
    netTotal,
    hoursWorked,
  });

  it("ignora diferencias de formato decimal", () => {
    expect(countChangedItems([item("a", "100")], [item("a", "100.00", "100.00")])).toBe(0);
  });

  it("detecta importes distintos, altas y bajas", () => {
    expect(countChangedItems([item("a", "100")], [item("a", "90")])).toBe(1);
    expect(countChangedItems([item("a", "100")], [item("b", "100")])).toBe(2);
    expect(countChangedItems([item("a", "100")], [item("a", "100", "99")])).toBe(1);
  });
});
