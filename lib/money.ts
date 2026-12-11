/**
 * Plata en ARS. Los montos viven como Decimal en DB; acá solo formateo
 * y redondeo presentacional. El motor de cálculo (Fase 5) trabaja con
 * Decimal y redondea por concepto a 2 decimales antes de sumar el neto.
 */

type MoneyLike = number | string | { toString(): string };

const arsFormatter = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** $ 1.234.567,89 */
export function formatARS(value: MoneyLike): string {
  const n = typeof value === "number" ? value : Number(value.toString());
  return arsFormatter.format(Number.isFinite(n) ? n : 0);
}

const amountInputFormatter = new Intl.NumberFormat("es-AR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Monto para precargar un input: "1.234.567,89" (sin símbolo $). */
export function formatAmountInput(value: MoneyLike): string {
  const n = typeof value === "number" ? value : Number(value.toString());
  return amountInputFormatter.format(Number.isFinite(n) ? n : 0);
}

/**
 * Suma exacta de montos usando centavos enteros (BigInt): evita errores de
 * float binario (0.10 + 0.20). Devuelve string para Decimal ("1234.50").
 */
export function sumMoneyStrings(values: Iterable<MoneyLike>): string {
  let cents = 0n;
  for (const value of values) {
    const rounded = roundMoney(value);
    const negative = rounded.startsWith("-");
    const abs = negative ? rounded.slice(1) : rounded;
    const [intPart, decPart = "00"] = abs.split(".");
    const part = BigInt(intPart) * 100n + BigInt(decPart.padEnd(2, "0").slice(0, 2));
    cents += negative ? -part : part;
  }
  const sign = cents < 0n ? "-" : "";
  const absCents = cents < 0n ? -cents : cents;
  const intPart = absCents / 100n;
  const decPart = (absCents % 100n).toString().padStart(2, "0");
  return `${sign}${intPart.toString()}.${decPart}`;
}

/** Redondeo half-up a 2 decimales, devuelto como string para Decimal. */
export function roundMoney(value: MoneyLike): string {
  const n = typeof value === "number" ? value : Number(value.toString());
  return (Math.round((n + Number.EPSILON) * 100) / 100).toFixed(2);
}
