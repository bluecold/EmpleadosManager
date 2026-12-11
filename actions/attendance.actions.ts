"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { AttendanceStatus } from "@prisma/client";

import {
  assertBranchScope,
  requireAttendanceAccess,
} from "@/lib/auth-guard";
import { errorState, formString, type ActionState } from "@/lib/action-utils";
import { parseDateInput, toDateInputValue } from "@/lib/dates";
import { startOfWeekMonday } from "@/domain/week";
import { prisma } from "@/lib/prisma";
import { parseArAmount, parseNonNegativeInt } from "@/lib/validation";
import {
  deleteAttendance,
  getAttendance,
  markNormalAttendanceForDay,
  markNormalAttendanceForWeek,
  upsertAttendance,
  type MarkNormalResult,
} from "@/lib/services/attendance.service";
import {
  removeAttendanceAttachment,
  uploadAttendanceAttachment,
} from "@/lib/services/storage.service";

const STATUSES: AttendanceStatus[] = [
  "worked",
  "day_off",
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
  return { branchId, weekStart: parsed ? startOfWeekMonday(parsed) : new Date() };
}

function summarize(r: MarkNormalResult): string {
  const parts = [`${r.created} registros creados`];
  if (r.skippedExisting) parts.push(`${r.skippedExisting} ya existían (no se tocaron)`);
  if (r.skippedVacation) parts.push(`${r.skippedVacation} en vacaciones (salteados)`);
  if (r.skippedNoDefaultHours) {
    parts.push(`${r.skippedNoDefaultHours} por hora sin horas habituales (cargalas en el legajo)`);
  }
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
    if (!STATUSES.includes(status)) throw new Error("El estado seleccionado no es válido.");

    const hoursRaw = formString(formData, "hoursWorked").trim();
    const hoursWorked = hoursRaw ? parseArAmount(hoursRaw) : null;
    if (hoursRaw && hoursWorked == null) throw new Error("Las horas trabajadas no son válidas (ej. 6,5).");

    const lateRaw = formString(formData, "lateMinutes").trim();
    const lateMinutes = lateRaw ? parseNonNegativeInt(lateRaw) : 0;
    if (lateMinutes == null) throw new Error("Los minutos de llegada tarde deben ser un entero ≥ 0.");

    const fractionRaw = formString(formData, "holidayFraction").trim();
    const holidayFraction = fractionRaw ? parseArAmount(fractionRaw) : "1";
    if (holidayFraction == null) throw new Error("La fracción de feriado no es válida.");

    const rowBranchId =
      ctx.role === "branch_manager"
        ? ctx.branchId!
        : formString(formData, "rowBranchId") || targetBranchId;
    if (!rowBranchId) throw new Error("No se indicó la sucursal del registro.");

    const existing = await prisma.scheduleAttendance.findUnique({
      where: { employeeId_date: { employeeId, date } },
      select: { branchId: true, attachmentPath: true },
    });

    if (ctx.role === "branch_manager") {
      const emp = await prisma.employee.findUnique({
        where: { id: employeeId },
        select: { branchId: true },
      });
      if (!emp) throw new Error("El empleado seleccionado no existe.");
      const allowed =
        emp.branchId === ctx.branchId || existing?.branchId === ctx.branchId;
      if (!allowed) {
        throw new Error("Solo podés cargar asistencia para empleados de tu sucursal.");
      }
    }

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

    await upsertAttendance({
      employeeId,
      branchId: rowBranchId,
      date,
      shiftLabel: formString(formData, "shiftLabel").trim() || null,
      status,
      hoursWorked,
      lateMinutes,
      isHoliday: formData.get("isHoliday") === "on",
      holidayFraction,
      notes: formString(formData, "notes").trim() || null,
      attachmentPath,
      attachmentName,
    });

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

export async function markNormalDayAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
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
  redirect(`${gridUrl(targetBranchId, weekStart)}&saved=${encodeURIComponent(`Asistencia normal: ${summarize(result)}`)}`);
}

export async function markNormalWeekAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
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
  redirect(`${gridUrl(targetBranchId, weekStart)}&saved=${encodeURIComponent(`Semana normal cargada: ${summarize(result)}`)}`);
}
