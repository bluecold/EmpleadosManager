import { describe, expect, it } from "vitest";
import {
  cleanPhone,
  normalizeDni,
  parseArAmount,
  parseNonNegativeInt,
  whatsappLink,
} from "./validation";
import { parseDateInput, toDateInputValue } from "./dates";

describe("parseArAmount", () => {
  it("acepta formato argentino con miles y decimales", () => {
    expect(parseArAmount("1.234.567,89")).toBe("1234567.89");
    expect(parseArAmount("$ 850.000,00")).toBe("850000.00");
  });

  it("acepta coma decimal sin miles", () => {
    expect(parseArAmount("12345,6")).toBe("12345.6");
  });

  it("acepta punto decimal (8.33) y miles sin decimales (1.250.000)", () => {
    expect(parseArAmount("8.33")).toBe("8.33");
    expect(parseArAmount("1.250.000")).toBe("1250000");
  });

  it("rechaza formatos ambiguos en vez de guardar otro importe", () => {
    for (const raw of ["1,500.50", "1.50,5", "12345.678", "1.2.3"]) {
      expect(parseArAmount(raw)).toBeNull();
    }
    expect(parseArAmount("0.125")).toBe("0.125");
    expect(parseArAmount("1.500,50")).toBe("1500.50");
  });

  it("rechaza vacíos, negativos y basura", () => {
    expect(parseArAmount("")).toBeNull();
    expect(parseArAmount("-100")).toBeNull();
    expect(parseArAmount("abc")).toBeNull();
    expect(parseArAmount("1,2,3")).toBeNull();
  });
});

describe("parseNonNegativeInt / normalizeDni / cleanPhone", () => {
  it("enteros", () => {
    expect(parseNonNegativeInt("3")).toBe(3);
    expect(parseNonNegativeInt("-1")).toBeNull();
    expect(parseNonNegativeInt("2.5")).toBeNull();
  });

  it("DNI con puntos", () => {
    expect(normalizeDni("30.111.222")).toBe("30111222");
    expect(normalizeDni("123")).toBeNull();
  });

  it("teléfono", () => {
    expect(cleanPhone("11 2233-4455")).toBe("11 2233-4455");
    expect(cleanPhone("123")).toBeNull();
    expect(cleanPhone("")).toBeNull();
  });

  it("link de WhatsApp AR", () => {
    expect(whatsappLink("1122334455")).toBe("https://wa.me/5491122334455");
    expect(whatsappLink("+54 9 11 2233 4455")).toBe("https://wa.me/5491122334455");
  });
});

describe("fechas para inputs", () => {
  it("roundtrip yyyy-mm-dd ↔ Date UTC", () => {
    const d = parseDateInput("2026-03-01");
    expect(d).not.toBeNull();
    expect(toDateInputValue(d)).toBe("2026-03-01");
  });

  it("rechaza fechas inexistentes", () => {
    expect(parseDateInput("2026-02-30")).toBeNull();
    expect(parseDateInput("01/03/2026")).toBeNull();
  });
});
