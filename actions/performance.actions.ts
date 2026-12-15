"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { errorState, formString, type ActionState } from "@/lib/action-utils";
import { requireAdmin } from "@/lib/auth-guard";
import {
  syncPerformanceBonusesToPayroll,
  updatePerformanceConfig,
  upsertBranchMonthlySales,
  upsertSellerPerformanceReview,
} from "@/lib/services/performance.service";
import { parseArAmount, parseNonNegativeInt } from "@/lib/validation";

function perfUrl(month: number, year: number) {
  return `/performance?month=${month}&year=${year}`;
}

export async function updatePerformanceConfigAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const month = Number(formString(formData, "month") || "1");
  const year = Number(formString(formData, "year") || "2026");
  try {
    await requireAdmin();
    const bonusMaxPercent = parseArAmount(formString(formData, "bonusMaxPercent"));
    if (!bonusMaxPercent) throw new Error("El porcentaje tope no es válido.");

    const intField = (k: string, label: string) => {
      const v = parseNonNegativeInt(formString(formData, k));
      if (v == null) throw new Error(`El valor de "${label}" debe ser un entero ≥ 0.`);
      return v;
    };

    await updatePerformanceConfig({
      bonusMaxPercent,
      weightBranchSales: intField("weightBranchSales", "Peso ventas sucursal"),
      weightIndividualSales: intField(
        "weightIndividualSales",
        "Peso ventas individuales",
      ),
      weightOperational: intField("weightOperational", "Peso operativo"),
      tierPartialMin: intField("tierPartialMin", "Tramo parcial mínimo"),
      tierPartialMultiplier: intField(
        "tierPartialMultiplier",
        "Multiplicador tramo parcial",
      ),
      tierFullMin: intField("tierFullMin", "Tramo 100% mínimo"),
      tierBonusMin: intField("tierBonusMin", "Tramo acelerador mínimo"),
      tierBonusMultiplier: intField(
        "tierBonusMultiplier",
        "Multiplicador acelerador",
      ),
      criterion1Label: formString(formData, "criterion1Label"),
      criterion2Label: formString(formData, "criterion2Label"),
      criterion3Label: formString(formData, "criterion3Label"),
    });
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/performance");
  redirect(`${perfUrl(month, year)}&saved=Par%C3%A1metros+de+bono+actualizados`);
}

export async function saveBranchSalesAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const month = Number(formString(formData, "month"));
  const year = Number(formString(formData, "year"));
  try {
    await requireAdmin();
    const branchId = formString(formData, "branchId");
    const targetRaw = formString(formData, "targetAmount").trim();
    const actualRaw = formString(formData, "actualAmount").trim();
    const targetAmount = targetRaw ? parseArAmount(targetRaw) : "0.00";
    const actualAmount = actualRaw ? parseArAmount(actualRaw) : "0.00";
    if (targetAmount == null || actualAmount == null) {
      throw new Error("Los montos de objetivo o venta real no son válidos.");
    }
    await upsertBranchMonthlySales({
      branchId,
      periodMonth: month,
      periodYear: year,
      targetAmount,
      actualAmount,
      notes: formString(formData, "notes").trim() || null,
    });
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/performance");
  redirect(`${perfUrl(month, year)}&saved=Ventas+de+sucursal+guardadas`);
}

export async function saveSellerReviewAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const month = Number(formString(formData, "month"));
  const year = Number(formString(formData, "year"));
  try {
    await requireAdmin();
    const employeeId = formString(formData, "employeeId");
    const salesRaw = formString(formData, "individualSales").trim();
    const individualSales = salesRaw ? parseArAmount(salesRaw) : "0.00";
    if (individualSales == null) {
      throw new Error("El monto de venta individual no es válido.");
    }
    const overrideRaw = formString(formData, "individualTargetOverride").trim();
    const individualTargetOverride = overrideRaw
      ? parseArAmount(overrideRaw)
      : null;
    if (overrideRaw && individualTargetOverride == null) {
      throw new Error("El objetivo individual manual no es válido.");
    }

    await upsertSellerPerformanceReview({
      employeeId,
      periodMonth: month,
      periodYear: year,
      individualSales,
      individualTargetOverride,
      criterion1Score: Number(formString(formData, "criterion1Score") || "100"),
      criterion2Score: Number(formString(formData, "criterion2Score") || "100"),
      criterion3Score: Number(formString(formData, "criterion3Score") || "100"),
      notes: formString(formData, "notes").trim() || null,
    });
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/performance");
  redirect(`${perfUrl(month, year)}&saved=Evaluaci%C3%B3n+de+vendedor+guardada`);
}

export async function syncPerformanceBonusesAction(formData: FormData) {
  const month = Number(formString(formData, "month"));
  const year = Number(formString(formData, "year"));
  let synced = 0;
  try {
    await requireAdmin();
    const res = await syncPerformanceBonusesToPayroll(month, year);
    synced = res.synced;
  } catch (e) {
    const msg =
      e instanceof Error ? e.message : "No se pudieron enviar los bonos.";
    redirect(`${perfUrl(month, year)}&error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/performance");
  revalidatePath("/advances");
  revalidatePath("/payroll");
  redirect(
    `${perfUrl(month, year)}&saved=${encodeURIComponent(`${synced} bono(s) enviados a Adelantos/Bonos para la liquidación`)}`,
  );
}
