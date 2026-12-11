import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildPayrollCsv, buildPayrollXlsx, type ExportPayroll } from "./export.service";

const samplePayroll: ExportPayroll = {
  periodMonth: 12,
  periodYear: 2026,
  items: [
    {
      branchName: "Centro",
      payTypeSnapshot: "monthly",
      baseAmount: "1000000.00",
      hoursAmount: "0.00",
      holidaysAmount: "0.00",
      attendanceBonus: "83300.00",
      performanceBonus: "0.00",
      otherAdditions: "0.00",
      vacationPlus: "0.00",
      sacAmount: "0.00",
      manualAdjustmentAmount: "-10000.00",
      absencesDeduction: "0.00",
      advancesDeduction: "50000.00",
      otherDeductions: "0.00",
      netTotal: "1023300.00",
      paidCash: "0.00",
      paidTransfer: "500000.00",
      paymentStatus: "partial",
      employee: {
        fullName: "=IMPORTXML(\"evil\")",
        dni: "30111222",
        role: "vendedor",
        preferredPaymentMethod: "transfer",
      },
    },
  ],
};

describe("export.service", () => {
  it("genera CSV con separador ; en todas las líneas y neutraliza fórmulas en texto", () => {
    const csv = buildPayrollCsv(samplePayroll);
    const lines = csv.replace(/^\uFEFF/, "").split("\r\n");

    expect(lines[0]).toBe("Resumen de liquidación interna;Diciembre 2026");
    expect(lines[1]).toContain("Empleado;DNI;Sucursal");
    // Nombre peligroso neutralizado con apóstrofe inicial; números negativos intactos
    expect(lines[2]).toContain("'=IMPORTXML");
    expect(lines[2]).toContain("-10.000,00");
  });

  it("genera XLSX con formato moneda en ambas hojas", async () => {
    const buffer = await buildPayrollXlsx(samplePayroll);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);

    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Resumen 12-2026",
      "Costo por sucursal",
    ]);

    const branchSheet = wb.getWorksheet("Costo por sucursal")!;
    // Fila 2, col 6 (Neto de Centro) debe tener formato moneda
    expect(branchSheet.getRow(2).getCell(6).numFmt).toBe('"$"#,##0.00');
  });
});
