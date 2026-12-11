import { describe, expect, it } from "vitest";
import {
  addDays,
  getWeekDays,
  isEmployedOn,
  startOfWeekMonday,
} from "./week";
import { toDateInputValue } from "@/lib/dates";

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("startOfWeekMonday", () => {
  it("jueves 10/12/2026 → lunes 07/12/2026", () => {
    expect(toDateInputValue(startOfWeekMonday(d("2026-12-10")))).toBe("2026-12-07");
  });

  it("domingo pertenece a la semana que empezó el lunes previo", () => {
    expect(toDateInputValue(startOfWeekMonday(d("2026-12-13")))).toBe("2026-12-07");
  });

  it("el lunes se mantiene", () => {
    expect(toDateInputValue(startOfWeekMonday(d("2026-12-07")))).toBe("2026-12-07");
  });

  it("cruza el cambio de año (01/01/2027 viernes → 28/12/2026)", () => {
    expect(toDateInputValue(startOfWeekMonday(d("2027-01-01")))).toBe("2026-12-28");
  });
});

describe("getWeekDays / addDays", () => {
  it("devuelve Lun…Dom consecutivos", () => {
    const days = getWeekDays(d("2026-12-10"));
    expect(days).toHaveLength(7);
    expect(toDateInputValue(days[0])).toBe("2026-12-07");
    expect(toDateInputValue(days[6])).toBe("2026-12-13");
    expect(toDateInputValue(addDays(days[0], 1))).toBe("2026-12-08");
  });
});

describe("isEmployedOn", () => {
  const emp = { hireDate: d("2026-11-03"), terminationDate: d("2026-12-31") };

  it("antes del ingreso no, el día del ingreso sí", () => {
    expect(isEmployedOn(emp, d("2026-11-02"))).toBe(false);
    expect(isEmployedOn(emp, d("2026-11-03"))).toBe(true);
  });

  it("el día de la baja sí, después no", () => {
    expect(isEmployedOn(emp, d("2026-12-31"))).toBe(true);
    expect(isEmployedOn(emp, d("2027-01-01"))).toBe(false);
  });
});
