import ExcelJS from "exceljs";
import { periodLabel } from "@/lib/dates";
import { formatAmountInput } from "@/lib/money";
import { PAYMENT_STATUS_LABELS, PAY_TYPE_LABELS, ROLE_LABELS } from "@/lib/labels";
import { summarizeBranchCosts, summarizeCash } from "@/lib/services/reports.service";

type MoneyLike = { toString(): string };

export interface ExportItem {
  branchName: string | null;
  payTypeSnapshot: "monthly" | "hourly";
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
    preferredPaymentMethod: "cash" | "transfer" | "mixed";
  };
}

export interface ExportPayroll {
  periodMonth: number;
  periodYear: number;
  items: ExportItem[];
}

export const EXPORT_HEADERS = [
  "Empleado",
  "DNI",
  "Sucursal",
  "Rol",
  "Modalidad",
  "Sueldo base / horas",
  "Feriado trabajado",
  "Presentismo",
  "Bono desempeño",
  "Otras sumas",
  "Plus vacacional",
  "SAC",
  "Ajuste manual",
  "Descuento faltas",
  "Adelantos",
  "Otros descuentos",
  "Neto",
  "Estado de pago",
  "Pagado efectivo",
  "Pagado transferencia",
] as const;

function rowValues(item: ExportItem): (string | MoneyLike)[] {
  return [
    item.employee.fullName,
    item.employee.dni,
    item.branchName ?? "",
    ROLE_LABELS[item.employee.role],
    PAY_TYPE_LABELS[item.payTypeSnapshot],
    item.payTypeSnapshot === "monthly" ? item.baseAmount : item.hoursAmount,
    item.holidaysAmount,
    item.attendanceBonus,
    item.performanceBonus,
    item.otherAdditions,
    item.vacationPlus,
    item.sacAmount,
    item.manualAdjustmentAmount,
    item.absencesDeduction,
    item.advancesDeduction,
    item.otherDeductions,
    item.netTotal,
    PAYMENT_STATUS_LABELS[item.paymentStatus],
    item.paidCash,
    item.paidTransfer,
  ];
}

/** CSV pensado para Excel es-AR: separador ; y decimales con coma. Protege contra CSV injection. */
function csvCell(value: string | number, isNumeric = false): string {
  let s = String(value);
  if (!isNumeric && /^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildPayrollCsv(payroll: ExportPayroll): string {
  const lines = [
    `Resumen de liquidación interna;${csvCell(periodLabel(payroll.periodMonth, payroll.periodYear))}`,
    EXPORT_HEADERS.join(";"),
    ...payroll.items.map((item) =>
      rowValues(item)
        .map((c, idx) => {
          const isAmount = idx >= 5 && idx !== 17;
          return isAmount
            ? csvCell(formatAmountInput(c), true)
            : csvCell(String(c));
        })
        .join(";"),
    ),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

export async function buildPayrollXlsx(payroll: ExportPayroll): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Gestión de Sueldos";

  const sheet = workbook.addWorksheet(
    `Resumen ${payroll.periodMonth}-${payroll.periodYear}`,
  );
  sheet.columns = EXPORT_HEADERS.map((h, i) => ({
    header: h,
    key: `c${i}`,
    width: i < 2 ? 22 : 15,
  }));
  sheet.getRow(1).font = { bold: true };
  for (const item of payroll.items) {
    sheet.addRow(
      rowValues(item).map((c, idx) =>
        idx >= 5 && idx !== 17 ? Number(c.toString()) : String(c),
      ),
    );
  }
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    row.eachCell((cell, colNumber) => {
      if (colNumber >= 6 && colNumber !== 18) {
        cell.numFmt = '"$"#,##0.00';
      }
    });
  });
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const branchSheet = workbook.addWorksheet("Costo por sucursal");
  branchSheet.columns = [
    { header: "Sucursal", key: "branch", width: 24 },
    { header: "Empleados", key: "count", width: 12 },
    { header: "Haberes", key: "haberes", width: 16 },
    { header: "Descuentos", key: "descuentos", width: 16 },
    { header: "Ajuste manual", key: "manual", width: 16 },
    { header: "Neto", key: "net", width: 16 },
    { header: "Pagado", key: "paid", width: 16 },
    { header: "Pendiente", key: "pending", width: 16 },
  ];
  branchSheet.getRow(1).font = { bold: true };
  for (const b of summarizeBranchCosts(payroll.items)) {
    branchSheet.addRow({
      branch: b.branchName,
      count: b.employeeCount,
      haberes: Number(b.haberes),
      descuentos: Number(b.descuentos),
      manual: Number(b.manualAdjustment),
      net: Number(b.netTotal),
      paid: Number(b.paid),
      pending: Number(b.pending),
    });
  }
  const cash = summarizeCash(payroll.items);
  branchSheet.addRow({});
  branchSheet.addRow({ branch: "CAJA", count: "" });
  branchSheet.addRow({ branch: "Pagado en efectivo", net: Number(cash.paidCash) });
  branchSheet.addRow({ branch: "Pagado por transferencia", net: Number(cash.paidTransfer) });
  branchSheet.addRow({
    branch: "Pendiente en efectivo (según preferencia)",
    net: Number(cash.pendingCashExpected),
  });
  branchSheet.addRow({
    branch: "Pendiente por transferencia (según preferencia)",
    net: Number(cash.pendingTransferExpected),
  });
  branchSheet.addRow({
    branch: "Pendiente mixto (a repartir al pagar)",
    net: Number(cash.pendingMixed),
  });
  branchSheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    row.eachCell((cell, colNumber) => {
      if (colNumber >= 3 && typeof cell.value === "number") {
        cell.numFmt = '"$"#,##0.00';
      }
    });
  });
  branchSheet.views = [{ state: "frozen", ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
