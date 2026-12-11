"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdmin } from "@/lib/auth-guard";
import { errorState, formString, type ActionState } from "@/lib/action-utils";
import {
  createBranch,
  deleteBranch,
  setBranchActive,
  updateBranch,
  type BranchInput,
} from "@/lib/services/branches.service";

function parseBranch(formData: FormData): BranchInput {
  return {
    name: formString(formData, "name"),
    address: formString(formData, "address").trim() || null,
    openingHours: formString(formData, "openingHours").trim() || null,
  };
}

export async function createBranchAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireAdmin();
    await createBranch(parseBranch(formData));
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/branches");
  redirect("/branches?saved=Sucursal+creada");
}

export async function updateBranchAction(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireAdmin();
    await updateBranch(id, parseBranch(formData));
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/branches");
  redirect("/branches?saved=Sucursal+actualizada");
}

export async function toggleBranchActiveAction(id: string, formData: FormData) {
  void formData;
  const active = formString(formData, "active") === "true";
  try {
    await requireAdmin();
    await setBranchActive(id, active);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo actualizar la sucursal.";
    redirect(`/branches?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/branches");
  redirect("/branches?saved=Sucursal+actualizada");
}

export async function deleteBranchAction(id: string, formData: FormData) {
  void formData;
  try {
    await requireAdmin();
    await deleteBranch(id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo eliminar la sucursal.";
    redirect(`/branches?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/branches");
  redirect("/branches?saved=Sucursal+eliminada");
}
