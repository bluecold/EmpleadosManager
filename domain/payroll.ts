/**
 * Motor de liquidación interna — lógica pura, sin DB ni UI (testeable con Vitest).
 *
 * Aritmética monetaria exacta: todo se calcula en centavos enteros (BigInt) y
 * cada concepto se redondea half-up a 2 decimales antes de sumar el neto.
 * Las entradas monetarias/de horas son strings decimales ("1350000.00", "6.5").
 */

export type PayType = "monthly" | "hourly";
export type AttendanceBonusType = "percentage" | "fixed";

export interface PayrollSettingsInput {
  attendanceBonusType: AttendanceBonusType;
  /** "%": ej. "8.33" · "fixed": monto en $ "50000.00". */
  attendanceBonusValue: string;
  maxUnjustifiedAbsences: number;
  maxLateArrivals: number;
  /** Ej. "25" (habitual) o "30". */
  holidayDivisorMonthly: string;
}

export interface HolidayEntryInput {
  /** Por hora: horas trabajadas en el feriado. Mensual: fracción de jornada (1 | 0.5). */
  quantity: string;
  /** Multiplicador del feriado (solo aplica a por hora; ej. "2"). */
  multiplier: string;
}

export interface SacInput {
  due: boolean;
  /** Mejor remuneración mensual del semestre ($), o null si no se conoce. */
  bestRemuneration: string | null;
  /** El mes liquidado pertenece al semestre: también compite como mejor remuneración. */
  includeCurrentPeriod?: boolean;
  /** Días empleado dentro del semestre (recortado al semestre). */
  daysEmployedInSemester: number;
}

export interface EmployeePayrollInput {
  payType: PayType;
  /** Mensual: sueldo base del mes. Por hora: valor hora. */
  baseRate: string;
  /** Días empleado dentro del período liquidado (para prorrateo mensual). */
  employedDaysInPeriod: number;
  isFullPeriodEmployed: boolean;
  /** Días con registro "worked" (snapshot informativo). */
  workedRecordDays: number;
  /** Horas comunes trabajadas (por hora). */
  commonHours: string;
  holidayEntries: HolidayEntryInput[];
  unjustifiedAbsences: number;
  /** Días trabajados con lateMinutes > 0. */
  lateArrivals: number;
  vacationDays: number;
  performanceBonus: string;
  otherAdditions: string;
  advancesDeduction: string;
  otherDeductions: string;
  /** Ajuste manual de pre-liquidación (con signo, puede ser negativo). */
  manualAdjustmentAmount: string;
  sac: SacInput;
}

export interface PayrollCalculation {
  baseAmount: string;
  hoursAmount: string;
  holidaysAmount: string;
  attendanceBonus: string;
  performanceBonus: string;
  otherAdditions: string;
  vacationPlus: string;
  sacAmount: string;
  absencesDeduction: string;
  advancesDeduction: string;
  otherDeductions: string;
  manualAdjustmentAmount: string;
  netTotal: string;
  workedDays: number;
  hoursWorked: string;
  holidayHours: string;
  holidayDays: string;
  unjustifiedAbsences: number;
  lateArrivals: number;
  vacationDays: number;
  presentismoLost: boolean;
  presentismoBase: string;
  sacBestRemunerationUsed: string | null;
  sacMissingBestRemuneration: boolean;
}

// ── Aritmética en centavos ───────────────────────────────────────────────────

function parseDecimal(raw: string): { negative: boolean; num: bigint; den: bigint } {
  const s = raw.trim();
  const negative = s.startsWith("-");
  const abs = negative ? s.slice(1) : s;
  const [intPartRaw, decPartRaw = ""] = abs.split(".");
  const intPart = intPartRaw === "" ? "0" : intPartRaw;
  if (!/^\d+$/.test(intPart) || (decPartRaw !== "" && !/^\d+$/.test(decPartRaw))) {
    throw new Error(`Monto decimal inválido en el motor de liquidación: "${raw}"`);
  }
  const den = 10n ** BigInt(decPartRaw.length);
  const num = BigInt(intPart) * den + (decPartRaw ? BigInt(decPartRaw) : 0n);
  return { negative, num, den };
}

/** Decimal string → centavos (redondeo half-up). */
function toCents(raw: string): bigint {
  const { negative, num, den } = parseDecimal(raw);
  const scaled = num * 100n;
  const rounded = divRoundHalfUp(scaled, den);
  return negative ? -rounded : rounded;
}

function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  // floor(n/d + 0.5) para n ≥ 0, d > 0, con enteros exactos.
  return (2n * numerator + denominator) / (2n * denominator);
}

/** centavos × decimal (ej. horas, multiplicador, porcentaje/100 ya aplicado por caller). */
function mulCentsByDecimal(cents: bigint, rawDecimal: string): bigint {
  const { negative, num, den } = parseDecimal(rawDecimal);
  const signed = negative ? -cents : cents;
  return divRoundHalfUp(signed * num, den);
}

function formatCents(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const intPart = abs / 100n;
  const decPart = (abs % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${intPart.toString()}.${decPart}`;
}

/** (mejor/2) × (días/180) = mejor × días / 360; con 180 días → 50% exacto. */
function sacFromBest(bestCents: bigint, daysEmployedInSemester: number): bigint {
  const days = Math.min(Math.max(daysEmployedInSemester, 0), 180);
  return divRoundHalfUp(bestCents * BigInt(days), 360n);
}

/** SAC para una mejor remuneración dada, con la misma fórmula que la liquidación. */
export function calculateSac(bestRemuneration: string, daysEmployedInSemester: number): string {
  return formatCents(sacFromBest(toCents(bestRemuneration), daysEmployedInSemester));
}

// ── Cálculo ──────────────────────────────────────────────────────────────────

export function calculatePayroll(
  settings: PayrollSettingsInput,
  input: EmployeePayrollInput,
): PayrollCalculation {
  const rateCents = toCents(input.baseRate);

  // 1) Base u horas comunes
  let baseAmountCents = 0n;
  let hoursAmountCents = 0n;
  if (input.payType === "monthly") {
    baseAmountCents = input.isFullPeriodEmployed
      ? rateCents
      : divRoundHalfUp(rateCents * BigInt(input.employedDaysInPeriod), 30n);
  } else {
    hoursAmountCents = mulCentsByDecimal(rateCents, input.commonHours);
  }

  // 2) Feriados trabajados
  let holidaysAmountCents = 0n;
  // Suma racional exacta de cantidades (para el snapshot holidayHours/holidayDays)
  let holNum = 0n;
  let holDen = 1n;
  for (const entry of input.holidayEntries) {
    const q = parseDecimal(entry.quantity);
    const signedNum = q.negative ? -q.num : q.num;
    holNum = holNum * q.den + signedNum * holDen;
    holDen = holDen * q.den;
    const g = gcd(holNum < 0n ? -holNum : holNum, holDen);
    if (g > 1n) {
      holNum /= g;
      holDen /= g;
    }
    if (input.payType === "hourly") {
      // horas_feriado × valor_hora × multiplicador
      const entryCents = divRoundHalfUp(
        rateCents * signedNum * parseDecimal(entry.multiplier).num * (parseDecimal(entry.multiplier).negative ? -1n : 1n),
        q.den * parseDecimal(entry.multiplier).den,
      );
      holidaysAmountCents += entryCents;
    }
  }
  if (input.payType === "monthly") {
    // Extra por feriado: (base / divisor) × fracción trabajada, por entrada.
    const divisor = parseDecimal(settings.holidayDivisorMonthly);
    for (const entry of input.holidayEntries) {
      const q = parseDecimal(entry.quantity);
      const signedNum = q.negative ? -q.num : q.num;
      holidaysAmountCents += divRoundHalfUp(
        rateCents * signedNum * divisor.den,
        q.den * divisor.num,
      );
    }
  }
  const holidayQuantityStr = holDen === 0n ? "0" : formatDecimalRational(holNum, holDen);

  // 3) Presentismo (se pierde si supera faltas injustificadas o llegadas tarde,
  // o si quien cobra por hora no tiene ninguna hora paga en el mes)
  const hasNoPaidHours =
    input.payType === "hourly" && parseDecimal(input.commonHours).num === 0n && holNum === 0n;
  const presentismoLost =
    hasNoPaidHours ||
    input.unjustifiedAbsences > settings.maxUnjustifiedAbsences ||
    input.lateArrivals > settings.maxLateArrivals;
  const presentismoBaseCents =
    input.payType === "monthly" ? baseAmountCents : hoursAmountCents;
  let attendanceBonusCents = 0n;
  if (!presentismoLost) {
    attendanceBonusCents =
      settings.attendanceBonusType === "percentage"
        ? divRoundHalfUp(
            presentismoBaseCents * parseDecimal(settings.attendanceBonusValue).num,
            parseDecimal(settings.attendanceBonusValue).den * 100n,
          )
        : toCents(settings.attendanceBonusValue);
  }

  // 4) Plus vacacional (solo mensual): ((base/25) − (base/30)) × días = base × días / 150
  let vacationPlusCents = 0n;
  if (input.payType === "monthly" && input.vacationDays > 0) {
    vacationPlusCents = divRoundHalfUp(
      rateCents * BigInt(input.vacationDays),
      150n,
    );
  }

  const performanceCents = toCents(input.performanceBonus);
  const otherAdditionsCents = toCents(input.otherAdditions);
  const manualCents = toCents(input.manualAdjustmentAmount);

  // 5) SAC (solo si el mes es de pago)
  let sacCents = 0n;
  let sacBestUsed: string | null = null;
  let sacMissing = false;
  if (input.sac.due) {
    let bestCents =
      input.sac.bestRemuneration == null ? null : toCents(input.sac.bestRemuneration);
    if (input.sac.includeCurrentPeriod) {
      // Haberes del mes sin SAC: mismo criterio que los meses cerrados.
      const currentCents =
        baseAmountCents +
        hoursAmountCents +
        holidaysAmountCents +
        attendanceBonusCents +
        performanceCents +
        otherAdditionsCents +
        vacationPlusCents +
        manualCents;
      if (currentCents > 0n && (bestCents == null || currentCents > bestCents)) {
        bestCents = currentCents;
      }
    }
    if (bestCents == null) {
      sacMissing = true;
    } else {
      sacBestUsed = formatCents(bestCents);
      sacCents = sacFromBest(bestCents, input.sac.daysEmployedInSemester);
    }
  }

  // 6) Descuento por falta injustificada (solo mensual; por hora ya no se cobra)
  let absencesCents = 0n;
  if (input.payType === "monthly" && input.unjustifiedAbsences > 0) {
    absencesCents = divRoundHalfUp(
      rateCents * BigInt(input.unjustifiedAbsences),
      30n,
    );
  }

  const advancesCents = toCents(input.advancesDeduction);
  const otherDeductionsCents = toCents(input.otherDeductions);

  const netCents =
    baseAmountCents +
    hoursAmountCents +
    holidaysAmountCents +
    attendanceBonusCents +
    performanceCents +
    otherAdditionsCents +
    vacationPlusCents +
    sacCents +
    manualCents -
    absencesCents -
    advancesCents -
    otherDeductionsCents;

  return {
    baseAmount: formatCents(baseAmountCents),
    hoursAmount: formatCents(hoursAmountCents),
    holidaysAmount: formatCents(holidaysAmountCents),
    attendanceBonus: formatCents(attendanceBonusCents),
    performanceBonus: formatCents(performanceCents),
    otherAdditions: formatCents(otherAdditionsCents),
    vacationPlus: formatCents(vacationPlusCents),
    sacAmount: formatCents(sacCents),
    absencesDeduction: formatCents(absencesCents),
    advancesDeduction: formatCents(advancesCents),
    otherDeductions: formatCents(otherDeductionsCents),
    manualAdjustmentAmount: formatCents(manualCents),
    netTotal: formatCents(netCents),
    workedDays: input.workedRecordDays,
    hoursWorked: formatCents(toCents(input.commonHours)),
    holidayHours: input.payType === "hourly" ? holidayQuantityStr : "0.00",
    holidayDays: input.payType === "monthly" ? holidayQuantityStr : "0.00",
    unjustifiedAbsences: input.unjustifiedAbsences,
    lateArrivals: input.lateArrivals,
    vacationDays: input.vacationDays,
    presentismoLost,
    presentismoBase: formatCents(presentismoBaseCents),
    sacBestRemunerationUsed: sacBestUsed,
    sacMissingBestRemuneration: sacMissing,
  };
}

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

/** Racional → string decimal con hasta 2 decimales (cantidades: hs o fracción). */
function formatDecimalRational(num: bigint, den: bigint): string {
  if (den === 0n) return "0";
  const scaled = divRoundHalfUp((num < 0n ? -num : num) * 100n, den);
  const sign = num < 0n ? "-" : "";
  const intPart = scaled / 100n;
  const decPart = (scaled % 100n).toString().padStart(2, "0");
  const decTrimmed = decPart.replace(/0+$/, "");
  return decTrimmed ? `${sign}${intPart.toString()}.${decTrimmed}` : `${sign}${intPart.toString()}`;
}
