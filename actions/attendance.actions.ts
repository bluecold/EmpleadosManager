"use server";

import type { AttendanceStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { startOfWeekMonday } from "@/domain/week";
import { errorState, formString, type ActionState } from "@/lib/action-utils";
import {
  assertBranchScope,
  requireAttendanceAccess,
} from "@/lib/auth-guard";
import { parseDateInput, toDateInputValue, todayDbDate } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import {
  deleteAttendance,
  getAttendance,
  markNormalAttendanceForDay,
  markNormalAttendanceForWeek,
  saveAttendance,
  type MarkNormalResult,
} from "@/lib/services/attendance.service";
import { assertDatesOpen } from "@/lib/services/period-lock.service";
import {
  removeAttendanceAttachment,
  uploadAttendanceAttachment,
} from "@/lib/services/storage.service";
import { parseArAmount, parseNonNegativeInt } from "@/lib/validation";

const STATUSES: AttendanceStatus[] = [
  "worked",
  "day_off",
  "compensatory_off",
  "absent_unjustified",
  "absent_justified",
];

function gridUrl(branchId: string, weekStart: Date): string {
  return `/attendance?branch=${encodeURIComponent(branchId)}&week=${toDateInputValue(weekStart)}`;
}

function contextFrom(formData: FormData): { branchId: string; weekStart: Date } {
  const branchId = formString(formData, "branchId");
  const rawWeek = formString(formData, "weekStart");
  const parsed = parseDateInput(rawWeek);
  return { branchId, weekStart: startOfWeekMonday(parsed ?? todayDbDate()) };
}

function summarize(r: MarkNormalResult): string {
  const parts = [
    `${r.created} confirmados (${r.workedCreated} trabajados · ${r.dayOffCreated} francos)`,
  ];
  if (r.skippedExisting) parts.push(`${r.skippedExisting} ya cargados`);
  if (r.skippedVacation) parts.push(`${r.skippedVacation} en vacaciones`);
  if (r.skippedNoDefaultHours) {
    parts.push(`${r.skippedNoDefaultHours} sin horas configuradas`);
  }
  if (r.skippedClosedDays) parts.push(`${r.skippedClosedDays} día(s) de un mes cerrado`);
  return parts.join(" · ");
}

export async function upsertAttendanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { branchId: formBranchId, weekStart } = contextFrom(formData);
  let targetBranchId = formBranchId;
  try {
    const ctx = await requireAttendanceAccess();
    if (ctx.role === "branch_manager" && ctx.branchId) {
      targetBranchId = ctx.branchId;
    }

    const employeeId = formString(formData, "employeeId");
    const date = parseDateInput(formString(formData, "date"));
    if (!date) throw new Error("La fecha no es válida.");
    const status = formString(formData, "status") as AttendanceStatus;
    if (!STATUSES.includes(status)) {
      throw new Error("El estado seleccionado no es válido.");
    }

    const hoursRaw = formString(formData, "hoursWorked").trim();
    const hoursWorked = hoursRaw ? parseArAmount(hoursRaw) : null;
    if (hoursRaw && hoursWorked == null) {
      throw new Error("Las horas trabajadas no son válidas (ej. 7 o 6,5).");
    }

    const bankedRaw = formString(formData, "bankedHours").trim();
    const bankedHours = bankedRaw ? parseArAmount(bankedRaw) : "0.00";
    if (bankedRaw && bankedHours == null) {
      throw new Error("Las horas enviadas a compensar no son válidas.");
    }

    const compRaw = formString(formData, "compensatedHours").trim();
    const compensatedHours = compRaw ? parseArAmount(compRaw) : null;
    if (compRaw && compensatedHours == null) {
      throw new Error("Las horas del franco compensatorio no son válidas.");
    }

    const lateRaw = formString(formData, "lateMinutes").trim();
    const lateMinutes = lateRaw ? parseNonNegativeInt(lateRaw) : 0;
    if (lateMinutes == null) {
      throw new Error("Los minutos de llegada tarde deben ser un entero ≥ 0.");
    }

    const fractionRaw = formString(formData, "holidayFraction").trim();
    const holidayFraction = fractionRaw ? parseArAmount(fractionRaw) : "1";
    if (holidayFraction == null) {
      throw new Error("La fracción de feriado no es válida.");
    }

    const rowBranchId =
      ctx.role === "branch_manager"
        ? ctx.branchId!
        : formString(formData, "rowBranchId") || targetBranchId;
    if (!rowBranchId) throw new Error("No se indicó la sucursal del registro.");

    const recordId = formString(formData, "recordId").trim() || null;
    const [existing, planned, occupied] = await Promise.all([
      recordId ? getAttendance(recordId) : Promise.resolve(null),
      prisma.plannedShift.findUnique({
        where: { employeeId_date: { employeeId, date } },
        select: { branchId: true },
      }),
      prisma.scheduleAttendance.findUnique({
        where: { employeeId_date: { employeeId, date } },
        select: { id: true },
      }),
    ]);
    if (recordId && !existing) {
      throw new Error("El registro que estabas editando ya no existe. Volvé a la grilla.");
    }
    if (occupied && occupied.id !== recordId) {
      throw new Error(
        "Ese empleado ya tiene un registro en esa fecha. Abrilo desde la grilla para editarlo.",
      );
    }

    if (ctx.role === "branch_manager") {
      const emp = await prisma.employee.findUnique({
        where: { id: employeeId },
        select: { branchId: true },
      });
      if (!emp) throw new Error("El empleado seleccionado no existe.");
      const sameEmployee = existing?.employeeId === employeeId;
      const allowed =
        emp.branchId === ctx.branchId ||
        (sameEmployee && existing?.branchId === ctx.branchId) ||
        planned?.branchId === ctx.branchId;
      const canEditExisting =
        !existing ||
        existing.branchId === ctx.branchId ||
        existing.employee.branchId === ctx.branchId;
      if (!allowed || !canEditExisting) {
        throw new Error(
          "Solo podés cargar asistencia para empleados asignados o planificados en tu sucursal.",
        );
      }
    }

    // Antes de subir adjuntos, para no dejar archivos huérfanos en Storage.
    await assertDatesOpen(existing ? [existing.date, date] : [date]);

    let attachmentPath: string | null | undefined = undefined;
    let attachmentName: string | null | undefined = undefined;
    let oldPathToDelete: string | null = null;

    const removeAttachment = formData.get("removeAttachment") === "on";
    const file = formData.get("attachment");
    if (file instanceof File && file.size > 0) {
      const uploaded = await uploadAttendanceAttachment(
        employeeId,
        toDateInputValue(date),
        file,
      );
      attachmentPath = uploaded.path;
      attachmentName = uploaded.name;
      if (existing?.attachmentPath) oldPathToDelete = existing.attachmentPath;
    } else if (removeAttachment) {
      attachmentPath = null;
      attachmentName = null;
      if (existing?.attachmentPath) oldPathToDelete = existing.attachmentPath;
    }

    await saveAttendance({
      employeeId,
      branchId: rowBranchId,
      date,
      shiftLabel: formString(formData, "shiftLabel").trim() || null,
      startTime: formString(formData, "startTime").trim() || null,
      endTime: formString(formData, "endTime").trim() || null,
      status,
      hoursWorked,
      bankedHours,
      compensatedHours,
      lateMinutes,
      isHoliday: formData.get("isHoliday") === "on",
      holidayFraction,
      notes: formString(formData, "notes").trim() || null,
      attachmentPath,
      attachmentName,
    }, recordId);

    if (oldPathToDelete) {
      await removeAttendanceAttachment(oldPathToDelete);
    }
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/attendance");
  redirect(`${gridUrl(targetBranchId, weekStart)}&saved=Registro+guardado`);
}

export async function deleteAttendanceAction(id: string, formData: FormData) {
  const { branchId: formBranchId, weekStart } = contextFrom(formData);
  let targetBranchId = formBranchId;
  try {
    const ctx = await requireAttendanceAccess();
    if (ctx.role === "branch_manager" && ctx.branchId) {
      targetBranchId = ctx.branchId;
      const existing = await getAttendance(id);
      if (!existing) throw new Error("El registro no existe.");
      if (
        existing.branchId !== ctx.branchId &&
        existing.employee.branchId !== ctx.branchId
      ) {
        assertBranchScope(ctx, existing.branchId);
      }
    }
    const deleted = await deleteAttendance(id);
    if (deleted.attachmentPath) {
      await removeAttendanceAttachment(deleted.attachmentPath);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo eliminar el registro.";
    redirect(`${gridUrl(targetBranchId, weekStart)}&error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/attendance");
  redirect(`${gridUrl(targetBranchId, weekStart)}&saved=Registro+eliminado`);
}

export async function markNormalDayAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { branchId: formBranchId, weekStart } = contextFrom(formData);
  let targetBranchId = formBranchId;
  let result: MarkNormalResult;
  try {
    const ctx = await requireAttendanceAccess();
    if (ctx.role === "branch_manager" && ctx.branchId) {
      assertBranchScope(ctx, formBranchId || ctx.branchId);
      targetBranchId = ctx.branchId;
    }
    const date = parseDateInput(formString(formData, "date"));
    if (!date) throw new Error("La fecha no es válida.");
    if (!targetBranchId) throw new Error("No se indicó la sucursal.");
    result = await markNormalAttendanceForDay(targetBranchId, date);
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/attendance");
  redirect(
    `${gridUrl(targetBranchId, weekStart)}&saved=${encodeURIComponent(`Día confirmado según plan: ${summarize(result)}`)}`,
  );
}

export async function markNormalWeekAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { branchId: formBranchId, weekStart } = contextFrom(formData);
  let targetBranchId = formBranchId;
  let result: MarkNormalResult;
  try {
    const ctx = await requireAttendanceAccess();
    if (ctx.role === "branch_manager" && ctx.branchId) {
      assertBranchScope(ctx, formBranchId || ctx.branchId);
      targetBranchId = ctx.branchId;
    }
    if (!targetBranchId) throw new Error("No se indicó la sucursal.");
    result = await markNormalAttendanceForWeek(targetBranchId, weekStart);
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/attendance");
  redirect(
    `${gridUrl(targetBranchId, weekStart)}&saved=${encodeURIComponent(`Semana confirmada según plan: ${summarize(result)}`)}`,
  );
}
