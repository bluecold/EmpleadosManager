"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdmin } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { errorState, formString, type ActionState } from "@/lib/action-utils";
import { formatARS } from "@/lib/money";
import { parseArAmount, parseNonNegativeInt } from "@/lib/validation";
import {
  closePayroll,
  generatePayroll,
  getPayrollByPeriod,
  markFullyPaid,
  registerPayment,
  resetItemPayments,
  reversePayment,
  updateDraftItemAdjustment,
} from "@/lib/services/payroll.service";

/** Monto con signo opcional (para el ajuste manual: admite "-10.000,00"). */
function parseSignedAmount(raw: string, fieldLabel: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "0.00";
  const negative = trimmed.startsWith("-");
  const abs = parseArAmount(negative ? trimmed.slice(1) : trimmed);
  if (abs == null) throw new Error(`${fieldLabel} no es válido. Ej.: 10.000,00 o -10.000,00.`);
  return negative ? `-${abs}` : abs;
}

function parseOptionalAmount(raw: string, fieldLabel: string): string | null {
  if (!raw.trim()) return null;
  const parsed = parseArAmount(raw);
  if (parsed == null) throw new Error(`${fieldLabel} no es válido. Ej.: 1.200.000,00.`);
  return parsed;
}

function parsePeriod(formData: FormData): { month: number; year: number } {
  const month = parseNonNegativeInt(formString(formData, "month"));
  const year = parseNonNegativeInt(formString(formData, "year"));
  if (month == null || month < 1 || month > 12 || year == null || year < 2000 || year > 2100) {
    throw new Error("Período inválido: elegí mes y año válidos.");
  }
  return { month, year };
}

export async function generatePayrollAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let payrollId: string;
  let alreadyExisted = false;
  try {
    await requireAdmin();
    const { month, year } = parsePeriod(formData);
    const existing = await getPayrollByPeriod(month, year);
    if (existing) {
      payrollId = existing.id;
      alreadyExisted = true;
    } else {
      const { payroll } = await generatePayroll(month, year);
      payrollId = payroll.id;
    }
  } catch (e) {
    return errorState(e);
  }
  if (alreadyExisted) {
    redirect(`/payroll/${payrollId}?saved=Liquidación+existente+del+período`);
  }
  revalidatePath("/payroll");
  redirect(`/payroll/${payrollId}?saved=Pre-liquidación+generada`);
}

export async function recalculatePayrollAction(
  payrollId: string,
  formData: FormData,
) {
  void formData;
  try {
    await requireAdmin();
    const payroll = await prisma.payroll.findUnique({ where: { id: payrollId } });
    if (!payroll) throw new Error("La liquidación no existe.");
    await generatePayroll(payroll.periodMonth, payroll.periodYear);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo recalcular.";
    redirect(`/payroll/${payrollId}?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath(`/payroll/${payrollId}`);
  revalidatePath("/payroll");
  redirect(`/payroll/${payrollId}?saved=Pre-liquidación+recalculada`);
}

export async function updateItemAdjustmentAction(
  itemId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const payrollId = formString(formData, "payrollId");
  try {
    await requireAdmin();
    if (!payrollId) throw new Error("Falta la liquidación.");
    await updateDraftItemAdjustment(payrollId, itemId, {
      manualAdjustmentAmount: parseSignedAmount(
        formString(formData, "manualAdjustmentAmount"),
        "El ajuste manual",
      ),
      manualAdjustmentNotes: formString(formData, "manualAdjustmentNotes").trim() || null,
      sacBestRemunerationOverride: parseOptionalAmount(
        formString(formData, "sacBestRemunerationOverride"),
        "La mejor remuneración del SAC",
      ),
    });
  } catch (e) {
    return errorState(e);
  }
  revalidatePath(`/payroll/${payrollId}`);
  revalidatePath("/payroll");
  redirect(`/payroll/${payrollId}?saved=Ajuste+guardado+y+liquidación+recalculada`);
}

export async function closePayrollAction(payrollId: string, formData: FormData) {
  void formData;
  let notice: string | null = null;
  try {
    await requireAdmin();
    const result = await closePayroll(payrollId);
    if (!result.closed) {
      notice = `No se cerró: había cambios posteriores al último cálculo en ${result.changedCount} recibo(s). El neto pasó de ${formatARS(result.previousNet)} a ${formatARS(result.currentNet)}. Revisá los importes y volvé a cerrar.`;
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo cerrar la liquidación.";
    redirect(`/payroll/${payrollId}?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath(`/payroll/${payrollId}`);
  revalidatePath("/payroll");
  if (notice) redirect(`/payroll/${payrollId}?error=${encodeURIComponent(notice)}`);
  redirect(`/payroll/${payrollId}?saved=Liquidación+cerrada`);
}

export async function registerPaymentAction(
  itemId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const payrollId = formString(formData, "payrollId");
  try {
    await requireAdmin();
    if (!payrollId) throw new Error("Falta la liquidación.");
    await registerPayment(
      payrollId,
      itemId,
      {
        cash: parseOptionalAmount(formString(formData, "payCash"), "El pago en efectivo") ?? "0.00",
        transfer: parseOptionalAmount(formString(formData, "payTransfer"), "El pago por transferencia") ?? "0.00",
      },
      formString(formData, "paymentNotes").trim() || null,
    );
  } catch (e) {
    return errorState(e);
  }
  revalidatePath(`/payroll/${payrollId}`);
  revalidatePath("/payroll");
  revalidatePath("/reports");
  redirect(`/payroll/${payrollId}?saved=Pago+registrado`);
}

export async function reversePaymentAction(
  itemId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const payrollId = formString(formData, "payrollId");
  try {
    await requireAdmin();
    if (!payrollId) throw new Error("Falta la liquidación.");
    await reversePayment(
      payrollId,
      itemId,
      {
        cash: parseOptionalAmount(formString(formData, "reverseCash"), "El efectivo a anular") ?? "0.00",
        transfer: parseOptionalAmount(formString(formData, "reverseTransfer"), "La transferencia a anular") ?? "0.00",
      },
      formString(formData, "reverseNotes"),
    );
  } catch (e) {
    return errorState(e);
  }
  revalidatePath(`/payroll/${payrollId}`);
  revalidatePath("/payroll");
  revalidatePath("/reports");
  redirect(`/payroll/${payrollId}?saved=Anulación+de+pago+registrada`);
}

export async function resetItemPaymentsAction(itemId: string, formData: FormData) {
  const payrollId = formString(formData, "payrollId");
  try {
    await requireAdmin();
    if (!payrollId) throw new Error("Falta la liquidación.");
    await resetItemPayments(
      payrollId,
      itemId,
      formString(formData, "notes").trim() || "Anulación total de pagos del ítem",
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudieron anular los pagos.";
    redirect(`/payroll/${payrollId}?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath(`/payroll/${payrollId}`);
  revalidatePath("/payroll");
  revalidatePath("/reports");
  redirect(`/payroll/${payrollId}?saved=Pagos+anulados+(vuelve+a+pendiente)`);
}

export async function markFullyPaidAction(itemId: string, formData: FormData) {
  const payrollId = formString(formData, "payrollId");
  try {
    await requireAdmin();
    if (!payrollId) throw new Error("Falta la liquidación.");
    await markFullyPaid(payrollId, itemId);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo marcar como pagado.";
    redirect(`/payroll/${payrollId}?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath(`/payroll/${payrollId}`);
  revalidatePath("/payroll");
  redirect(`/payroll/${payrollId}?saved=Sueldo+marcado+como+pagado`);
}
