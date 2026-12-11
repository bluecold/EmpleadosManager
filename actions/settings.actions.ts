"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { AttendanceBonusType } from "@prisma/client";

import { requireAdmin } from "@/lib/auth-guard";
import { errorState, formString, type ActionState } from "@/lib/action-utils";
import { parseArAmount, parseNonNegativeInt } from "@/lib/validation";
import { updateSettings } from "@/lib/services/settings.service";

export async function updateSettingsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireAdmin();

    const bonusType = formString(formData, "attendanceBonusType");
    if (bonusType !== "percentage" && bonusType !== "fixed") {
      throw new Error("Tipo de presentismo inválido.");
    }
    const bonusValue = parseArAmount(formString(formData, "attendanceBonusValue"));
    if (bonusValue == null) throw new Error("El valor de presentismo no es válido (ej. 8,33).");
    const divisor = parseArAmount(formString(formData, "holidayDivisorMonthly"));
    if (divisor == null) throw new Error("El divisor de feriado no es válido (ej. 25).");
    const maxAbsences = parseNonNegativeInt(formString(formData, "maxUnjustifiedAbsences"));
    const maxLate = parseNonNegativeInt(formString(formData, "maxLateArrivals"));
    if (maxAbsences == null || maxLate == null) {
      throw new Error("Los máximos de faltas/llegadas tarde deben ser enteros ≥ 0.");
    }

    await updateSettings({
      businessName: formString(formData, "businessName"),
      businessLegalName: formString(formData, "businessLegalName").trim() || null,
      receiptFooter: formString(formData, "receiptFooter"),
      attendanceBonusType: bonusType as AttendanceBonusType,
      attendanceBonusValue: bonusValue,
      maxUnjustifiedAbsences: maxAbsences,
      maxLateArrivals: maxLate,
      holidayDivisorMonthly: divisor,
      sacMonths: formData.getAll("sacMonths").map((v) => Number(v)),
    });
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/settings");
  redirect("/settings?saved=Par%C3%A1metros+guardados");
}
