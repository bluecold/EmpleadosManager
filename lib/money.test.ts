import { describe, expect, it } from "vitest";
import {
  formatAmountInput,
  formatARS,
  roundMoney,
  sumMoneyStrings,
} from "./money";

describe("formatARS", () => {
  it("formatea pesos argentinos (es-AR)", () => {
    expect(formatARS(1234567.89)).toContain("1.234.567,89");
    expect(formatARS(0)).toContain("0,00");
  });
});

describe("formatAmountInput", () => {
  it("formatea para inputs sin símbolo", () => {
    expect(formatAmountInput("1234567.89")).toBe("1.234.567,89");
  });
});

describe("sumMoneyStrings", () => {
  it("suma exacta en centavos (sin error float)", () => {
    expect(sumMoneyStrings(["0.10", "0.20"])).toBe("0.30");
    expect(sumMoneyStrings(["1250000.00", "850000.50", "0.10"])).toBe(
      "2100000.60",
    );
    expect(sumMoneyStrings([])).toBe("0.00");
  });
});

describe("roundMoney", () => {
  it("redondea a 2 decimales como string para Decimal", () => {
    expect(roundMoney(1234.567)).toBe("1234.57");
    expect(roundMoney("100")).toBe("100.00");
  });
});
