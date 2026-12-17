import { describe, expect, it } from "vitest";
import { findSwapProblem, type SwapDay } from "./swap";

const day = (
  covering: Partial<SwapDay["covering"]> = {},
  resting: Partial<SwapDay["resting"]> = {},
): SwapDay => ({
  dateLabel: "10/12/2026",
  covering: { name: "Ana", planned: "day_off", attendance: null, ...covering },
  resting: { name: "Beto", planned: "work", attendance: null, ...resting },
});

describe("findSwapProblem", () => {
  it("acepta franco contra turno, con o sin asistencia ya confirmada", () => {
    expect(findSwapProblem(day())).toBeNull();
    expect(findSwapProblem(day({ attendance: "day_off" }, { attendance: "worked" }))).toBeNull();
  });
  it("permite continuar si no hay plan para verificar", () => {
    expect(findSwapProblem(day({ planned: null }, { planned: null }))).toBeNull();
  });
  it("rechaza si quien cubre ya trabajaba o quien descansa ya tenía franco", () => {
    expect(findSwapProblem(day({ planned: "work" }))).toMatch(/Ana no tiene franco/);
    expect(findSwapProblem(day({}, { planned: "day_off" }))).toMatch(/Beto ya tiene franco/);
  });
  it("no pisa faltas ni compensatorios", () => {
    expect(findSwapProblem(day({}, { attendance: "absent_unjustified" }))).toMatch(/falta/);
  });
});
