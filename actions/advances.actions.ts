"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { AdvanceType, RecordPaymentMethod } from "@prisma/client";

import { requireAdmin } from "@/lib/auth-guard";
import { errorState, formString, type ActionState } from "@/lib/action-utils";
import { parseDateInput } from "@/lib/dates";
import { parseArAmount } from "@/lib/validation";
import {
  createAdvance,
  deleteAdvance,
  updateAdvance,
  type AdvanceInput,
} from "@/lib/services/advances.service";

const TYPES: AdvanceType[] = [
  "advance",
  "performance_bonus",
  "other_addition",
  "other_deduction",
];
const METHODS: RecordPaymentMethod[] = ["cash", "transfer"];

function parseAdvance(formData: FormData): { input: AdvanceInput; date: Date } {
  const date = parseDateInput(formString(formData, "date"));
  if (!date) throw new Error("La fecha no es válida.");

  const amount = parseArAmount(formString(formData, "amount"));
  if (amount == null) {
    throw new Error("El monto no es válido. Escribilo así: 50.000,00.");
  }

  const type = formString(formData, "type") as AdvanceType;
  if (!TYPES.includes(type)) throw new Error("El tipo de concepto no es válido.");

  const paymentMethod = formString(formData, "paymentMethod") as RecordPaymentMethod;
  if (!METHODS.includes(paymentMethod)) throw new Error("El medio de pago no es válido.");

  return {
    date,
    input: {
      employeeId: formString(formData, "employeeId"),
      type,
      amount,
      date,
      paymentMethod,
      description: formString(formData, "description").trim() || null,
    },
  };
}

function advancesUrl(date: Date): string {
  return `/advances?month=${date.getUTCMonth() + 1}&year=${date.getUTCFullYear()}`;
}

export async function createAdvanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let date: Date;
  try {
    await requireAdmin();
    const parsed = parseAdvance(formData);
    date = parsed.date;
    await createAdvance(parsed.input);
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/advances");
  redirect(`${advancesUrl(date!)}&saved=Concepto+registrado`);
}

export async function updateAdvanceAction(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let date: Date;
  try {
    await requireAdmin();
    const parsed = parseAdvance(formData);
    date = parsed.date;
    await updateAdvance(id, parsed.input);
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/advances");
  redirect(`${advancesUrl(date!)}&saved=Concepto+actualizado`);
}

export async function deleteAdvanceAction(id: string, formData: FormData) {
  const month = formString(formData, "month");
  const year = formString(formData, "year");
  const back = `/advances?month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}`;
  try {
    await requireAdmin();
    await deleteAdvance(id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo eliminar el concepto.";
    redirect(`${back}&error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/advances");
  redirect(`${back}&saved=Concepto+eliminado`);
}
