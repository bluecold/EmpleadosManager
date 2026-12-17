import { describe, expect, it } from "vitest";

import {
  allocatePayrollBranchShares,
  analyzeBranchMonthCoverage,
  buildMonFriWeeklyPattern,
  computeCompensatoryBalance,
  computeHoursFromTimeRange,
  resolveDayFromSchedule,
  resolveEffectiveSchedule,
  resolvePayableAttendanceHours,
  timeRangesOverlap,
} from "./schedules";

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("domain/schedules — horarios y solapamientos", () => {
  it("calcula horas entre entrada y salida (incluyendo media hora)", () => {
    expect(computeHoursFromTimeRange("10:00", "17:00")).toBe("7.00");
    expect(computeHoursFromTimeRange("09:00", "13:00")).toBe("4.00");
    expect(computeHoursFromTimeRange("08:30", "15:00")).toBe("6.50");
    expect(computeHoursFromTimeRange("bad", "15:00")).toBeNull();
  });

  it("detecta solapamiento entre turnos de shopping (10-17 y 15-22)", () => {
    expect(timeRangesOverlap("10:00", "17:00", "15:00", "22:00")).toBe(true);
    expect(timeRangesOverlap("08:00", "15:00", "15:00", "22:00")).toBe(false);
  });
});

describe("domain/schedules — vigencia histórica y resolución diaria", () => {
  it("resuelve cambio de régimen de administrativo de 4 hs a 6 hs entre meses", () => {
    const schedules = [
      {
        effectiveFrom: d("2026-03-01"),
        kind: "fixed_weekly" as const,
        dailyHours: "4.00",
        shiftLabel: "Admin 4h",
        startTime: "09:00",
        endTime: "13:00",
        restWeekday: 0,
        weeklyPattern: buildMonFriWeeklyPattern("4.00", "09:00", "Admin 4h"),
      },
      {
        effectiveFrom: d("2026-05-01"),
        kind: "fixed_weekly" as const,
        dailyHours: "6.00",
        shiftLabel: "Admin 6h",
        startTime: "09:00",
        endTime: "15:00",
        restWeekday: 0,
        weeklyPattern: buildMonFriWeeklyPattern("6.00", "09:00", "Admin 6h"),
      },
    ];

    const aprilSched = resolveEffectiveSchedule(schedules, d("2026-04-15"))!;
    expect(resolveDayFromSchedule(aprilSched, d("2026-04-15"))).toEqual({
      status: "work",
      plannedHours: "4.00",
      shiftLabel: "Admin 4h",
      startTime: "09:00",
      endTime: "13:00",
    });
    // Sábado de abril -> franco automático
    expect(resolveDayFromSchedule(aprilSched, d("2026-04-18")).status).toBe("day_off");

    const maySched = resolveEffectiveSchedule(schedules, d("2026-05-04"))!;
    expect(resolveDayFromSchedule(maySched, d("2026-05-04"))).toEqual({
      status: "work",
      plannedHours: "6.00",
      shiftLabel: "Admin 6h",
      startTime: "09:00",
      endTime: "15:00",
    });
  });

  it("aplica franco entre semana y domingo medio día en sucursal 3 para vendedor 6x1", () => {
    const sellerSchedule = {
      effectiveFrom: d("2026-05-01"),
      kind: "rotating_6x1" as const,
      dailyHours: "7.00",
      shiftLabel: "Mañana",
      startTime: "08:00",
      endTime: "15:00",
      restWeekday: 3, // Miércoles de franco (trabaja todos los domingos del mes)
      weeklyPattern: null,
    };
    const branch3Templates = [
      {
        name: "Mañana",
        startTime: "08:00",
        endTime: "15:00",
        hours: "7.00",
        daysOfWeek: [1, 2, 3, 4, 5, 6],
      },
      {
        name: "Domingo ½ día",
        startTime: "09:00",
        endTime: "13:00",
        hours: "4.00",
        daysOfWeek: [0],
      },
    ];

    // Miércoles 2026-05-06 -> Franco
    expect(resolveDayFromSchedule(sellerSchedule, d("2026-05-06"), branch3Templates)).toEqual({
      status: "day_off",
      plannedHours: "0.00",
      shiftLabel: null,
      startTime: null,
      endTime: null,
    });

    // Jueves 2026-05-07 -> 7 hs Mañana
    expect(resolveDayFromSchedule(sellerSchedule, d("2026-05-07"), branch3Templates)).toEqual({
      status: "work",
      plannedHours: "7.00",
      shiftLabel: "Mañana",
      startTime: "08:00",
      endTime: "15:00",
    });

    // Domingo 2026-05-10 -> 4 hs Domingo ½ día automático
    expect(resolveDayFromSchedule(sellerSchedule, d("2026-05-10"), branch3Templates)).toEqual({
      status: "work",
      plannedHours: "4.00",
      shiftLabel: "Domingo ½ día",
      startTime: "09:00",
      endTime: "13:00",
    });
  });
});

describe("domain/schedules — banco de horas/francos compensatorios", () => {
  it("descuenta horas enviadas al banco y paga horas cuando toma franco compensatorio", () => {
    // Trabajó 7 hs en su franco y las guarda para compensar -> 0 hs pagadas hoy, +7 al banco
    expect(
      resolvePayableAttendanceHours({
        status: "worked",
        hoursWorked: "7.00",
        bankedHours: "7.00",
        compensatedHours: "0",
      }),
    ).toEqual({ payableHours: "0.00", bankDelta: "7.00" });

    // Luego se toma franco compensatorio de 7 hs -> 7 hs pagables, -7 del banco
    expect(
      resolvePayableAttendanceHours({
        status: "compensatory_off",
        hoursWorked: null,
        bankedHours: "0",
        compensatedHours: "7.00",
      }),
    ).toEqual({ payableHours: "7.00", bankDelta: "-7.00" });

    const summary = computeCompensatoryBalance({
      attendances: [
        { status: "worked", bankedHours: "7.00", compensatedHours: "0" },
        { status: "worked", bankedHours: "2.50", compensatedHours: "0" },
        { status: "compensatory_off", bankedHours: "0", compensatedHours: "7.00" },
      ],
      adjustments: [{ hoursDelta: "1.50" }],
    });
    expect(summary).toEqual({
      totalBanked: "9.50",
      totalCompensated: "7.00",
      totalAdjusted: "1.50",
      balanceHours: "4.00",
    });
  });
});

describe("domain/schedules — prorrateo exacto por sucursal", () => {
  it("reparte haberes, descuentos y neto al centavo entre múltiples sucursales", () => {
    const shares = allocatePayrollBranchShares({
      buckets: [
        { branchId: "b1", branchName: "Shopping 1", hours: "140.00" }, // 80%
        { branchId: "b2", branchName: "Local Calle", hours: "35.00" }, // 20%
      ],
      fallbackBranch: { branchId: "b1", branchName: "Shopping 1" },
      haberes: "1000000.01",
      descuentos: "50000.01",
      manualAdjustment: "0.00",
      netTotal: "950000.00",
    });

    expect(shares).toHaveLength(2);
    expect(shares[0].shareRatio).toBe("0.800000");
    expect(shares[1].shareRatio).toBe("0.200000");

    const sumNet = (Number(shares[0].netAmount) + Number(shares[1].netAmount)).toFixed(2);
    expect(sumNet).toBe("950000.00");

    // Invariante horizontal en cada fila: haberes - descuentos + manual = neto
    for (const s of shares) {
      const check = (
        Number(s.haberesAmount) -
        Number(s.descuentosAmount) +
        Number(s.manualAdjustment)
      ).toFixed(2);
      expect(check).toBe(s.netAmount);
    }
  });
});

describe("domain/schedules — alertas de cobertura mensual", () => {
  it("detecta días sin cobertura y rachas mayores a 6 días seguidos sin franco", () => {
    const shifts = Array.from({ length: 8 }, (_, idx) => ({
      employeeId: "e1",
      employeeName: "Lucas Fernández",
      branchId: "b1",
      date: d(`2026-05-0${idx + 1}`),
      status: "work" as const,
      shiftLabel: "Mañana",
      startTime: "10:00",
      endTime: "17:00",
      plannedHours: "7.00",
    }));

    const analysis = analyzeBranchMonthCoverage({
      month: 5,
      year: 2026,
      branchId: "b1",
      shifts,
    });

    expect(analysis.consecutiveWorkAlerts).toEqual([
      { employeeId: "e1", employeeName: "Lucas Fernández", maxStreak: 8 },
    ]);
    expect(analysis.uncoveredDates.length).toBe(31 - 8);

    // De vacaciones 3 de esos días: no cubre la sucursal y se corta la racha.
    const first = shifts[0].date;
    const withVacation = analyzeBranchMonthCoverage({
      month: 5,
      year: 2026,
      branchId: "b1",
      shifts,
      vacations: [
        { employeeId: "e1", startDate: first, endDate: new Date(first.getTime() + 2 * 86_400_000) },
      ],
    });
    expect(withVacation.consecutiveWorkAlerts).toEqual([]);
    expect(withVacation.uncoveredDates.length).toBe(31 - 5);
  });
});
