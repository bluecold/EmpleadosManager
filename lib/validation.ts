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

  if (hasDot && hasComma) {
    // 1.234.567,89 → se quitan los puntos de miles, coma → punto decimal
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (hasComma) {
    // 1234567,89
    if (s.split(",").length !== 2) return null;
    s = s.replace(",", ".");
  } else if (hasDot) {
    // "8.33" (decimal) vs "1.234.567" (miles): si hay un solo punto seguido
    // de 1-2 dígitos al final → decimal; si son grupos de 3 → miles.
    const parts = s.split(".");
    const isThousands =
      parts.length > 2 || (parts.length === 2 && parts[1].length === 3);
    if (isThousands) s = s.replace(/\./g, "");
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
