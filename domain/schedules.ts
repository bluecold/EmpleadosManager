/**
 * Motor puro de horarios, planificación mensual 6×1, banco de horas/francos
 * compensatorios y prorrateo exacto de costo laboral por sucursal.
 *
 * Sin dependencias de Prisma ni Next.js (100% testeable con Vitest).
 */

export type ScheduleKindLiteral = "fixed_weekly" | "rotating_6x1";
export type PlannedStatusLiteral = "work" | "day_off";

export interface WeeklyDayEntry {
  work: boolean;
  /** Horas decimales en string, ej. "4.00", "6.00", "7.00", "8.00". */
  hours: string;
  startTime?: string | null;
  endTime?: string | null;
  shiftLabel?: string | null;
}

/** Claves "0" (Domingo) a "6" (Sábado), alineadas con `Date.getUTCDay()`. */
export type WeeklyPatternMap = Record<string, WeeklyDayEntry>;

export interface WorkScheduleRecord {
  effectiveFrom: Date;
  kind: ScheduleKindLiteral;
  dailyHours: { toString(): string };
  shiftLabel: string | null;
  startTime: string | null;
  endTime: string | null;
  restWeekday: number;
  weeklyPattern: unknown;
}

export interface ShiftTemplateLite {
  name: string;
  startTime: string;
  endTime: string;
  hours: { toString(): string };
  daysOfWeek: number[];
}

export interface ResolvedPlannedDay {
  status: PlannedStatusLiteral;
  plannedHours: string;
  shiftLabel: string | null;
  startTime: string | null;
  endTime: string | null;
}

// ── Utilidades horarias ("HH:mm") y centésimos ──────────────────────────────

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseHHMM(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const m = HHMM_RE.exec(raw.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const norm = ((totalMinutes % 1440) + 1440) % 1440;
  const hh = Math.floor(norm / 60)
    .toString()
    .padStart(2, "0");
  const mm = (norm % 60).toString().padStart(2, "0");
  return `${hh}:${mm}`;
}

/** Calcula horas decimales ("7.00", "4.50") entre entrada y salida. */
export function computeHoursFromTimeRange(
  startTime: string,
  endTime: string,
): string | null {
  const start = parseHHMM(startTime);
  const end = parseHHMM(endTime);
  if (start == null || end == null || end === start) return null;
  const diffMinutes = end > start ? end - start : 1440 - start + end;
  const hundredths = Math.round((diffMinutes * 100) / 60);
  return formatHundredths(BigInt(hundredths));
}

/** Determina si dos rangos horarios del mismo día se superponen. */
export function timeRangesOverlap(
  aStart: string | null | undefined,
  aEnd: string | null | undefined,
  bStart: string | null | undefined,
  bEnd: string | null | undefined,
): boolean {
  const as = parseHHMM(aStart);
  const ae = parseHHMM(aEnd);
  const bs = parseHHMM(bStart);
  const be = parseHHMM(bEnd);
  if (as == null || ae == null || bs == null || be == null) return false;
  if (ae <= as || be <= bs) return false;
  return as < be && bs < ae;
}

function toHundredths(raw: string | number | { toString(): string }): bigint {
  const s = raw.toString().trim();
  if (!s) return 0n;
  const neg = s.startsWith("-");
  const clean = neg ? s.slice(1) : s;
  const [intPart = "0", decRaw = ""] = clean.split(".");
  if (!/^\d+$/.test(intPart) || (decRaw !== "" && !/^\d+$/.test(decRaw))) {
    throw new Error(`Valor decimal inválido: "${s}"`);
  }
  const padded = (decRaw + "00").slice(0, 2);
  const extraDigit = decRaw.length > 2 ? Number(decRaw[2]) : 0;
  let val = BigInt(intPart) * 100n + BigInt(padded);
  if (extraDigit >= 5) val += 1n;
  return neg ? -val : val;
}

function formatHundredths(val: bigint): string {
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const intPart = abs / 100n;
  const decPart = (abs % 100n).toString().padStart(2, "0");
  return `${neg ? "-" : ""}${intPart.toString()}.${decPart}`;
}

function divRoundHalfUp(num: bigint, den: bigint): bigint {
  if (den <= 0n) throw new Error("Divisor debe ser > 0");
  const neg = num < 0n;
  const abs = neg ? -num : num;
  const res = (2n * abs + den) / (2n * den);
  return neg ? -res : res;
}

// ── Patrones semanales y resolución de régimen vigente ──────────────────────

/** Construye patrón Lun–Vie de N horas (Sáb y Dom franco), ideal para Administrativos. */
export function buildMonFriWeeklyPattern(
  dailyHours: string,
  startTime = "09:00",
  shiftLabel = "Administración",
): WeeklyPatternMap {
  const startMin = parseHHMM(startTime) ?? 540;
  const hoursHundredths = Number(toHundredths(dailyHours));
  const durationMin = Math.round((hoursHundredths * 60) / 100);
  const endTime = formatMinutesToHHMM(startMin + durationMin);
  const normHours = formatHundredths(BigInt(hoursHundredths));

  const map: WeeklyPatternMap = {};
  for (let d = 0; d <= 6; d++) {
    const isWeekday = d >= 1 && d <= 5;
    map[String(d)] = isWeekday
      ? {
          work: true,
          hours: normHours,
          startTime: formatMinutesToHHMM(startMin),
          endTime,
          shiftLabel,
        }
      : { work: false, hours: "0.00", startTime: null, endTime: null, shiftLabel: null };
  }
  return map;
}

export function normalizeWeeklyPattern(raw: unknown, fallbackHours = "6.00"): WeeklyPatternMap {
  if (!raw || typeof raw !== "object") {
    return buildMonFriWeeklyPattern(fallbackHours);
  }
  const src = raw as Record<string, Partial<WeeklyDayEntry> | undefined>;
  const out: WeeklyPatternMap = {};
  for (let d = 0; d <= 6; d++) {
    const entry = src[String(d)];
    if (!entry || !entry.work) {
      out[String(d)] = {
        work: false,
        hours: "0.00",
        startTime: null,
        endTime: null,
        shiftLabel: null,
      };
    } else {
      const h = formatHundredths(toHundredths(entry.hours ?? fallbackHours));
      out[String(d)] = {
        work: h !== "0.00",
        hours: h,
        startTime: entry.startTime ?? null,
        endTime: entry.endTime ?? null,
        shiftLabel: entry.shiftLabel ?? null,
      };
    }
  }
  return out;
}

/**
 * Devuelve el régimen horario vigente en `targetDate`:
 * el de mayor `effectiveFrom <= targetDate` (o null si todavía no hay ninguno vigente).
 */
export function resolveEffectiveSchedule<T extends { effectiveFrom: Date }>(
  schedules: T[],
  targetDate: Date,
): T | null {
  if (schedules.length === 0) return null;
  const sorted = [...schedules].sort(
    (a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime(),
  );
  return sorted.find((s) => s.effectiveFrom.getTime() <= targetDate.getTime()) ?? null;
}

/**
 * Resuelve qué corresponde trabajar un día calendario según un régimen horario
 * y (opcionalmente) las plantillas especiales del local (ej. domingo medio día).
 */
export function resolveDayFromSchedule(
  schedule: WorkScheduleRecord,
  date: Date,
  branchTemplates: ShiftTemplateLite[] = [],
): ResolvedPlannedDay {
  const weekday = date.getUTCDay();

  if (schedule.kind === "fixed_weekly") {
    const pattern = normalizeWeeklyPattern(
      schedule.weeklyPattern,
      schedule.dailyHours.toString(),
    );
    const day = pattern[String(weekday)];
    if (!day || !day.work || toHundredths(day.hours) <= 0n) {
      return {
        status: "day_off",
        plannedHours: "0.00",
        shiftLabel: null,
        startTime: null,
        endTime: null,
      };
    }
    return {
      status: "work",
      plannedHours: formatHundredths(toHundredths(day.hours)),
      shiftLabel: day.shiftLabel ?? schedule.shiftLabel ?? null,
      startTime: day.startTime ?? schedule.startTime ?? null,
      endTime: day.endTime ?? schedule.endTime ?? null,
    };
  }

  // rotating_6x1
  if (weekday === schedule.restWeekday) {
    return {
      status: "day_off",
      plannedHours: "0.00",
      shiftLabel: null,
      startTime: null,
      endTime: null,
    };
  }

  // Si es domingo (0) y la sucursal tiene una plantilla exclusiva de domingo (ej. Domingo ½ día 4 hs), la aplica.
  if (weekday === 0 && branchTemplates.length > 0) {
    const sundayOnly = branchTemplates.find(
      (t) => t.daysOfWeek.length === 1 && t.daysOfWeek[0] === 0,
    );
    if (sundayOnly) {
      return {
        status: "work",
        plannedHours: formatHundredths(toHundredths(sundayOnly.hours)),
        shiftLabel: sundayOnly.name,
        startTime: sundayOnly.startTime,
        endTime: sundayOnly.endTime,
      };
    }
  }

  return {
    status: "work",
    plannedHours: formatHundredths(toHundredths(schedule.dailyHours)),
    shiftLabel: schedule.shiftLabel ?? null,
    startTime: schedule.startTime ?? null,
    endTime: schedule.endTime ?? null,
  };
}

// ── Auditoría de cobertura mensual ──────────────────────────────────────────

export interface PlannedShiftForAnalysis {
  employeeId: string;
  employeeName: string;
  branchId: string;
  date: Date;
  status: PlannedStatusLiteral;
  shiftLabel: string | null;
  startTime: string | null;
  endTime: string | null;
  plannedHours: { toString(): string };
}

export interface CoverageAnalysis {
  /** Fechas ISO donde la sucursal no tiene ningún empleado planificado trabajando. */
  uncoveredDates: string[];
  /** Empleados que superan 6 días seguidos trabajados sin franco en el mes. */
  consecutiveWorkAlerts: { employeeId: string; employeeName: string; maxStreak: number }[];
}

export function analyzeBranchMonthCoverage(params: {
  month: number;
  year: number;
  branchId: string;
  shifts: PlannedShiftForAnalysis[];
  /** Un turno planificado durante las vacaciones no cubre la sucursal ni suma racha. */
  vacations?: { employeeId: string; startDate: Date; endDate: Date }[];
  ignoreWeekends?: boolean;
}): CoverageAnalysis {
  const workShifts = params.shifts.filter(
    (s) =>
      s.status === "work" &&
      !params.vacations?.some(
        (v) => v.employeeId === s.employeeId && s.date >= v.startDate && s.date <= v.endDate,
      ),
  );
  const daysInMonth = new Date(Date.UTC(params.year, params.month, 0)).getUTCDate();
  const branchWorkDates = new Set<string>();

  for (const s of workShifts) {
    if (s.branchId === params.branchId) {
      branchWorkDates.add(s.date.toISOString().slice(0, 10));
    }
  }

  const uncoveredDates: string[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const d = new Date(Date.UTC(params.year, params.month - 1, day));
    const wd = d.getUTCDay();
    if (params.ignoreWeekends && (wd === 0 || wd === 6)) continue;
    const iso = d.toISOString().slice(0, 10);
    if (!branchWorkDates.has(iso)) uncoveredDates.push(iso);
  }

  // Racha de días trabajados consecutivos por empleado (en cualquier sucursal)
  const byEmp = new Map<string, { name: string; workIsoSet: Set<string> }>();
  for (const s of workShifts) {
    const cur = byEmp.get(s.employeeId) ?? {
      name: s.employeeName,
      workIsoSet: new Set<string>(),
    };
    cur.workIsoSet.add(s.date.toISOString().slice(0, 10));
    byEmp.set(s.employeeId, cur);
  }

  const consecutiveWorkAlerts: CoverageAnalysis["consecutiveWorkAlerts"] = [];
  for (const [employeeId, info] of byEmp.entries()) {
    let streak = 0;
    let maxStreak = 0;
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = new Date(Date.UTC(params.year, params.month - 1, day))
        .toISOString()
        .slice(0, 10);
      if (info.workIsoSet.has(iso)) {
        streak += 1;
        if (streak > maxStreak) maxStreak = streak;
      } else {
        streak = 0;
      }
    }
    if (maxStreak > 6) {
      consecutiveWorkAlerts.push({
        employeeId,
        employeeName: info.name,
        maxStreak,
      });
    }
  }

  return { uncoveredDates, consecutiveWorkAlerts };
}

// ── Banco de horas / francos compensatorios ─────────────────────────────────

export function resolvePayableAttendanceHours(record: {
  status: string;
  hoursWorked: { toString(): string } | string | null;
  bankedHours?: { toString(): string } | string | null;
  compensatedHours?: { toString(): string } | string | null;
}): { payableHours: string; bankDelta: string } {
  if (record.status === "worked") {
    const worked = toHundredths(record.hoursWorked ?? "0");
    const banked = toHundredths(record.bankedHours ?? "0");
    if (banked < 0n || banked > worked) {
      throw new Error(
        "Las horas enviadas a compensar no pueden superar las horas trabajadas del día.",
      );
    }
    return {
      payableHours: formatHundredths(worked - banked),
      bankDelta: formatHundredths(banked),
    };
  }

  if (record.status === "compensatory_off") {
    const comp = toHundredths(record.compensatedHours ?? "0");
    if (comp <= 0n || comp > 2400n) {
      throw new Error(
        "Para un franco compensatorio indicá cuántas horas compensa (mayor a 0 y hasta 24).",
      );
    }
    return {
      payableHours: formatHundredths(comp),
      bankDelta: formatHundredths(-comp),
    };
  }

  return { payableHours: "0.00", bankDelta: "0.00" };
}

export interface CompensatorySummary {
  totalBanked: string;
  totalCompensated: string;
  totalAdjusted: string;
  balanceHours: string;
}

export function computeCompensatoryBalance(params: {
  attendances: {
    status: string;
    bankedHours?: { toString(): string } | string | null;
    compensatedHours?: { toString(): string } | string | null;
  }[];
  adjustments?: { hoursDelta: { toString(): string } | string }[];
}): CompensatorySummary {
  let banked = 0n;
  let compensated = 0n;
  for (const a of params.attendances) {
    if (a.status === "worked" && a.bankedHours != null) {
      banked += toHundredths(a.bankedHours);
    } else if (a.status === "compensatory_off" && a.compensatedHours != null) {
      compensated += toHundredths(a.compensatedHours);
    }
  }
  let adjusted = 0n;
  for (const adj of params.adjustments ?? []) {
    adjusted += toHundredths(adj.hoursDelta);
  }
  return {
    totalBanked: formatHundredths(banked),
    totalCompensated: formatHundredths(compensated),
    totalAdjusted: formatHundredths(adjusted),
    balanceHours: formatHundredths(banked - compensated + adjusted),
  };
}

// ── Reparto proporcional exacto de costo por sucursal ───────────────────────

export interface BranchHoursBucket {
  branchId: string | null;
  branchName: string;
  hours: string;
}

export interface AllocatedBranchShare {
  branchId: string | null;
  branchName: string;
  hoursWorked: string;
  /** Proporción 0..1 con 6 decimales, ej. "0.800000". */
  shareRatio: string;
  haberesAmount: string;
  descuentosAmount: string;
  manualAdjustment: string;
  netAmount: string;
}

/** Reparte un total en centavos según pesos enteros positivos (método del mayor resto). */
function allocateCentsByWeights(totalCents: bigint, weights: bigint[]): bigint[] {
  const n = weights.length;
  if (n === 0) return [];
  if (n === 1) return [totalCents];

  const totalWeight = weights.reduce((s, w) => s + w, 0n);
  if (totalWeight <= 0n) {
    const out = Array<bigint>(n).fill(0n);
    out[0] = totalCents;
    return out;
  }

  const neg = totalCents < 0n;
  const absTotal = neg ? -totalCents : totalCents;

  const floors: bigint[] = [];
  const remainders: { idx: number; rem: bigint; weight: bigint }[] = [];
  let sumFloors = 0n;

  for (let i = 0; i < n; i++) {
    const num = absTotal * weights[i];
    const fl = num / totalWeight;
    const rem = num % totalWeight;
    floors.push(fl);
    sumFloors += fl;
    remainders.push({ idx: i, rem, weight: weights[i] });
  }

  const leftover = Number(absTotal - sumFloors);
  remainders.sort((a, b) => {
    if (b.rem !== a.rem) return b.rem > a.rem ? 1 : -1;
    if (b.weight !== a.weight) return b.weight > a.weight ? 1 : -1;
    return a.idx - b.idx;
  });

  for (let k = 0; k < leftover; k++) {
    floors[remainders[k].idx] += 1n;
  }

  return neg ? floors.map((v) => -v) : floors;
}

/** Reparte un importe entre sucursales según sus horas, sin perder centavos. */
export function splitMoneyByHours(total: string, hours: string[]): string[] {
  return allocateCentsByWeights(toHundredths(total), hours.map(toHundredths)).map(formatHundredths);
}

/**
 * Calcula el snapshot `PayrollItemBranchShare[]` garantizando invariantes al centavo:
 * 1) La suma de haberes, descuentos, ajuste y neto entre sucursales = 100% del recibo.
 * 2) En cada sucursal: `haberesAmount - descuentosAmount + manualAdjustment === netAmount`.
 */
export function allocatePayrollBranchShares(params: {
  buckets: BranchHoursBucket[];
  fallbackBranch: { branchId: string | null; branchName: string };
  haberes: string;
  descuentos: string;
  manualAdjustment: string;
  netTotal: string;
}): AllocatedBranchShare[] {
  // Consolidar horas por sucursal (clave branchId ?? branchName)
  const merged = new Map<
    string,
    { branchId: string | null; branchName: string; hundredths: bigint }
  >();
  for (const b of params.buckets) {
    const h = toHundredths(b.hours);
    if (h <= 0n) continue;
    const key = b.branchId ?? `name:${b.branchName}`;
    const prev = merged.get(key);
    if (prev) {
      prev.hundredths += h;
    } else {
      merged.set(key, {
        branchId: b.branchId,
        branchName: b.branchName,
        hundredths: h,
      });
    }
  }

  const list =
    merged.size > 0
      ? [...merged.values()]
      : [
          {
            branchId: params.fallbackBranch.branchId,
            branchName: params.fallbackBranch.branchName,
            hundredths: 0n,
          },
        ];

  const weights = list.map((x) => (x.hundredths > 0n ? x.hundredths : 1n));
  const totalWeight = weights.reduce((s, w) => s + w, 0n);

  const haberesCents = toHundredths(params.haberes);
  const descuentosCents = toHundredths(params.descuentos);
  const manualCents = toHundredths(params.manualAdjustment);

  const allocHaberes = allocateCentsByWeights(haberesCents, weights);
  const allocDescuentos = allocateCentsByWeights(descuentosCents, weights);
  const allocManual = allocateCentsByWeights(manualCents, weights);

  return list.map((entry, i) => {
    const netShareCents = allocHaberes[i] - allocDescuentos[i] + allocManual[i];
    const ratioScaled = divRoundHalfUp(weights[i] * 1_000_000n, totalWeight);
    const ratioInt = ratioScaled / 1_000_000n;
    const ratioDec = (ratioScaled % 1_000_000n).toString().padStart(6, "0");

    return {
      branchId: entry.branchId,
      branchName: entry.branchName,
      hoursWorked: formatHundredths(entry.hundredths),
      shareRatio: `${ratioInt.toString()}.${ratioDec}`,
      haberesAmount: formatHundredths(allocHaberes[i]),
      descuentosAmount: formatHundredths(allocDescuentos[i]),
      manualAdjustment: formatHundredths(allocManual[i]),
      netAmount: formatHundredths(netShareCents),
    };
  });
}
