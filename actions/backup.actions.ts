"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { errorState, formString, type ActionState } from "@/lib/action-utils";
import { requireAdmin } from "@/lib/auth-guard";
import { parseBackup, resetData, restoreBackup } from "@/lib/services/backup.service";

function assertConfirmed(formData: FormData, word: string) {
  if (formString(formData, "confirmation").trim().toUpperCase() !== word) {
    throw new Error(`Para confirmar, escribí ${word}.`);
  }
}

export async function resetDataAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    assertConfirmed(formData, "BORRAR");
    const scope = formString(formData, "scope");
    if (scope !== "movements" && scope !== "all") throw new Error("Elegí qué datos borrar.");
    await resetData(scope);
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/", "layout");
  redirect(`/settings?saved=${encodeURIComponent("Datos borrados")}`);
}

export async function restoreBackupAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireAdmin();
    assertConfirmed(formData, "RESTAURAR");
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error("Elegí el archivo de respaldo.");
    await restoreBackup(await parseBackup(new Uint8Array(await file.arrayBuffer())));
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/", "layout");
  redirect(`/settings?saved=${encodeURIComponent("Respaldo restaurado")}`);
}
