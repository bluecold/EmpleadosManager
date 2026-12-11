import type { ReceiptData as ReceiptDataType } from "@/components/pdf/payroll-receipt";
import { periodLabel } from "@/lib/dates";
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PAY_TYPE_LABELS,
  ROLE_LABELS,
} from "@/lib/labels";
import { formatARS } from "@/lib/money";

type MoneyLike = { toString(): string };

export interface ReceiptItemInput {
  payTypeSnapshot: "monthly" | "hourly";
  baseRateSnapshot: MoneyLike;
  baseAmount: MoneyLike;
  hoursAmount: MoneyLike;
  holidaysAmount: MoneyLike;
  attendanceBonus: MoneyLike;
  performanceBonus: MoneyLike;
  otherAdditions: MoneyLike;
  vacationPlus: MoneyLike;
  sacAmount: MoneyLike;
  manualAdjustmentAmount: MoneyLike;
  absencesDeduction: MoneyLike;
  advancesDeduction: MoneyLike;
  otherDeductions: MoneyLike;
  netTotal: MoneyLike;
  paidCash: MoneyLike;
  paidTransfer: MoneyLike;
  paymentStatus: keyof typeof PAYMENT_STATUS_LABELS;
  employee: {
    fullName: string;
    dni: string;
    role: keyof typeof ROLE_LABELS;
    paymentAlias: string | null;
    preferredPaymentMethod: keyof typeof PAYMENT_METHOD_LABELS;
  };
}

const isZero = (v: MoneyLike) => Number(v.toString()) === 0;

/** Arma los datos del comprobante PDF desde un ítem de liquidación cerrada. */
export function buildReceiptData(
  item: ReceiptItemInput,
  period: { periodMonth: number; periodYear: number },
  settings: { businessName: string; receiptFooter: string },
  branchName: string,
): ReceiptDataType {
  const line = (label: string, v: MoneyLike, sub = false) => ({
    label,
    amount: `${sub ? "− " : ""}${formatARS(v)}`,
  });

  const manualAmountNum = Number(item.manualAdjustmentAmount.toString());
  const absManualAmount = item.manualAdjustmentAmount.toString().replace(/^-/, "");

  const haberes = [
    !isZero(item.baseAmount) && line("Sueldo base", item.baseAmount),
    !isZero(item.hoursAmount) && line("Horas trabajadas", item.hoursAmount),
    !isZero(item.holidaysAmount) && line("Feriado trabajado", item.holidaysAmount),
    !isZero(item.attendanceBonus) && line("Presentismo", item.attendanceBonus),
    !isZero(item.performanceBonus) && line("Bono por desempeño", item.performanceBonus),
    !isZero(item.otherAdditions) && line("Otras sumas", item.otherAdditions),
    !isZero(item.vacationPlus) && line("Plus vacacional", item.vacationPlus),
    !isZero(item.sacAmount) && line("SAC (aguinaldo)", item.sacAmount),
    manualAmountNum > 0 && line("Ajuste", item.manualAdjustmentAmount),
  ].filter(Boolean) as { label: string; amount: string }[];

  const descuentos = [
    !isZero(item.absencesDeduction) && line("Faltas injustificadas", item.absencesDeduction, true),
    !isZero(item.advancesDeduction) && line("Adelantos / vales", item.advancesDeduction, true),
    !isZero(item.otherDeductions) && line("Otros descuentos", item.otherDeductions, true),
    manualAmountNum < 0 && line("Ajuste", absManualAmount, true),
  ].filter(Boolean) as { label: string; amount: string }[];

  return {
    businessName: settings.businessName,
    footer: settings.receiptFooter,
    periodLabel: periodLabel(period.periodMonth, period.periodYear),
    employeeName: item.employee.fullName,
    dni: item.employee.dni,
    branchName,
    roleLabel: ROLE_LABELS[item.employee.role],
    payTypeLabel: PAY_TYPE_LABELS[item.payTypeSnapshot],
    baseRateLabel: `${formatARS(item.baseRateSnapshot)}${item.payTypeSnapshot === "monthly" ? " /mes" : " /hora"}`,
    paymentAlias: item.employee.paymentAlias,
    preferredPaymentLabel: PAYMENT_METHOD_LABELS[item.employee.preferredPaymentMethod],
    haberes,
    descuentos,
    netTotal: formatARS(item.netTotal),
    paidCash: formatARS(item.paidCash),
    paidTransfer: formatARS(item.paidTransfer),
    paymentStatusLabel: PAYMENT_STATUS_LABELS[item.paymentStatus],
  };
}
