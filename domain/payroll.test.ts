import { describe, expect, it } from "vitest";
import {
  calculatePayroll,
  type EmployeePayrollInput,
  type PayrollSettingsInput,
} from "./payroll";

const SETTINGS: PayrollSettingsInput = {
  attendanceBonusType: "percentage",
  attendanceBonusValue: "8.33",
  maxUnjustifiedAbsences: 0,
  maxLateArrivals: 3,
  holidayDivisorMonthly: "25",
};

function monthly(over: Partial<EmployeePayrollInput> = {}): EmployeePayrollInput {
  return {
    payType: "monthly",
    baseRate: "1200000.00",
    employedDaysInPeriod: 31,
    isFullPeriodEmployed: true,
    workedRecordDays: 31,
    commonHours: "0",
    holidayEntries: [],
    unjustifiedAbsences: 0,
    lateArrivals: 0,
    vacationDays: 0,
    performanceBonus: "0.00",
    otherAdditions: "0.00",
    advancesDeduction: "0.00",
    otherDeductions: "0.00",
    manualAdjustmentAmount: "0.00",
    sac: { due: false, bestRemuneration: null, daysEmployedInSemester: 0 },
    ...over,
  };
}

function hourly(over: Partial<EmployeePayrollInput> = {}): EmployeePayrollInput {
  return monthly({
    payType: "hourly",
    baseRate: "7200.00",
    employedDaysInPeriod: 0,
    isFullPeriodEmployed: true,
    commonHours: "0",
    ...over,
  });
}

describe("sueldo mensual", () => {
  it("mes completo: base = sueldo + presentismo 8,33%", () => {
    const c = calculatePayroll(SETTINGS, monthly());
    expect(c.baseAmount).toBe("1200000.00");
    expect(c.attendanceBonus).toBe("99960.00"); // 1.200.000 × 8,33%
    expect(c.netTotal).toBe("1299960.00");
    expect(c.presentismoLost).toBe(false);
  });

  it("ingreso a mitad de mes: prorrateo /30 por días empleado", () => {
    // Ingresó el 11 de noviembre (30 días): 20 días → 900.000 × 20/30
    const c = calculatePayroll(
      SETTINGS,
      monthly({
        baseRate: "900000.00",
        employedDaysInPeriod: 20,
        isFullPeriodEmployed: false,
      }),
    );
    expect(c.baseAmount).toBe("600000.00");
    expect(c.attendanceBonus).toBe("49980.00"); // 8,33% s/600.000
  });

  it("febrero completo cobra el sueldo entero (no 28/30)", () => {
    const c = calculatePayroll(SETTINGS, monthly({ employedDaysInPeriod: 28 }));
    expect(c.baseAmount).toBe("1200000.00");
  });
});

describe("pago por hora", () => {
  it("horas comunes + feriado al doble + presentismo sobre horas comunes", () => {
    const c = calculatePayroll(
      SETTINGS,
      hourly({
        commonHours: "120",
        holidayEntries: [{ quantity: "6", multiplier: "2" }],
      }),
    );
    expect(c.hoursAmount).toBe("864000.00"); // 120 × 7.200
    expect(c.holidaysAmount).toBe("86400.00"); // 6 × 7.200 × 2
    expect(c.attendanceBonus).toBe("71971.20"); // 8,33% s/864.000
    expect(c.netTotal).toBe("1022371.20");
    expect(c.holidayHours).toBe("6");
  });

  it("falta injustificada por hora no descuenta extra (no se cobran esas horas)", () => {
    const c = calculatePayroll(SETTINGS, hourly({ commonHours: "60", unjustifiedAbsences: 2 }));
    expect(c.absencesDeduction).toBe("0.00");
    expect(c.presentismoLost).toBe(true); // pero sí pierde presentismo
    expect(c.attendanceBonus).toBe("0.00");
  });
});

describe("feriado trabajado mensual", () => {
  it("extra = base/25 por feriado completo", () => {
    const c = calculatePayroll(
      SETTINGS,
      monthly({ holidayEntries: [{ quantity: "1", multiplier: "2" }] }),
    );
    expect(c.holidaysAmount).toBe("48000.00"); // 1.200.000 / 25
    expect(c.holidayDays).toBe("1");
  });

  it("media jornada suma la mitad", () => {
    const c = calculatePayroll(
      SETTINGS,
      monthly({ holidayEntries: [{ quantity: "0.5", multiplier: "2" }] }),
    );
    expect(c.holidaysAmount).toBe("24000.00");
    expect(c.holidayDays).toBe("0.5");
  });

  it("divisor configurable a 30", () => {
    const c = calculatePayroll(
      { ...SETTINGS, holidayDivisorMonthly: "30" },
      monthly({ holidayEntries: [{ quantity: "1", multiplier: "2" }] }),
    );
    expect(c.holidaysAmount).toBe("40000.00");
  });
});

describe("presentismo", () => {
  it("se pierde con 1 falta injustificada (máx 0) pero no con el tope exacto de tardanzas", () => {
    const withAbsence = calculatePayroll(SETTINGS, monthly({ unjustifiedAbsences: 1 }));
    expect(withAbsence.attendanceBonus).toBe("0.00");
    expect(withAbsence.presentismoLost).toBe(true);

    const threeLate = calculatePayroll(SETTINGS, monthly({ lateArrivals: 3 }));
    expect(threeLate.presentismoLost).toBe(false);
    expect(threeLate.attendanceBonus).toBe("99960.00");

    const fourLate = calculatePayroll(SETTINGS, monthly({ lateArrivals: 4 }));
    expect(fourLate.presentismoLost).toBe(true);
  });

  it("monto fijo cuando está configurado", () => {
    const c = calculatePayroll(
      { ...SETTINGS, attendanceBonusType: "fixed", attendanceBonusValue: "50000.00" },
      monthly(),
    );
    expect(c.attendanceBonus).toBe("50000.00");
  });

  it("monto fijo: por hora con 0 horas en el mes no lo cobra", () => {
    const fixed = { ...SETTINGS, attendanceBonusType: "fixed" as const, attendanceBonusValue: "50000.00" };
    const none = calculatePayroll(fixed, hourly({ commonHours: "0.00" }));
    expect(none.attendanceBonus).toBe("0.00");
    expect(none.netTotal).toBe("0.00");

    expect(calculatePayroll(fixed, hourly({ commonHours: "4" })).attendanceBonus).toBe("50000.00");
    const onlyHoliday = hourly({ holidayEntries: [{ quantity: "8", multiplier: "2" }] });
    expect(calculatePayroll(fixed, onlyHoliday).attendanceBonus).toBe("50000.00");
  });
});

describe("vacaciones y faltas (mensual)", () => {
  it("plus vacacional: ((base/25)−(base/30)) × días", () => {
    // base 750.000 → (30.000 − 25.000) = 5.000/día; 3 días → 15.000
    const c = calculatePayroll(
      SETTINGS,
      monthly({ baseRate: "750000.00", vacationDays: 3 }),
    );
    expect(c.vacationPlus).toBe("15000.00");
  });

  it("por hora no hay plus vacacional", () => {
    const c = calculatePayroll(SETTINGS, hourly({ commonHours: "10", vacationDays: 3 }));
    expect(c.vacationPlus).toBe("0.00");
  });

  it("descuento por falta injustificada: (base/30) × cantidad", () => {
    // 1.250.000 / 30 = 41.666,67 (redondeo por concepto)
    const c = calculatePayroll(
      SETTINGS,
      monthly({ baseRate: "1250000.00", unjustifiedAbsences: 1 }),
    );
    expect(c.absencesDeduction).toBe("41666.67");
    expect(c.attendanceBonus).toBe("0.00"); // pierde presentismo
  });
});

describe("SAC / aguinaldo", () => {
  const sacDue = (best: string | null, days: number) => ({
    due: true,
    bestRemuneration: best,
    daysEmployedInSemester: days,
  });

  it("semestre completo: 50% de la mejor remuneración", () => {
    const c = calculatePayroll(SETTINGS, monthly({ sac: sacDue("1200000.00", 181) }));
    expect(c.sacAmount).toBe("600000.00"); // 181 días se topa en 180 → 50%
  });

  it("proporcional por ingreso en el semestre: (best/2) × (90/180)", () => {
    const c = calculatePayroll(SETTINGS, monthly({ sac: sacDue("1200000.00", 90) }));
    expect(c.sacAmount).toBe("300000.00");
  });

  it("sin mejor remuneración conocida → SAC 0 y bandera de aviso", () => {
    const c = calculatePayroll(SETTINGS, monthly({ sac: sacDue(null, 180) }));
    expect(c.sacAmount).toBe("0.00");
    expect(c.sacMissingBestRemuneration).toBe(true);
    expect(c.sacBestRemunerationUsed).toBeNull();
  });

  it("si el mes no es de SAC, no liquida aunque haya datos", () => {
    const c = calculatePayroll(SETTINGS, monthly({ sac: { due: false, bestRemuneration: "1200000.00", daysEmployedInSemester: 180 } }));
    expect(c.sacAmount).toBe("0.00");
  });
});

describe("composición del neto", () => {
  it("suma bonos/otras sumas/ajuste manual y resta adelantos/otros descuentos", () => {
    const c = calculatePayroll(
      SETTINGS,
      monthly({
        performanceBonus: "20000.00",
        otherAdditions: "10000.00",
        advancesDeduction: "50000.00",
        otherDeductions: "2500.75",
        manualAdjustmentAmount: "-10000.00",
        unjustifiedAbsences: 1,
      }),
    );
    // base 1.200.000 − falta 40.000 − adelanto 50.000 − otro desc. 2.500,75
    // + bono 20.000 + otra suma 10.000 − ajuste manual 10.000; presentismo perdido
    expect(c.absencesDeduction).toBe("40000.00");
    expect(c.netTotal).toBe("1127499.25");
  });

  it("redondea cada concepto antes de sumar (sin deriva de float)", () => {
    const c = calculatePayroll(
      SETTINGS,
      monthly({
        baseRate: "1000000.00",
        employedDaysInPeriod: 1,
        isFullPeriodEmployed: false,
      }),
    );
    // 1.000.000/30 = 33.333,333… → 33.333,33; presentismo 8,33% s/33.333,33 = 2.776,67
    expect(c.baseAmount).toBe("33333.33");
    expect(c.attendanceBonus).toBe("2776.67");
  });
});

describe("SAC con el mes liquidado dentro del semestre", () => {
  const sac = (bestRemuneration: string | null, includeCurrentPeriod = true) => ({
    due: true,
    bestRemuneration,
    daysEmployedInSemester: 184,
    includeCurrentPeriod,
  });
  // 100 hs × 7.200 = 720.000 + 8,33% de presentismo = 779.976
  const december = (s: ReturnType<typeof sac>) =>
    calculatePayroll(SETTINGS, hourly({ commonHours: "100", sac: s }));

  it("usa el mes actual si supera a los meses cerrados", () => {
    const c = december(sac("600000.00"));
    expect(c.sacBestRemunerationUsed).toBe("779976.00");
    expect(c.sacAmount).toBe("389988.00");
  });

  it("conserva el mejor mes anterior si es mayor", () => {
    expect(december(sac("900000.00")).sacAmount).toBe("450000.00");
  });

  it("no compite cuando hay valor manual o el mes es de otro semestre", () => {
    expect(december(sac("600000.00", false)).sacAmount).toBe("300000.00");
    expect(december(sac(null, false)).sacMissingBestRemuneration).toBe(true);
  });
});
