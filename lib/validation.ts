/**
 * Parsers para datos de formularios (strings) → valores tipados/Decimal.
 * Los montos aceptan formato argentino: "1.234.567,89", "1234567,89" o "1234.56".
 * Devuelven string normalizado ("1234567.89") listo para Prisma Decimal,
 * o null si el formato es inválido.
 */
export function parseArAmount(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  let s = raw.trim().replace(/\$/g, "").replace(/\s/g, "");
  if (!s) return null;
  if (s.startsWith("-")) return null; // los montos de formularios no son negativos

  const hasDot = s.includes(".");
  const hasComma = s.includes(",");

  // Ante un formato ambiguo se rechaza: es preferible el error a guardar otro monto.
  if (hasDot && hasComma) {
    // 1.234.567,89 → se quitan los puntos de miles, coma → punto decimal
    if (!/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) return null; // ej. 1,500.50
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (hasComma) {
    // 1234567,89
    if (s.split(",").length !== 2) return null;
    s = s.replace(",", ".");
  } else if (hasDot) {
    // "1.234.567" (miles, grupos de 3) vs "8.33" o "0.125" (decimal)
    if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    else if (!/^(0\.\d+|\d+\.(\d{1,2}|\d{4,}))$/.test(s)) return null;
  }

  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [intPart, decPart = ""] = s.split(".");
  const normalizedInt = intPart.replace(/^0+(?=\d)/, "");
  return decPart ? `${normalizedInt}.${decPart}` : normalizedInt;
}

/** Entero no negativo desde un input; null si inválido. */
export function parseNonNegativeInt(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const s = raw.trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

/** DNI argentino: solo dígitos, 7 u 8. Acepta puntos/espacios. Null si inválido. */
export function normalizeDni(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const digits = raw.replace(/\D/g, "");
  return /^[0-9]{7,8}$/.test(digits) ? digits : null;
}

/** Teléfono/WhatsApp: valida que tenga al menos 6 dígitos; conserva el texto. */
export function cleanPhone(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 6 ? trimmed : null;
}

/** Link de WhatsApp (formato Argentina: 54 9 + área + número). */
export function whatsappLink(phone: string): string | null {
  let digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("0")) digits = digits.slice(1);
  if (digits.startsWith("54")) {
    // 549XXXXXXXXXX ya está, o 54XXXXXXXXXX sin el 9 móvil
    if (digits.length === 12 && digits[2] !== "9") digits = `549${digits.slice(2)}`;
  } else if (digits.length === 10) {
    digits = `549${digits}`;
  }
  return `https://wa.me/${digits}`;
}

export function requiredString(raw: string | null | undefined): string {
  return (raw ?? "").trim();
}
