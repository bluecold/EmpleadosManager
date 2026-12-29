import { Prisma, type ScheduleKind } from "@prisma/client";

import {
  analyzeBranchMonthCoverage,
  buildMonFriWeeklyPattern,
  computeCompensatoryBalance,
  computeHoursFromTimeRange,
  normalizeWeeklyPattern,
  parseHHMM,
  resolveDayFromSchedule,
  resolveEffectiveSchedule,
  type WeeklyPatternMap,
} from "@/domain/schedules";
import { findSwapProblem } from "@/domain/swap";
import { isEmployedOn } from "@/domain/week";
import { formatDate, toDateInputValue } from "@/lib/dates";
import { roundMoney } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { cachedQuery, invalidateCache } from "@/lib/server-cache";
import { assertDatesOpen } from "@/lib/services/period-lock.service";

// ── 1. Plantillas de turnos por sucursal ─────────────────────────────────────

export interface BranchShiftTemplateInput {
  branchId: string;
  name: string;
  startTime: string;
  endTime: string;
  /** Si es null, se calcula automáticamente entre startTime y endTime. */
  hours: string | null;
  daysOfWeek: number[];
}

export async function listBranchShiftTemplates(branchId?: string) {
  const key = `planning:templates:${branchId ?? "all"}`;
  return cachedQuery(
    key,
    ["planning", "branches"],
    () =>
      prisma.branchShiftTemplate.findMany({
        where: branchId ? { branchId } : undefined,
        orderBy: [{ branch: { name: "asc" } }, { startTime: "asc" }],
        include: { branch: { select: { id: true, name: true } } },
      }),
    120_000,
  );
}

export async function createBranchShiftTemplate(input: BranchShiftTemplateInput) {
  const name = input.name.trim();
  if (!name) throw new Error("El nombre de la franja horaria es obligatorio.");
  if (parseHHMM(input.startTime) == null || parseHHMM(input.endTime) == null) {
    throw new Error("Indicá horarios válidos en formato HH:mm (ej. 10:00 a 17:00).");
  }
  const computed = computeHoursFromTimeRange(input.startTime, input.endTime);
  const hoursStr = input.hours ?? computed;
  if (!hoursStr || Number(hoursStr) <= 0 || Number(hoursStr) > 24) {
    throw new Error("La cantidad de horas de la franja debe ser mayor a 0 y hasta 24.");
  }
  const days = [...new Set(input.daysOfWeek.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  if (days.length === 0) {
    throw new Error("Seleccioná al menos un día de la semana para la franja.");
  }

  const saved = await prisma.branchShiftTemplate.upsert({
    where: { branchId_name: { branchId: input.branchId, name } },
    create: {
      branchId: input.branchId,
      name,
      startTime: input.startTime.trim(),
      endTime: input.endTime.trim(),
      hours: hoursStr,
      daysOfWeek: days,
    },
    update: {
      startTime: input.startTime.trim(),
      endTime: input.endTime.trim(),
      hours: hoursStr,
      daysOfWeek: days,
    },
  });
  invalidateCache("planning", "branches");
  return saved;
}

export async function deleteBranchShiftTemplate(id: string) {
  await prisma.branchShiftTemplate.delete({ where: { id } });
  invalidateCache("planning", "branches");
}

export type BranchPresetKind = "office" | "shopping" | "extended_sunday_half";

const BRANCH_PRESETS: Record<
  BranchPresetKind,
  { name: string; startTime: string; endTime: string; hours: string; daysOfWeek: number[] }[]
> = {
  office: [
    { name: "Admin 4 hs", startTime: "09:00", endTime: "13:00", hours: "4.00", daysOfWeek: [1, 2, 3, 4, 5] },
    { name: "Admin 6 hs", startTime: "09:00", endTime: "15:00", hours: "6.00", daysOfWeek: [1, 2, 3, 4, 5] },
    { name: "Admin 8 hs", startTime: "09:00", endTime: "17:00", hours: "8.00", daysOfWeek: [1, 2, 3, 4, 5] },
  ],
  shopping: [
    { name: "Mañana 7 hs", startTime: "10:00", endTime: "17:00", hours: "7.00", daysOfWeek: [0, 1, 2, 3, 4, 5, 6] },
    { name: "Tarde 7 hs", startTime: "15:00", endTime: "22:00", hours: "7.00", daysOfWeek: [0, 1, 2, 3, 4, 5, 6] },
    { name: "Refuerzo 4 hs", startTime: "18:00", endTime: "22:00", hours: "4.00", daysOfWeek: [0, 1, 2, 3, 4, 5, 6] },
  ],
  extended_sunday_half: [
    { name: "Mañana 7 hs", startTime: "08:00", endTime: "15:00", hours: "7.00", daysOfWeek: [1, 2, 3, 4, 5, 6] },
    { name: "Tarde 7 hs", startTime: "15:00", endTime: "22:00", hours: "7.00", daysOfWeek: [1, 2, 3, 4, 5, 6] },
    { name: "Part-time 4 hs", startTime: "17:00", endTime: "21:00", hours: "4.00", daysOfWeek: [1, 2, 3, 4, 5, 6] },
    { name: "Domingo ½ día", startTime: "09:00", endTime: "13:00", hours: "4.00", daysOfWeek: [0] },
  ],
};

export async function applyBranchShiftPreset(branchId: string, preset: BranchPresetKind) {
  const templates = BRANCH_PRESETS[preset];
  if (!templates) throw new Error("Plantilla de sucursal no reconocida.");

  await prisma.$transaction(
    templates.map((t) =>
      prisma.branchShiftTemplate.upsert({
        where: { branchId_name: { branchId, name: t.name } },
        create: { branchId, ...t },
        update: t,
      }),
    ),
  );
  invalidateCache("planning", "branches");
}

// ── 2. Régimen horario por empleado con vigencia histórica ───────────────────

export interface EmployeeScheduleInput {
  employeeId: string;
  effectiveFrom: Date;
  kind: ScheduleKind;
  dailyHours: string;
  shiftLabel: string | null;
  startTime: string | null;
  endTime: string | null;
  restWeekday: number;
  weeklyPattern: WeeklyPatternMap | null;
  notes: string | null;
}

export async function upsertEmployeeWorkSchedule(input: EmployeeScheduleInput) {
  const h = Number(input.dailyHours);
  if (!Number.isFinite(h) || h <= 0 || h > 24) {
    throw new Error("Las horas diarias de referencia deben ser mayores a 0 y hasta 24.");
  }
  if (input.startTime && parseHHMM(input.startTime) == null) {
    throw new Error("La hora de entrada debe tener formato HH:mm.");
  }
  if (input.endTime && parseHHMM(input.endTime) == null) {
    throw new Error("La hora de salida debe tener formato HH:mm.");
  }
  if (!Number.isInteger(input.restWeekday) || input.restWeekday < 0 || input.restWeekday > 6) {
    throw new Error("El día de franco debe estar entre Domingo (0) y Sábado (6).");
  }

  const pattern: Prisma.InputJsonValue | typeof Prisma.DbNull =
    input.kind === "fixed_weekly"
      ? (normalizeWeeklyPattern(input.weeklyPattern, input.dailyHours) as unknown as Prisma.InputJsonValue)
      : Prisma.DbNull;

  const saved = await prisma.$transaction(async (tx) => {
    const row = await tx.employeeWorkSchedule.upsert({
      where: {
        employeeId_effectiveFrom: {
          employeeId: input.employeeId,
          effectiveFrom: input.effectiveFrom,
        },
      },
      create: {
        employeeId: input.employeeId,
        effectiveFrom: input.effectiveFrom,
        kind: input.kind,
        dailyHours: input.dailyHours,
        shiftLabel: input.shiftLabel,
        startTime: input.startTime,
        endTime: input.endTime,
        restWeekday: input.restWeekday,
        weeklyPattern: pattern,
        notes: input.notes,
      },
      update: {
        kind: input.kind,
        dailyHours: input.dailyHours,
        shiftLabel: input.shiftLabel,
        startTime: input.startTime,
        endTime: input.endTime,
        restWeekday: input.restWeekday,
        weeklyPattern: pattern,
        notes: input.notes,
      },
    });

    // Mantiene sincronizados defaultHours y defaultShift con el régimen más reciente.
    const latest = await tx.employeeWorkSchedule.findFirst({
      where: { employeeId: input.employeeId },
      orderBy: { effectiveFrom: "desc" },
    });
    if (latest) {
      await tx.employee.update({
        where: { id: input.employeeId },
        data: {
          defaultHours: latest.dailyHours,
          defaultShift:
            latest.shiftLabel ??
            (latest.startTime && latest.endTime
              ? `${latest.startTime}–${latest.endTime}`
              : null),
        },
      });
    }
    return row;
  });

  invalidateCache("employees", "planning", "attendance");
  return saved;
}

export async function deleteEmployeeWorkSchedule(id: string) {
  await prisma.employeeWorkSchedule.delete({ where: { id } });
  invalidateCache("employees", "planning", "attendance");
}

/** Atajo rápido para crear régimen Lun–Vie de administrativo (4, 6 u 8 hs). */
export async function createQuickAdminSchedule(params: {
  employeeId: string;
  effectiveFrom: Date;
  dailyHours: string;
  startTime?: string;
  notes?: string | null;
}) {
  const start = params.startTime ?? "09:00";
  const pattern = buildMonFriWeeklyPattern(
    params.dailyHours,
    start,
    `Admin ${Number(params.dailyHours)} hs`,
  );
  const monday = pattern["1"];
  return upsertEmployeeWorkSchedule({
    employeeId: params.employeeId,
    effectiveFrom: params.effectiveFrom,
    kind: "fixed_weekly",
    dailyHours: params.dailyHours,
    shiftLabel: monday.shiftLabel ?? null,
    startTime: monday.startTime ?? start,
    endTime: monday.endTime ?? null,
    restWeekday: 0,
    weeklyPattern: pattern,
    notes: params.notes ?? null,
  });
}

// ── 3. Saldo de horas / francos a compensar ─────────────────────────────────

export async function getEmployeeCompensatoryBalance(employeeId: string) {
  const [attendances, adjustments] = await Promise.all([
    prisma.scheduleAttendance.findMany({
      where: {
        employeeId,
        OR: [{ bankedHours: { gt: 0 } }, { status: "compensatory_off" }],
      },
      orderBy: { date: "desc" },
      select: {
        id: true,
        date: true,
        status: true,
        bankedHours: true,
        compensatedHours: true,
        notes: true,
      },
    }),
    prisma.compensatoryAdjustment.findMany({
      where: { employeeId },
      orderBy: { date: "desc" },
    }),
  ]);

  const summary = computeCompensatoryBalance({ attendances, adjustments });
  return { ...summary, attendances, adjustments };
}

export async function getCompensatoryBalancesMap(
  employeeIds: string[],
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (employeeIds.length === 0) return map;

  const [attendances, adjustments] = await Promise.all([
    prisma.scheduleAttendance.findMany({
      where: {
        employeeId: { in: employeeIds },
        OR: [{ bankedHours: { gt: 0 } }, { status: "compensatory_off" }],
      },
      select: {
        employeeId: true,
        status: true,
        bankedHours: true,
        compensatedHours: true,
      },
    }),
    prisma.compensatoryAdjustment.findMany({
      where: { employeeId: { in: employeeIds } },
      select: { employeeId: true, hoursDelta: true },
    }),
  ]);

  for (const id of employeeIds) {
    const empAtt = attendances.filter((a) => a.employeeId === id);
    const empAdj = adjustments.filter((a) => a.employeeId === id);
    const s = computeCompensatoryBalance({
      attendances: empAtt,
      adjustments: empAdj,
    });
    map.set(id, s.balanceHours);
  }
  return map;
}

export async function addCompensatoryAdjustment(params: {
  employeeId: string;
  date: Date;
  hoursDelta: string;
  reason: string;
}) {
  const delta = Number(params.hoursDelta);
  if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 500) {
    throw new Error("Indicá una cantidad de horas distinta de 0 (ej. 7 o -7).");
  }
  const reason = params.reason.trim();
  if (!reason) throw new Error("Indicá el motivo del ajuste de horas a compensar.");

  const row = await prisma.compensatoryAdjustment.create({
    data: {
      employeeId: params.employeeId,
      date: params.date,
      hoursDelta: params.hoursDelta,
      reason,
    },
  });
  invalidateCache("employees", "attendance");
  return row;
}

/** Valor en pesos de una hora del saldo: valor hora, o sueldo / (30 × horas habituales). */
export function compensatoryHourlyRate(emp: {
  payType: "hourly" | "monthly";
  baseRate: { toString(): string };
  defaultHours: { toString(): string } | null;
}): number {
  const base = Number(emp.baseRate.toString());
  return emp.payType === "hourly"
    ? base
    : base / (30 * Number(emp.defaultHours?.toString() ?? "7"));
}

/**
 * Liquida horas acumuladas en el banco pagándolas en pesos a valor hora actual:
 * descuenta del saldo compensatorio y crea un concepto "Otra suma" en Adelantos y bonos.
 */
export async function liquidateCompensatoryHoursToPay(params: {
  employeeId: string;
  hoursToPay: string;
  date: Date;
  paymentMethod: "cash" | "transfer";
}) {
  const hrs = Number(params.hoursToPay);
  if (!Number.isFinite(hrs) || hrs <= 0) {
    throw new Error("Las horas a liquidar deben ser mayores a 0.");
  }
  await assertDatesOpen([params.date]);

  const emp = await prisma.employee.findUnique({
    where: { id: params.employeeId },
    select: { id: true, payType: true, baseRate: true, defaultHours: true },
  });
  if (!emp) throw new Error("El empleado no existe.");

  const current = await getEmployeeCompensatoryBalance(params.employeeId);
  if (hrs > Number(current.balanceHours)) {
    throw new Error(
      `El empleado solo tiene ${current.balanceHours} hs a favor para liquidar.`,
    );
  }

  const amount = roundMoney((hrs * compensatoryHourlyRate(emp)).toFixed(2));
  const periodMonth = params.date.getUTCMonth() + 1;
  const periodYear = params.date.getUTCFullYear();

  await prisma.$transaction([
    prisma.compensatoryAdjustment.create({
      data: {
        employeeId: params.employeeId,
        date: params.date,
        hoursDelta: `-${params.hoursToPay}`,
        reason: `Liquidado en pesos (${params.hoursToPay} hs)`,
      },
    }),
    prisma.advanceBonus.create({
      data: {
        employeeId: params.employeeId,
        periodMonth,
        periodYear,
        type: "other_addition",
        amount,
        date: params.date,
        paymentMethod: params.paymentMethod,
        description: `Pago de ${params.hoursToPay.replace(".", ",")} hs de franco/saldo compensatorio`,
      },
    }),
  ]);

  invalidateCache("employees", "attendance", "advances", "payroll");
}

// ── 4. Planificador mensual multi-sucursal ───────────────────────────────────

export function monthDatesUTC(month: number, year: number): Date[] {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => new Date(Date.UTC(year, month - 1, i + 1)));
}

export async function getMonthlyPlanningContext(month: number, year: number) {
  const dates = monthDatesUTC(month, year);
  const start = dates[0];
  const end = dates[dates.length - 1];

  return cachedQuery(
    `planning:month:${year}-${month}`,
    ["planning", "branches", "employees", "vacations", "holidays"],
    async () => {
      const [branches, employees, plannedShifts, vacations, holidays] = await Promise.all([
        prisma.branch.findMany({
          where: { active: true },
          orderBy: { name: "asc" },
          include: { shiftTemplates: { orderBy: { startTime: "asc" } } },
        }),
        prisma.employee.findMany({
          where: {
            active: true,
            hireDate: { lte: end },
            OR: [{ terminationDate: null }, { terminationDate: { gte: start } }],
          },
          orderBy: [{ role: "asc" }, { fullName: "asc" }],
          include: {
            branch: { select: { id: true, name: true } },
            workSchedules: { orderBy: { effectiveFrom: "desc" } },
          },
        }),
        prisma.plannedShift.findMany({
          where: { date: { gte: start, lte: end } },
          include: {
            branch: { select: { id: true, name: true } },
            employee: { select: { id: true, fullName: true, branchId: true, role: true } },
          },
          orderBy: { date: "asc" },
        }),
        prisma.vacationRecord.findMany({
          where: { startDate: { lte: end }, endDate: { gte: start } },
          select: { employeeId: true, startDate: true, endDate: true },
        }),
        prisma.holiday.findMany({
          where: { date: { gte: start, lte: end } },
          select: { date: true, name: true, multiplier: true },
        }),
      ]);

      const coverageByBranch = Object.fromEntries(
        branches.map((b) => {
          const isOffice = /oficina|central|admin/i.test(b.name);
          const analysis = analyzeBranchMonthCoverage({
            month,
            year,
            branchId: b.id,
            ignoreWeekends: isOffice,
            vacations,
            shifts: plannedShifts.map((s) => ({
              employeeId: s.employeeId,
              employeeName: s.employee.fullName,
              branchId: s.branchId,
              date: s.date,
              status: s.status,
              shiftLabel: s.shiftLabel,
              startTime: s.startTime,
              endTime: s.endTime,
              plannedHours: s.plannedHours,
            })),
          });
          return [b.id, analysis];
        }),
      );

      return {
        dates,
        branches,
        employees,
        plannedShifts,
        vacations,
        holidays,
        coverageByBranch,
      };
    },
    60_000,
  );
}

/**
 * Autocompleta el plan del mes para todos los empleados activos (o de una sucursal)
 * según su Régimen Horario Vigente (o fallback a defaultHours/rol).
 */
export async function generateMonthlyPlanFromSchedules(params: {
  month: number;
  year: number;
  branchId?: string;
  overwriteExisting?: boolean;
  /** Con `overwriteExisting`: reemplaza también las excepciones cargadas a mano. */
  includeManual?: boolean;
}) {
  const dates = monthDatesUTC(params.month, params.year);
  const start = dates[0];
  const end = dates[dates.length - 1];

  const [branches, employees, vacations] = await Promise.all([
    prisma.branch.findMany({
      where: { active: true },
      include: { shiftTemplates: true },
    }),
    prisma.employee.findMany({
      where: {
        active: true,
        ...(params.branchId ? { branchId: params.branchId } : {}),
        hireDate: { lte: end },
        OR: [{ terminationDate: null }, { terminationDate: { gte: start } }],
      },
      include: { workSchedules: { orderBy: { effectiveFrom: "desc" } } },
    }),
    prisma.vacationRecord.findMany({
      where: { startDate: { lte: end }, endDate: { gte: start } },
      select: { employeeId: true, startDate: true, endDate: true },
    }),
  ]);

  const templatesByBranch = new Map(branches.map((b) => [b.id, b.shiftTemplates]));
  const vacationsByEmp = new Map<string, { startDate: Date; endDate: Date }[]>();
  for (const v of vacations) {
    const list = vacationsByEmp.get(v.employeeId) ?? [];
    list.push(v);
    vacationsByEmp.set(v.employeeId, list);
  }

  const rows: Prisma.PlannedShiftCreateManyInput[] = [];
  for (const emp of employees) {
    const branchTemplates = templatesByBranch.get(emp.branchId) ?? [];
    const empVacs = vacationsByEmp.get(emp.id) ?? [];
    const fallbackHours = emp.defaultHours?.toString() ?? (emp.role === "administrativo" ? "6.00" : "7.00");

    for (const date of dates) {
      if (!isEmployedOn(emp, date)) continue;
      if (empVacs.some((v) => date >= v.startDate && date <= v.endDate)) continue;

      const eff = resolveEffectiveSchedule(emp.workSchedules, date);
      const resolved = eff
        ? resolveDayFromSchedule(eff, date, branchTemplates)
        : emp.role === "administrativo"
          ? resolveDayFromSchedule(
              {
                effectiveFrom: emp.hireDate,
                kind: "fixed_weekly",
                dailyHours: fallbackHours,
                shiftLabel: emp.defaultShift ?? "Administración",
                startTime: "09:00",
                endTime: null,
                restWeekday: 0,
                weeklyPattern: buildMonFriWeeklyPattern(
                  fallbackHours,
                  "09:00",
                  emp.defaultShift ?? "Administración",
                ),
              },
              date,
              branchTemplates,
            )
          : resolveDayFromSchedule(
              {
                effectiveFrom: emp.hireDate,
                kind: "rotating_6x1",
                dailyHours: fallbackHours,
                shiftLabel: emp.defaultShift ?? "Mañana",
                startTime: null,
                endTime: null,
                restWeekday: 0,
                weeklyPattern: null,
              },
              date,
              branchTemplates,
            );

      rows.push({
        employeeId: emp.id,
        branchId: emp.branchId,
        date,
        status: resolved.status,
        shiftLabel: resolved.shiftLabel,
        startTime: resolved.startTime,
        endTime: resolved.endTime,
        plannedHours: resolved.plannedHours,
      });
    }
  }

  let created = 0;
  await prisma.$transaction(async (tx) => {
    if (params.overwriteExisting) {
      await tx.plannedShift.deleteMany({
        where: {
          date: { gte: start, lte: end },
          ...(params.includeManual ? {} : { manual: false }),
          ...(params.branchId ? { employee: { branchId: params.branchId } } : {}),
        },
      });
    }
    if (rows.length > 0) {
      const res = await tx.plannedShift.createMany({
        data: rows,
        skipDuplicates: true,
      });
      created = res.count;
    }
  });

  invalidateCache("planning", "attendance");
  return { created };
}

/**
 * Asigna el turno y el franco semanal de un vendedor 6×1 para todo el mes
 * (ej. Turno Mañana 10–17 en Shopping 1 con Franco Miércoles para cubrir todos los domingos).
 */
export async function assignEmployeeMonthRotation(params: {
  month: number;
  year: number;
  employeeId: string;
  branchId: string;
  shiftLabel: string | null;
  startTime: string | null;
  endTime: string | null;
  dailyHours: string;
  restWeekday: number;
  /** Reemplaza también las excepciones cargadas a mano. */
  includeManual?: boolean;
}) {
  const h = Number(params.dailyHours);
  if (!Number.isFinite(h) || h <= 0 || h > 24) {
    throw new Error("Las horas por jornada deben estar entre 0 y 24.");
  }
  if (!Number.isInteger(params.restWeekday) || params.restWeekday < 0 || params.restWeekday > 6) {
    throw new Error("El día de franco debe estar entre Domingo y Sábado.");
  }

  const dates = monthDatesUTC(params.month, params.year);
  const start = dates[0];
  const end = dates[dates.length - 1];

  const [emp, branch, vacations] = await Promise.all([
    prisma.employee.findUnique({ where: { id: params.employeeId } }),
    prisma.branch.findUnique({
      where: { id: params.branchId },
      include: { shiftTemplates: true },
    }),
    prisma.vacationRecord.findMany({
      where: {
        employeeId: params.employeeId,
        startDate: { lte: end },
        endDate: { gte: start },
      },
    }),
  ]);
  if (!emp) throw new Error("El empleado seleccionado no existe.");
  if (!branch) throw new Error("La sucursal seleccionada no existe.");

  const rows: Prisma.PlannedShiftCreateManyInput[] = [];
  for (const date of dates) {
    if (!isEmployedOn(emp, date)) continue;
    if (vacations.some((v) => date >= v.startDate && date <= v.endDate)) continue;

    const resolved = resolveDayFromSchedule(
      {
        effectiveFrom: start,
        kind: "rotating_6x1",
        dailyHours: params.dailyHours,
        shiftLabel: params.shiftLabel,
        startTime: params.startTime,
        endTime: params.endTime,
        restWeekday: params.restWeekday,
        weeklyPattern: null,
      },
      date,
      branch.shiftTemplates,
    );

    rows.push({
      employeeId: emp.id,
      branchId: branch.id,
      date,
      status: resolved.status,
      shiftLabel: resolved.shiftLabel,
      startTime: resolved.startTime,
      endTime: resolved.endTime,
      plannedHours: resolved.plannedHours,
    });
  }

  const daysPlanned = await prisma.$transaction(async (tx) => {
    await tx.plannedShift.deleteMany({
      where: {
        employeeId: emp.id,
        date: { gte: start, lte: end },
        ...(params.includeManual ? {} : { manual: false }),
      },
    });
    const res = await tx.plannedShift.createMany({ data: rows, skipDuplicates: true });
    return res.count;
  });

  invalidateCache("planning", "attendance");
  return { daysPlanned, keptManual: rows.length - daysPlanned };
}

/** Copia el patrón semanal de cada empleado desde el mes anterior (respetando días de la semana). */
export async function copyPreviousMonthPlan(params: {
  month: number;
  year: number;
  overwriteExisting?: boolean;
}) {
  const prevDate = new Date(Date.UTC(params.year, params.month - 2, 1));
  const prevMonth = prevDate.getUTCMonth() + 1;
  const prevYear = prevDate.getUTCFullYear();
  const prevDates = monthDatesUTC(prevMonth, prevYear);

  const prevShifts = await prisma.plannedShift.findMany({
    where: {
      date: { gte: prevDates[0], lte: prevDates[prevDates.length - 1] },
    },
    // Primero la rutina: una excepción solo se usa si no hay otro dato de ese día.
    orderBy: [{ manual: "asc" }, { date: "desc" }],
  });
  if (prevShifts.length === 0) {
    throw new Error("El mes anterior no tiene planificación cargada para copiar.");
  }

  // Por cada empleado y día de semana (0..6), toma la última configuración del mes anterior.
  const byEmpWeekday = new Map<string, (typeof prevShifts)[number]>();
  for (const s of prevShifts) {
    const key = `${s.employeeId}|${s.date.getUTCDay()}`;
    if (!byEmpWeekday.has(key)) byEmpWeekday.set(key, s);
  }

  const dates = monthDatesUTC(params.month, params.year);
  const start = dates[0];
  const end = dates[dates.length - 1];

  const [employees, vacations] = await Promise.all([
    prisma.employee.findMany({
      where: {
        active: true,
        hireDate: { lte: end },
        OR: [{ terminationDate: null }, { terminationDate: { gte: start } }],
      },
    }),
    prisma.vacationRecord.findMany({
      where: { startDate: { lte: end }, endDate: { gte: start } },
    }),
  ]);

  const rows: Prisma.PlannedShiftCreateManyInput[] = [];
  for (const emp of employees) {
    const empVacs = vacations.filter((v) => v.employeeId === emp.id);
    for (const date of dates) {
      if (!isEmployedOn(emp, date)) continue;
      if (empVacs.some((v) => date >= v.startDate && date <= v.endDate)) continue;
      const sample = byEmpWeekday.get(`${emp.id}|${date.getUTCDay()}`);
      if (!sample) continue;
      rows.push({
        employeeId: emp.id,
        branchId: sample.branchId,
        date,
        status: sample.status,
        shiftLabel: sample.shiftLabel,
        startTime: sample.startTime,
        endTime: sample.endTime,
        plannedHours: sample.plannedHours,
      });
    }
  }

  let created = 0;
  await prisma.$transaction(async (tx) => {
    if (params.overwriteExisting) {
      await tx.plannedShift.deleteMany({
        where: { date: { gte: start, lte: end }, manual: false },
      });
    }
    if (rows.length > 0) {
      const res = await tx.plannedShift.createMany({
        data: rows,
        skipDuplicates: true,
      });
      created = res.count;
    }
  });

  invalidateCache("planning", "attendance");
  return { created };
}

/** Edita o crea una celda puntual del plan mensual (incluye mover un vendedor a otra sucursal ese día). */
export async function upsertPlannedShiftCell(params: {
  employeeId: string;
  branchId: string;
  date: Date;
  status: "work" | "day_off";
  shiftLabel: string | null;
  startTime: string | null;
  endTime: string | null;
  plannedHours: string | null;
  notes: string | null;
}) {
  const emp = await prisma.employee.findUnique({ where: { id: params.employeeId } });
  if (!emp) throw new Error("El empleado no existe.");
  if (!isEmployedOn(emp, params.date)) {
    throw new Error(`El empleado no estaba activo el ${formatDate(params.date)}.`);
  }

  const isWork = params.status === "work";
  let hours = "0.00";
  if (isWork) {
    const computed =
      params.startTime && params.endTime
        ? computeHoursFromTimeRange(params.startTime, params.endTime)
        : null;
    const rawH = params.plannedHours ?? computed ?? emp.defaultHours?.toString() ?? "7.00";
    if (!rawH || Number(rawH) <= 0 || Number(rawH) > 24) {
      throw new Error("Indicá una cantidad de horas válida para el turno planificado.");
    }
    hours = rawH;
  }

  const saved = await prisma.plannedShift.upsert({
    where: { employeeId_date: { employeeId: params.employeeId, date: params.date } },
    create: {
      employeeId: params.employeeId,
      branchId: params.branchId,
      date: params.date,
      status: params.status,
      shiftLabel: isWork ? params.shiftLabel : null,
      startTime: isWork ? params.startTime : null,
      endTime: isWork ? params.endTime : null,
      plannedHours: hours,
      manual: true,
      notes: params.notes,
    },
    update: {
      branchId: params.branchId,
      status: params.status,
      shiftLabel: isWork ? params.shiftLabel : null,
      startTime: isWork ? params.startTime : null,
      endTime: isWork ? params.endTime : null,
      plannedHours: hours,
      manual: true,
      notes: params.notes,
    },
  });

  invalidateCache("planning", "attendance");
  return saved;
}

// ── 5. Trueque / Cambio de franco entre dos compañeros ──────────────────────

/**
 * Intercambia los francos de dos empleados:
 * - En `dateA` (donde originalmente A tenía franco y B trabajaba): A pasa a trabajar cubriendo a B, y B queda de franco.
 * - En `dateB` (donde originalmente B tenía franco y A trabajaba): B pasa a trabajar cubriendo a A, y A queda de franco.
 * Actualiza tanto la planificación mensual como la asistencia (si `syncAttendance` es true).
 */
export async function swapEmployeeRestDays(params: {
  employeeAId: string;
  dateA: Date;
  employeeBId: string;
  dateB: Date;
  branchId?: string;
  syncAttendance?: boolean;
  /** Encargado: solo empleados y turnos de esta sucursal. */
  restrictToBranchId?: string;
}) {
  if (params.employeeAId === params.employeeBId) {
    throw new Error("Elegí dos empleados distintos para intercambiar el franco.");
  }
  if (params.syncAttendance) await assertDatesOpen([params.dateA, params.dateB]);

  const [empA, empB] = await Promise.all([
    prisma.employee.findUnique({
      where: { id: params.employeeAId },
      include: { workSchedules: true },
    }),
    prisma.employee.findUnique({
      where: { id: params.employeeBId },
      include: { workSchedules: true },
    }),
  ]);
  if (!empA || !empB) throw new Error("Uno de los empleados seleccionados no existe.");

  const [planA_onA, planB_onA, planA_onB, planB_onB] = await Promise.all([
    prisma.plannedShift.findUnique({
      where: { employeeId_date: { employeeId: empA.id, date: params.dateA } },
    }),
    prisma.plannedShift.findUnique({
      where: { employeeId_date: { employeeId: empB.id, date: params.dateA } },
    }),
    prisma.plannedShift.findUnique({
      where: { employeeId_date: { employeeId: empA.id, date: params.dateB } },
    }),
    prisma.plannedShift.findUnique({
      where: { employeeId_date: { employeeId: empB.id, date: params.dateB } },
    }),
  ]);

  const swapDates = [params.dateA, params.dateB];
  const swapEmployeeIds = [empA.id, empB.id];
  const [attendances, vacations] = await Promise.all([
    prisma.scheduleAttendance.findMany({
      where: { employeeId: { in: swapEmployeeIds }, date: { in: swapDates } },
      select: { employeeId: true, date: true, status: true, branchId: true },
    }),
    prisma.vacationRecord.findMany({
      where: {
        employeeId: { in: swapEmployeeIds },
        OR: swapDates.map((d) => ({ startDate: { lte: d }, endDate: { gte: d } })),
      },
      select: { employeeId: true, startDate: true, endDate: true },
    }),
  ]);

  const plans = [planA_onA, planB_onA, planA_onB, planB_onB];
  if (params.restrictToBranchId) {
    const own = params.restrictToBranchId;
    for (const emp of [empA, empB]) {
      const plannedHere = plans.some((p) => p?.employeeId === emp.id && p.branchId === own);
      if (emp.branchId !== own && !plannedHere) {
        throw new Error(`${emp.fullName} no pertenece a tu sucursal ni tiene turnos en ella.`);
      }
    }
    if ([...plans, ...attendances].some((r) => r && r.branchId !== own)) {
      throw new Error(
        "Uno de esos días corresponde a otra sucursal. Pedile el cambio al administrador.",
      );
    }
  }

  const personOn = (emp: typeof empA, plan: typeof planA_onA, date: Date) => {
    if (!isEmployedOn(emp, date)) {
      throw new Error(`${emp.fullName} no estaba en relación laboral el ${formatDate(date)}.`);
    }
    if (
      vacations.some(
        (v) => v.employeeId === emp.id && date >= v.startDate && date <= v.endDate,
      )
    ) {
      throw new Error(`${emp.fullName} está de vacaciones el ${formatDate(date)}.`);
    }
    const schedule = resolveEffectiveSchedule(emp.workSchedules, date);
    return {
      name: emp.fullName,
      planned:
        plan?.status ?? (schedule ? resolveDayFromSchedule(schedule, date).status : null),
      attendance:
        attendances.find(
          (a) => a.employeeId === emp.id && a.date.getTime() === date.getTime(),
        )?.status ?? null,
    };
  };
  const problem =
    findSwapProblem({
      dateLabel: formatDate(params.dateA),
      covering: personOn(empA, planA_onA, params.dateA),
      resting: personOn(empB, planB_onA, params.dateA),
    }) ??
    (params.dateA.getTime() === params.dateB.getTime()
      ? null
      : findSwapProblem({
          dateLabel: formatDate(params.dateB),
          covering: personOn(empB, planB_onB, params.dateB),
          resting: personOn(empA, planA_onB, params.dateB),
        }));
  if (problem) throw new Error(problem);

  const branchOnA = planB_onA?.branchId ?? params.branchId ?? empB.branchId;
  const hoursOnA =
    planB_onA && Number(planB_onA.plannedHours) > 0
      ? planB_onA.plannedHours.toString()
      : (empA.defaultHours?.toString() ?? "7.00");
  const shiftOnA = planB_onA?.shiftLabel ?? empB.defaultShift ?? "Cobertura";
  const startOnA = planB_onA?.startTime ?? null;
  const endOnA = planB_onA?.endTime ?? null;

  const branchOnB = planA_onB?.branchId ?? params.branchId ?? empA.branchId;
  const hoursOnB =
    planA_onB && Number(planA_onB.plannedHours) > 0
      ? planA_onB.plannedHours.toString()
      : (empB.defaultHours?.toString() ?? "7.00");
  const shiftOnB = planA_onB?.shiftLabel ?? empA.defaultShift ?? "Cobertura";
  const startOnB = planA_onB?.startTime ?? null;
  const endOnB = planA_onB?.endTime ?? null;

  const noteForA = `Cambio de franco con ${empB.fullName} (${formatDate(params.dateA)} ↔ ${formatDate(params.dateB)})`;
  const noteForB = `Cambio de franco con ${empA.fullName} (${formatDate(params.dateA)} ↔ ${formatDate(params.dateB)})`;

  const sameDay = toDateInputValue(params.dateA) === toDateInputValue(params.dateB);

  await prisma.$transaction(async (tx) => {
    // En dateA: A trabaja, B tiene franco
    await tx.plannedShift.upsert({
      where: { employeeId_date: { employeeId: empA.id, date: params.dateA } },
      create: {
        employeeId: empA.id,
        branchId: branchOnA,
        date: params.dateA,
        status: "work",
        shiftLabel: shiftOnA,
        startTime: startOnA,
        endTime: endOnA,
        plannedHours: hoursOnA,
        manual: true,
        notes: noteForA,
      },
      update: {
        branchId: branchOnA,
        status: "work",
        shiftLabel: shiftOnA,
        startTime: startOnA,
        endTime: endOnA,
        plannedHours: hoursOnA,
        manual: true,
        notes: noteForA,
      },
    });
    await tx.plannedShift.upsert({
      where: { employeeId_date: { employeeId: empB.id, date: params.dateA } },
      create: {
        employeeId: empB.id,
        branchId: branchOnA,
        date: params.dateA,
        status: "day_off",
        plannedHours: "0.00",
        manual: true,
        notes: noteForB,
      },
      update: {
        status: "day_off",
        shiftLabel: null,
        startTime: null,
        endTime: null,
        plannedHours: "0.00",
        manual: true,
        notes: noteForB,
      },
    });

    if (!sameDay) {
      // En dateB: B trabaja, A tiene franco
      await tx.plannedShift.upsert({
        where: { employeeId_date: { employeeId: empB.id, date: params.dateB } },
        create: {
          employeeId: empB.id,
          branchId: branchOnB,
          date: params.dateB,
          status: "work",
          shiftLabel: shiftOnB,
          startTime: startOnB,
          endTime: endOnB,
          plannedHours: hoursOnB,
          manual: true,
          notes: noteForB,
        },
        update: {
          branchId: branchOnB,
          status: "work",
          shiftLabel: shiftOnB,
          startTime: startOnB,
          endTime: endOnB,
          plannedHours: hoursOnB,
          manual: true,
          notes: noteForB,
        },
      });
      await tx.plannedShift.upsert({
        where: { employeeId_date: { employeeId: empA.id, date: params.dateB } },
        create: {
          employeeId: empA.id,
          branchId: branchOnB,
          date: params.dateB,
          status: "day_off",
          plannedHours: "0.00",
          manual: true,
          notes: noteForA,
        },
        update: {
          status: "day_off",
          shiftLabel: null,
          startTime: null,
          endTime: null,
          plannedHours: "0.00",
          manual: true,
          notes: noteForA,
        },
      });
    }

    if (params.syncAttendance) {
      await tx.scheduleAttendance.upsert({
        where: { employeeId_date: { employeeId: empA.id, date: params.dateA } },
        create: {
          employeeId: empA.id,
          branchId: branchOnA,
          date: params.dateA,
          status: "worked",
          shiftLabel: shiftOnA,
          startTime: startOnA,
          endTime: endOnA,
          hoursWorked: hoursOnA,
          swappedWithId: empB.id,
          notes: noteForA,
        },
        update: {
          branchId: branchOnA,
          status: "worked",
          shiftLabel: shiftOnA,
          startTime: startOnA,
          endTime: endOnA,
          hoursWorked: hoursOnA,
          swappedWithId: empB.id,
          notes: noteForA,
        },
      });
      await tx.scheduleAttendance.upsert({
        where: { employeeId_date: { employeeId: empB.id, date: params.dateA } },
        create: {
          employeeId: empB.id,
          branchId: branchOnA,
          date: params.dateA,
          status: "day_off",
          swappedWithId: empA.id,
          notes: noteForB,
        },
        update: {
          status: "day_off",
          hoursWorked: null,
          bankedHours: "0.00",
          compensatedHours: "0.00",
          swappedWithId: empA.id,
          notes: noteForB,
        },
      });

      if (!sameDay) {
        await tx.scheduleAttendance.upsert({
          where: { employeeId_date: { employeeId: empB.id, date: params.dateB } },
          create: {
            employeeId: empB.id,
            branchId: branchOnB,
            date: params.dateB,
            status: "worked",
            shiftLabel: shiftOnB,
            startTime: startOnB,
            endTime: endOnB,
            hoursWorked: hoursOnB,
            swappedWithId: empA.id,
            notes: noteForB,
          },
          update: {
            branchId: branchOnB,
            status: "worked",
            shiftLabel: shiftOnB,
            startTime: startOnB,
            endTime: endOnB,
            hoursWorked: hoursOnB,
            swappedWithId: empA.id,
            notes: noteForB,
          },
        });
        await tx.scheduleAttendance.upsert({
          where: { employeeId_date: { employeeId: empA.id, date: params.dateB } },
          create: {
            employeeId: empA.id,
            branchId: branchOnB,
            date: params.dateB,
            status: "day_off",
            swappedWithId: empB.id,
            notes: noteForA,
          },
          update: {
            status: "day_off",
            hoursWorked: null,
            bankedHours: "0.00",
            compensatedHours: "0.00",
            swappedWithId: empB.id,
            notes: noteForA,
          },
        });
      }
    }
  });

  invalidateCache("planning", "attendance");
}
