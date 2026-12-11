"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { AppUserRole } from "@prisma/client";

import { requireAdmin } from "@/lib/auth-guard";
import { errorState, formString, type ActionState } from "@/lib/action-utils";
import {
  createAppUser,
  deleteAppUser,
  setAppUserActive,
  updateAppUser,
  type AppUserInput,
} from "@/lib/services/users.service";

const ROLES: AppUserRole[] = ["admin", "branch_manager"];

function parseUser(formData: FormData): AppUserInput {
  const role = formString(formData, "role") as AppUserRole;
  if (!ROLES.includes(role)) throw new Error("El rol seleccionado no es válido.");
  return {
    email: formString(formData, "email"),
    fullName: formString(formData, "fullName").trim() || null,
    role,
    branchId: formString(formData, "branchId").trim() || null,
  };
}

export async function createAppUserAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireAdmin();
    await createAppUser(parseUser(formData));
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/users");
  redirect("/users?saved=Usuario+registrado");
}

export async function updateAppUserAction(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireAdmin();
    await updateAppUser(id, parseUser(formData));
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/users");
  redirect("/users?saved=Usuario+actualizado");
}

export async function toggleAppUserActiveAction(id: string, formData: FormData) {
  const active = formString(formData, "active") === "true";
  try {
    await requireAdmin();
    await setAppUserActive(id, active);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo actualizar el usuario.";
    redirect(`/users?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/users");
  redirect("/users?saved=Estado+del+usuario+actualizado");
}

export async function deleteAppUserAction(id: string, formData: FormData) {
  void formData;
  try {
    await requireAdmin();
    await deleteAppUser(id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo eliminar el usuario.";
    redirect(`/users?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/users");
  redirect("/users?saved=Usuario+eliminado");
}
