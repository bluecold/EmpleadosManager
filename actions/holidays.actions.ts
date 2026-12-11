"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdmin } from "@/lib/auth-guard";
import { errorState, formString, type ActionState } from "@/lib/action-utils";
import { parseDateInput } from "@/lib/dates";
import { parseArAmount } from "@/lib/validation";
import {
  createHoliday,
  deleteHoliday,
  importNationalHolidaysForYear,
  updateHoliday,
  type HolidayInput,
} from "@/lib/services/holidays.service";

function parseHoliday(formData: FormData): HolidayInput {
  const date = parseDateInput(formString(formData, "date"));
  if (!date) throw new Error("La fecha del feriado no es válida.");
  const multiplierRaw = formString(formData, "multiplier").trim();
  const multiplier = multiplierRaw
    ? parseArAmount(multiplierRaw)
    : "2";
  if (multiplier == null) throw new Error("El multiplicador no es válido (ej. 2).");
  return {
    date,
    name: formString(formData, "name"),
    multiplier,
    isLocal: formData.get("isLocal") === "on",
  };
}

export async function createHolidayAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireAdmin();
    await createHoliday(parseHoliday(formData));
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/holidays");
  redirect("/holidays?saved=Feriado+creado");
}

export async function updateHolidayAction(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireAdmin();
    await updateHoliday(id, parseHoliday(formData));
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/holidays");
  redirect("/holidays?saved=Feriado+actualizado");
}

export async function deleteHolidayAction(id: string, formData: FormData) {
  void formData;
  try {
    await requireAdmin();
    await deleteHoliday(id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo eliminar el feriado.";
    redirect(`/holidays?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/holidays");
  redirect("/holidays?saved=Feriado+eliminado");
}

export async function importNationalHolidaysAction(year: number, formData: FormData) {
  void formData;
  let result: { created: number; skipped: number };
  try {
    await requireAdmin();
    result = await importNationalHolidaysForYear(year);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudieron importar los feriados.";
    redirect(`/holidays?year=${year}&error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/holidays");
  const summary =
    result.created > 0
      ? `Se cargaron ${result.created} feriados nacionales ${year}${result.skipped > 0 ? ` (${result.skipped} ya existían)` : ""}`
      : `Los feriados nacionales ${year} ya estaban cargados`;
  redirect(`/holidays?year=${year}&saved=${encodeURIComponent(summary)}`);
}
