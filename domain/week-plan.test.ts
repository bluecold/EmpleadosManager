import { describe, expect, it } from "vitest";
import {
  repeatWeek,
  sameDayPlan,
  shiftForMovedRest,
  workStreakAt,
  type DatedPlan,
} from "./week-plan";

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const work = (date: string, shiftLabel = "Mañana", plannedHours = "7.00"): DatedPlan => ({
  date: d(date),
  status: "work",
  branchId: "b1",
  shiftLabel,
  startTime: "08:00",
  endTime: "15:00",
  plannedHours,
});
const off = (date: string): DatedPlan => ({
  ...work(date),
  status: "day_off",
  shiftLabel: null,
  startTime: null,
  endTime: null,
  plannedHours: "0.00",
});
const tpl = (name: string, daysOfWeek: number[], hours = "7.00") => ({
  name,
  startTime: "08:00",
  endTime: "15:00",
  hours,
  daysOfWeek,
});
const TEMPLATES = new Map([
  ["b1", [tpl("Mañana", [1, 2, 3, 4, 5, 6]), tpl("Domingo ½ día", [0], "4.00")]],
]);

describe("mover un franco", () => {
  it("el día que era franco toma el turno del día que queda libre", () => {
    const tarde = work("2026-12-17", "Tarde");
    expect(shiftForMovedRest(d("2026-12-15"), tarde, [], TEMPLATES)).toMatchObject({
      status: "work",
      shiftLabel: "Tarde",
    });
  });

  it("no lleva el medio día del domingo a un martes", () => {
    const sunday = work("2026-12-20", "Domingo ½ día", "4.00");
    const shift = shiftForMovedRest(d("2026-12-15"), sunday, [work("2026-12-16")], TEMPLATES);
    expect(shift).toMatchObject({ shiftLabel: "Mañana", plannedHours: "7.00" });
  });

  it("si el franco era domingo usa la franja del domingo", () => {
    const shift = shiftForMovedRest(d("2026-12-20"), work("2026-12-16"), [], TEMPLATES);
    expect(shift).toMatchObject({ shiftLabel: "Domingo ½ día", plannedHours: "4.00" });
  });
});

describe("repetir semana", () => {
  it("repite por día de la semana desde el lunes siguiente hasta la fecha, inclusive", () => {
    const week = [work("2026-12-14"), off("2026-12-15"), work("2026-12-16", "Tarde")];
    const rows = repeatWeek(d("2026-12-14"), week, d("2026-12-29"));
    expect(
      rows.map((r) => `${r.date.toISOString().slice(8, 10)}:${r.shiftLabel ?? "FR"}`),
    ).toEqual(["21:Mañana", "22:FR", "23:Tarde", "28:Mañana", "29:FR"]);
  });
});

describe("avisos y comparación", () => {
  it("racha hacia ambos lados, cruzando de mes", () => {
    const dates = ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-03"].map(d);
    expect(workStreakAt(dates, d("2026-11-30"))).toBe(3);
    expect(workStreakAt(dates, d("2026-12-02"))).toBe(0);
  });

  it("dos francos son iguales aunque difieran las horas; los turnos comparan todo", () => {
    expect(sameDayPlan(off("2026-12-14"), { ...off("2026-12-14"), plannedHours: "0" })).toBe(true);
    expect(sameDayPlan(work("2026-12-14"), work("2026-12-14", "Tarde"))).toBe(false);
    expect(sameDayPlan(work("2026-12-14"), { ...work("2026-12-14"), plannedHours: "7" })).toBe(true);
  });
});
