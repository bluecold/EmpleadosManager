"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { assertBranchScope, requireAttendanceAccess } from "@/lib/auth-guard";
import { errorState, formString, type ActionState } from "@/lib/action-utils";
import { parseDateInput } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import {
  createVacation,
  deleteVacation,
  getVacation,
  updateVacation,
  type VacationInput,
} from "@/lib/services/vacations.service";

async function assertEmployeeBranch(
  ctx: Awaited<ReturnType<typeof requireAttendanceAccess>>,
  employeeId: string,
) {
  if (ctx.role !== "branch_manager") return;
  const emp = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { branchId: true },
  });
  if (!emp) throw new Error("El empleado seleccionado no existe.");
  assertBranchScope(ctx, emp.branchId);
}

function parseVacation(formData: FormData): VacationInput {
  const startDate = parseDateInput(formString(formData, "startDate"));
  const endDate = parseDateInput(formString(formData, "endDate"));
  if (!startDate || !endDate) throw new Error("Las fechas de inicio/fin no son válidas.");
  return {
    employeeId: formString(formData, "employeeId"),
    startDate,
    endDate,
    notes: formString(formData, "notes").trim() || null,
  };
}

export async function createVacationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireAttendanceAccess();
    const input = parseVacation(formData);
    await assertEmployeeBranch(ctx, input.employeeId);
    await createVacation(input);
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/vacations");
  revalidatePath("/attendance");
  redirect("/vacations?saved=Vacaciones+registradas");
}

export async function updateVacationAction(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireAttendanceAccess();
    const existing = await getVacation(id);
    if (!existing) throw new Error("El registro de vacaciones no existe.");
    assertBranchScope(ctx, existing.employee.branch.id);
    const input = parseVacation(formData);
    await assertEmployeeBranch(ctx, input.employeeId);
    await updateVacation(id, input);
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/vacations");
  revalidatePath("/attendance");
  redirect("/vacations?saved=Vacaciones+actualizadas");
}

export async function deleteVacationAction(id: string, formData: FormData) {
  void formData;
  try {
    const ctx = await requireAttendanceAccess();
    const existing = await getVacation(id);
    if (!existing) throw new Error("El registro de vacaciones no existe.");
    assertBranchScope(ctx, existing.employee.branch.id);
    await deleteVacation(id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo eliminar el registro.";
    redirect(`/vacations?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/vacations");
  revalidatePath("/attendance");
  redirect("/vacations?saved=Registro+eliminado");
}
