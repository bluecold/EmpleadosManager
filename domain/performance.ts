/**
 * Motor puro de cálculo del Bono de Desempeño para vendedores.
 * Sin dependencias de Prisma ni Next.js (testeable con Vitest).
 *
 * Combina 3 pilares configurables:
 * 1) Ventas de la sucursal (ponderado por horas trabajadas en cada local).
 * 2) Ventas individuales normalizadas contra objetivo proporcional por hora.
 * 3) Ejecución operativa (puntualidad automática + 3 criterios evaluados).
 */

export interface PerformanceConfigInput {
  /** Porcentaje tope base sobre el sueldo por horas del mes (ej. "12.00"). */
  bonusMaxPercent: string;
  weightBranchSales: number;
  weightIndividualSales: number;
  weightOperational: number;
  tierPartialMin: number;
  tierPartialMultiplier: number;
  tierFullMin: number;
  tierBonusMin: number;
  tierBonusMultiplier: number;
}

export interface SellerBranchWorkInput {
  branchId: string;
  branchName: string;
  hours: number;
  branchTarget: number;
  branchActual: number;
  /** Total de horas trabajadas por TODOS los vendedores en esa sucursal durante el mes. */
  branchTotalSellerHours: number;
}

export interface SellerPerformanceInput {
  /** Sueldo base devengado por horas en el período (string decimal, ej. "1216000.00"). */
  baseSalaryAmount: string;
  branchWork: SellerBranchWorkInput[];
  individualSales: number;
  /** Objetivo individual manual opcional; si es null se calcula proporcional a las horas. */
  individualTargetOverride: number | null;
  unjustifiedAbsences: number;
  lateArrivals: number;
  criterion1Score: number;
  criterion2Score: number;
  criterion3Score: number;
}

export interface SellerPerformanceResult {
  branchCompliancePercent: number;
  branchMultiplier: number;
  individualTarget: number;
  individualCompliancePercent: number;
  individualMultiplier: number;
  punctualityScore: number;
  operationalScore: number;
  /** Puntaje compuesto (puede superar 100 si se activa el acelerador de ventas). */
  compositeScorePercent: number;
  /** Porcentaje efectivo de bono sobre el sueldo devengado del mes (ej. "12.72"). */
  finalBonusPercent: string;
  /** Monto final del bono en ARS (redondeado half-up en centavos BigInt). */
  bonusAmount: string;
}

function clampScore(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(100, Math.max(0, Math.round(v)));
}

function toCents(raw: string): bigint {
  const s = raw.trim();
  if (!s) return 0n;
  const neg = s.startsWith("-");
  const abs = neg ? s.slice(1) : s;
  const [intPart = "0", decRaw = ""] = abs.split(".");
  if (!/^\d+$/.test(intPart) || (decRaw !== "" && !/^\d+$/.test(decRaw))) {
    throw new Error(`Monto decimal inválido en motor de desempeño: "${raw}"`);
  }
  const padded = (decRaw + "00").slice(0, 2);
  const extra = decRaw.length > 2 ? Number(decRaw[2]) : 0;
  let cents = BigInt(intPart) * 100n + BigInt(padded);
  if (extra >= 5) cents += 1n;
  return neg ? -cents : cents;
}

function divRoundHalfUp(num: bigint, den: bigint): bigint {
  if (den <= 0n) return 0n;
  const neg = num < 0n;
  const abs = neg ? -num : num;
  const q = (2n * abs + den) / (2n * den);
  return neg ? -q : q;
}

function formatCents(cents: bigint): string {
  const neg = cents < 0n;
  const abs = neg ? -cents : cents;
  const intPart = abs / 100n;
  const decPart = (abs % 100n).toString().padStart(2, "0");
  return `${neg ? "-" : ""}${intPart.toString()}.${decPart}`;
}

export function evaluateSalesTier(
  compliancePercent: number,
  config: Pick<
    PerformanceConfigInput,
    | "tierPartialMin"
    | "tierPartialMultiplier"
    | "tierFullMin"
    | "tierBonusMin"
    | "tierBonusMultiplier"
  >,
): number {
  if (!Number.isFinite(compliancePercent) || compliancePercent <= 0) return 0;
  if (compliancePercent >= config.tierBonusMin) return config.tierBonusMultiplier;
  if (compliancePercent >= config.tierFullMin) return 100;
  if (compliancePercent >= config.tierPartialMin) return config.tierPartialMultiplier;
  return 0;
}

/** Puntaje objetivo de puntualidad y asistencia (0..100) a partir del parte diario. */
export function computePunctualityScore(params: {
  unjustifiedAbsences: number;
  lateArrivals: number;
}): number {
  const abs = Math.max(0, Math.floor(params.unjustifiedAbsences));
  const lates = Math.max(0, Math.floor(params.lateArrivals));
  if (abs >= 2) return 0;
  const base = abs === 1 ? 40 : 100;
  return Math.max(0, base - lates * 20);
}

/** Sugiere un objetivo de ventas tomando el promedio de meses anteriores con ajuste %. */
export function suggestBranchTarget(
  pastActualAmounts: number[],
  adjustmentPercent = 0,
): string {
  const valid = pastActualAmounts.filter((n) => Number.isFinite(n) && n > 0);
  if (valid.length === 0) return "0.00";
  const avg = valid.reduce((a, b) => a + b, 0) / valid.length;
  const adjusted = avg * (1 + adjustmentPercent / 100);
  return Math.max(0, adjusted).toFixed(2);
}

export function calculateSellerPerformance(
  config: PerformanceConfigInput,
  input: SellerPerformanceInput,
): SellerPerformanceResult {
  const totalWeight =
    config.weightBranchSales +
    config.weightIndividualSales +
    config.weightOperational;

  // 1) Cumplimiento ponderado de ventas de la(s) sucursal(es) donde trabajó
  let weightedCompSum = 0;
  let weightedHours = 0;
  let autoIndividualTarget = 0;

  for (const bw of input.branchWork) {
    if (bw.hours <= 0 || bw.branchTarget <= 0) continue;
    const branchPct = (bw.branchActual / bw.branchTarget) * 100;
    weightedCompSum += branchPct * bw.hours;
    weightedHours += bw.hours;

    if (bw.branchTotalSellerHours > 0) {
      const targetPerHour = bw.branchTarget / bw.branchTotalSellerHours;
      autoIndividualTarget += bw.hours * targetPerHour;
    }
  }

  const branchCompliancePercent =
    weightedHours > 0 ? Math.round((weightedCompSum / weightedHours) * 10) / 10 : 0;
  const branchMultiplier = evaluateSalesTier(branchCompliancePercent, config);

  // 2) Cumplimiento individual normalizado por hora (o con objetivo manual)
  const individualTarget =
    input.individualTargetOverride != null && input.individualTargetOverride > 0
      ? Math.round(input.individualTargetOverride * 100) / 100
      : Math.round(autoIndividualTarget * 100) / 100;

  const individualCompliancePercent =
    individualTarget > 0 && input.individualSales > 0
      ? Math.round((input.individualSales / individualTarget) * 1000) / 10
      : 0;
  const individualMultiplier = evaluateSalesTier(individualCompliancePercent, config);

  // 3) Ejecución operativa (puntualidad automática + 3 criterios)
  const punctualityScore = computePunctualityScore({
    unjustifiedAbsences: input.unjustifiedAbsences,
    lateArrivals: input.lateArrivals,
  });
  const operationalScore = Math.round(
    (punctualityScore +
      clampScore(input.criterion1Score) +
      clampScore(input.criterion2Score) +
      clampScore(input.criterion3Score)) /
      4,
  );

  // Score compuesto ponderado
  const compositeScorePercent =
    totalWeight > 0
      ? Math.round(
          ((config.weightBranchSales * branchMultiplier +
            config.weightIndividualSales * individualMultiplier +
            config.weightOperational * operationalScore) /
            totalWeight) *
            100,
        ) / 100
      : 0;

  // Porcentaje final efectivo sobre el sueldo (en centésimos de %)
  const maxPctHundredths = toCents(config.bonusMaxPercent);
  const compHundredths = BigInt(Math.round(compositeScorePercent * 100));
  const finalPctHundredths = divRoundHalfUp(
    maxPctHundredths * compHundredths,
    10_000n,
  );

  // Monto final del bono en centavos BigInt = baseSalaryCents × finalPctHundredths / 10000
  const salaryCents = toCents(input.baseSalaryAmount);
  const bonusCents =
    salaryCents > 0n && finalPctHundredths > 0n
      ? divRoundHalfUp(salaryCents * finalPctHundredths, 10_000n)
      : 0n;

  return {
    branchCompliancePercent,
    branchMultiplier,
    individualTarget,
    individualCompliancePercent,
    individualMultiplier,
    punctualityScore,
    operationalScore,
    compositeScorePercent,
    finalBonusPercent: formatCents(finalPctHundredths),
    bonusAmount: formatCents(bonusCents),
  };
}
