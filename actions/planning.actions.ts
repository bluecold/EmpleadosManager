"use server";

import type { ScheduleKind } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { WeeklyPatternMap } from "@/domain/schedules";
import { startOfWeekMonday } from "@/domain/week";
import { errorState, formString, type ActionState } from "@/lib/action-utils";
import {
  assertBranchScope,
  requireAdmin,
  requireAttendanceAccess,
} from "@/lib/auth-guard";
import { parseDateInput, toDateInputValue, todayDbDate } from "@/lib/dates";
import {
  addCompensatoryAdjustment,
  applyBranchShiftPreset,
  assignEmployeeMonthRotation,
  copyPreviousMonthPlan,
  createBranchShiftTemplate,
  deleteBranchShiftTemplate,
  deleteEmployeeWorkSchedule,
  generateMonthlyPlanFromSchedules,
  liquidateCompensatoryHoursToPay,
  swapEmployeeRestDays,
  upsertEmployeeWorkSchedule,
  upsertPlannedShiftCell,
  type BranchPresetKind,
} from "@/lib/services/planning.service";
import { parseArAmount } from "@/lib/validation";

// ── 1. Franjas horarias por sucursal ─────────────────────────────────────────

export async function createShiftTemplateAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireAdmin();
    const branchId = formString(formData, "branchId");
    const name = formString(formData, "name");
    const startTime = formString(formData, "startTime");
    const endTime = formString(formData, "endTime");
    const hoursRaw = formString(formData, "hours").trim();
    const hours = hoursRaw ? parseArAmount(hoursRaw) : null;
    if (hoursRaw && hours == null) {
      throw new Error("Las horas de la franja no son válidas (ej. 7 o 4,5).");
    }
    const daysOfWeek = formData
      .getAll("daysOfWeek")
      .map((v) => Number(v))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);

    await createBranchShiftTemplate({
      branchId,
      name,
      startTime,
      endTime,
      hours,
      daysOfWeek,
    });
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/branches");
  revalidatePath("/planning");
  redirect("/branches?saved=Franja+horaria+guardada");
}

export async function applyBranchPresetAction(
  branchId: string,
  preset: BranchPresetKind,
  formData: FormData,
) {
  void formData;
  try {
    await requireAdmin();
    await applyBranchShiftPreset(branchId, preset);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo cargar la plantilla.";
    redirect(`/branches?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/branches");
  revalidatePath("/planning");
  redirect("/branches?saved=Plantilla+de+turnos+cargada");
}

export async function deleteShiftTemplateAction(id: string, formData: FormData) {
  void formData;
  try {
    await requireAdmin();
    await deleteBranchShiftTemplate(id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo eliminar la franja.";
    redirect(`/branches?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/branches");
  revalidatePath("/planning");
  redirect("/branches?saved=Franja+eliminada");
}

// ── 2. Régimen horario por empleado ──────────────────────────────────────────

export async function upsertWorkScheduleAction(
  employeeId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireAdmin();
    const effectiveFrom =
      parseDateInput(formString(formData, "effectiveFrom")) ?? todayDbDate();
    const kind = (formString(formData, "kind") || "rotating_6x1") as ScheduleKind;
    if (kind !== "fixed_weekly" && kind !== "rotating_6x1") {
      throw new Error("Tipo de régimen horario inválido.");
    }
    const dailyHours = parseArAmount(formString(formData, "dailyHours") || "7");
    if (!dailyHours) throw new Error("Indicá las horas diarias (ej. 4, 6, 7 u 8).");

    const shiftLabel = formString(formData, "shiftLabel").trim() || null;
    const startTime = formString(formData, "startTime").trim() || null;
    const endTime = formString(formData, "endTime").trim() || null;
    const restWeekday = Number(formString(formData, "restWeekday") || "0");
    const notes = formString(formData, "notes").trim() || null;

    let weeklyPattern: WeeklyPatternMap | null = null;
    if (kind === "fixed_weekly") {
      weeklyPattern = {};
      for (let d = 0; d <= 6; d++) {
        const work = formData.get(`day_${d}_work`) === "on";
        const dayHoursRaw = formString(formData, `day_${d}_hours`).trim();
        const dayHours = dayHoursRaw ? (parseArAmount(dayHoursRaw) ?? "0.00") : dailyHours;
        const dayStart = formString(formData, `day_${d}_start`).trim() || null;
        const dayEnd = formString(formData, `day_${d}_end`).trim() || null;
        weeklyPattern[String(d)] = {
          work,
          hours: work ? dayHours : "0.00",
          startTime: work ? dayStart : null,
          endTime: work ? dayEnd : null,
          shiftLabel: work ? shiftLabel : null,
        };
      }
    }

    await upsertEmployeeWorkSchedule({
      employeeId,
      effectiveFrom,
      kind,
      dailyHours,
      shiftLabel,
      startTime,
      endTime,
      restWeekday,
      weeklyPattern,
      notes,
    });
  } catch (e) {
    return errorState(e);
  }
  revalidatePath(`/employees/${employeeId}`);
  revalidatePath("/planning");
  revalidatePath("/attendance");
  redirect(`/employees/${employeeId}?saved=R%C3%A9gimen+horario+guardado`);
}

export async function deleteWorkScheduleAction(
  employeeId: string,
  scheduleId: string,
  formData: FormData,
) {
  void formData;
  try {
    await requireAdmin();
    await deleteEmployeeWorkSchedule(scheduleId);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo eliminar el régimen.";
    redirect(`/employees/${employeeId}?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath(`/employees/${employeeId}`);
  revalidatePath("/planning");
  redirect(`/employees/${employeeId}?saved=R%C3%A9gimen+eliminado`);
}

// ── 3. Saldo de horas / francos a compensar ─────────────────────────────────

export async function addCompensatoryAdjustmentAction(
  employeeId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireAdmin();
    const rawDelta = formString(formData, "hoursDelta").trim();
    const isNeg = rawDelta.startsWith("-");
    const parsedAbs = parseArAmount(isNeg ? rawDelta.slice(1) : rawDelta);
    if (!parsedAbs) {
      throw new Error("Indicá una cantidad de horas válida (ej. 7 o -3,5).");
    }
    const hoursDelta = isNeg ? `-${parsedAbs}` : parsedAbs;
    const date = parseDateInput(formString(formData, "date")) ?? todayDbDate();
    const reason = formString(formData, "reason");
    await addCompensatoryAdjustment({ employeeId, date, hoursDelta, reason });
  } catch (e) {
    return errorState(e);
  }
  revalidatePath(`/employees/${employeeId}`);
  revalidatePath("/attendance");
  redirect(`/employees/${employeeId}?saved=Saldo+a+compensar+actualizado`);
}

export async function liquidateCompensatoryAction(
  employeeId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireAdmin();
    const hoursToPay = parseArAmount(formString(formData, "hoursToPay"));
    if (!hoursToPay) throw new Error("Indicá las horas a liquidar en pesos.");
    const date = parseDateInput(formString(formData, "date")) ?? todayDbDate();
    const pm = formString(formData, "paymentMethod") === "cash" ? "cash" : "transfer";
    await liquidateCompensatoryHoursToPay({
      employeeId,
      hoursToPay,
      date,
      paymentMethod: pm,
    });
  } catch (e) {
    return errorState(e);
  }
  revalidatePath(`/employees/${employeeId}`);
  revalidatePath("/advances");
  redirect(
    `/employees/${employeeId}?saved=Horas+compensatorias+enviadas+a+liquidaci%C3%B3n`,
  );
}

// ── 4. Planificador mensual multi-sucursal ───────────────────────────────────

function planningUrl(month: number, year: number, branchId?: string) {
  const b = branchId ? `&branch=${encodeURIComponent(branchId)}` : "";
  return `/planning?month=${month}&year=${year}${b}`;
}

export async function generateMonthlyPlanAction(formData: FormData) {
  const month = Number(formString(formData, "month"));
  const year = Number(formString(formData, "year"));
  const branchFilter = formString(formData, "branchFilter") || undefined;
  const overwrite = formData.get("overwrite") === "on";
  let created = 0;
  try {
    await requireAdmin();
    const res = await generateMonthlyPlanFromSchedules({
      month,
      year,
      branchId: branchFilter,
      overwriteExisting: overwrite,
    });
    created = res.created;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo generar el plan.";
    redirect(`${planningUrl(month, year, branchFilter)}&error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/planning");
  revalidatePath("/attendance");
  redirect(
    `${planningUrl(month, year, branchFilter)}&saved=${encodeURIComponent(`Plan autocompletado (${created} turnos asignados)`)}`,
  );
}

export async function copyPreviousMonthPlanAction(formData: FormData) {
  const month = Number(formString(formData, "month"));
  const year = Number(formString(formData, "year"));
  const branchFilter = formString(formData, "branchFilter") || undefined;
  const overwrite = formData.get("overwrite") === "on";
  let created = 0;
  try {
    await requireAdmin();
    const res = await copyPreviousMonthPlan({
      month,
      year,
      overwriteExisting: overwrite,
    });
    created = res.created;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo copiar el mes anterior.";
    redirect(`${planningUrl(month, year, branchFilter)}&error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/planning");
  revalidatePath("/attendance");
  redirect(
    `${planningUrl(month, year, branchFilter)}&saved=${encodeURIComponent(`Mes anterior copiado (${created} turnos creados)`)}`,
  );
}

export async function assignMonthRotationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const month = Number(formString(formData, "month"));
  const year = Number(formString(formData, "year"));
  const branchFilter = formString(formData, "branchFilter") || undefined;
  try {
    await requireAdmin();
    const employeeId = formString(formData, "employeeId");
    const branchId = formString(formData, "branchId");
    const shiftLabel = formString(formData, "shiftLabel").trim() || null;
    const startTime = formString(formData, "startTime").trim() || null;
    const endTime = formString(formData, "endTime").trim() || null;
    const dailyHours = parseArAmount(formString(formData, "dailyHours") || "7");
    if (!dailyHours) throw new Error("Indicá las horas diarias (ej. 7 o 4).");
    const restWeekday = Number(formString(formData, "restWeekday") || "0");

    await assignEmployeeMonthRotation({
      month,
      year,
      employeeId,
      branchId,
      shiftLabel,
      startTime,
      endTime,
      dailyHours,
      restWeekday,
    });
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/planning");
  revalidatePath("/attendance");
  redirect(
    `${planningUrl(month, year, branchFilter)}&saved=Rotaci%C3%B3n+mensual+aplicada`,
  );
}

export async function upsertPlannedCellAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const month = Number(formString(formData, "month"));
  const year = Number(formString(formData, "year"));
  const branchFilter = formString(formData, "branchFilter") || undefined;
  try {
    await requireAdmin();
    const employeeId = formString(formData, "employeeId");
    const branchId = formString(formData, "branchId");
    const date = parseDateInput(formString(formData, "date"));
    if (!date) throw new Error("La fecha seleccionada no es válida.");
    const status = formString(formData, "status") === "day_off" ? "day_off" : "work";
    const shiftLabel = formString(formData, "shiftLabel").trim() || null;
    const startTime = formString(formData, "startTime").trim() || null;
    const endTime = formString(formData, "endTime").trim() || null;
    const hoursRaw = formString(formData, "plannedHours").trim();
    const plannedHours = hoursRaw ? parseArAmount(hoursRaw) : null;
    if (hoursRaw && plannedHours == null) {
      throw new Error("Las horas planificadas no son válidas.");
    }
    const notes = formString(formData, "notes").trim() || null;

    await upsertPlannedShiftCell({
      employeeId,
      branchId,
      date,
      status,
      shiftLabel,
      startTime,
      endTime,
      plannedHours,
      notes,
    });
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/planning");
  revalidatePath("/attendance");
  redirect(`${planningUrl(month, year, branchFilter)}&saved=Turno+actualizado`);
}

// ── 5. Trueque de francos (desde Asistencia o desde Planificación) ───────────

export async function swapRestDaysAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const returnTo = formString(formData, "returnTo") || "attendance";
  const branchId = formString(formData, "branchId");
  const weekRaw = formString(formData, "weekStart");
  const month = Number(formString(formData, "month") || "0");
  const year = Number(formString(formData, "year") || "0");

  try {
    const ctx = await requireAttendanceAccess();
    const isManager = ctx.role === "branch_manager";
    if (isManager) assertBranchScope(ctx, branchId);

    const employeeAId = formString(formData, "employeeAId");
    const employeeBId = formString(formData, "employeeBId");
    const dateA = parseDateInput(formString(formData, "dateA"));
    const dateB = parseDateInput(formString(formData, "dateB"));
    if (!dateA || !dateB) throw new Error("Seleccioná ambas fechas del cambio de franco.");

    const syncAttendance = formData.get("syncAttendance") === "on";
    await swapEmployeeRestDays({
      employeeAId,
      dateA,
      employeeBId,
      dateB,
      branchId: branchId || undefined,
      syncAttendance,
      restrictToBranchId: isManager ? branchId : undefined,
    });
  } catch (e) {
    return errorState(e);
  }

  revalidatePath("/planning");
  revalidatePath("/attendance");

  if (returnTo === "planning" && month > 0 && year > 0) {
    redirect(
      `${planningUrl(month, year, branchId || undefined)}&saved=Cambio+de+franco+aplicado`,
    );
  }
  const weekStart = startOfWeekMonday(parseDateInput(weekRaw) ?? todayDbDate());
  redirect(
    `/attendance?branch=${encodeURIComponent(branchId)}&week=${toDateInputValue(weekStart)}&saved=Cambio+de+franco+aplicado`,
  );
}
