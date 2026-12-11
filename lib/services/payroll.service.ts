import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/services/settings.service";
import { sumMoneyStrings } from "@/lib/money";
import { inclusiveDays } from "@/lib/dates";
import { cachedQuery, invalidateCache } from "@/lib/server-cache";
import { calculatePayroll, type EmployeePayrollInput } from "@/domain/payroll";
import { vacationDaysInPeriod } from "@/domain/vacation";

const DEC0 = "0.00";

export function periodRange(month: number, year: number) {
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 0)); // último día del mes
  return { start, end };
}

export function semesterRange(month: number, year: number) {
  // SAC en junio o julio → primer semestre (ene–jun); en diciembre → segundo semestre (jul–dic).
  // Para otros meses configurados: meses 1–7 → ene–jun, meses 8–12 → jul–dic.
  const firstHalf = month <= 7;
  const start = firstHalf
    ? new Date(Date.UTC(year, 0, 1))
    : new Date(Date.UTC(year, 6, 1));
  const end = firstHalf
    ? new Date(Date.UTC(year, 5, 30))
    : new Date(Date.UTC(year, 11, 31));
  return { start, end };
}

function employedOverlapDays(
  hireDate: Date,
  terminationDate: Date | null,
  rangeStart: Date,
  rangeEnd: Date,
): number {
  const start = hireDate > rangeStart ? hireDate : rangeStart;
  const end = terminationDate && terminationDate < rangeEnd ? terminationDate : rangeEnd;
  if (end < start) return 0;
  return inclusiveDays(start, end);
}

/** Haberes de un ítem según la definición de "mejor remuneración" (sin descuentos ni SAC). */
function grossOfItem(item: {
  baseAmount: Prisma.Decimal;
  hoursAmount: Prisma.Decimal;
  holidaysAmount: Prisma.Decimal;
  attendanceBonus: Prisma.Decimal;
  performanceBonus: Prisma.Decimal;
  otherAdditions: Prisma.Decimal;
  vacationPlus: Prisma.Decimal;
  manualAdjustmentAmount: Prisma.Decimal;
}): string {
  return sumMoneyStrings([
    item.baseAmount.toString(),
    item.hoursAmount.toString(),
    item.holidaysAmount.toString(),
    item.attendanceBonus.toString(),
    item.performanceBonus.toString(),
    item.otherAdditions.toString(),
    item.vacationPlus.toString(),
    item.manualAdjustmentAmount.toString(),
  ]);
}

export async function listPayrolls() {
  return cachedQuery(
    "payroll:list",
    ["payroll"],
    async () => {
      const payrolls = await prisma.payroll.findMany({
        orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
        include: {
          items: {
            select: { netTotal: true, paidCash: true, paidTransfer: true },
          },
          _count: { select: { items: true } },
        },
      });
      return payrolls.map((p) => {
        const net = sumMoneyStrings(p.items.map((i) => i.netTotal.toString()));
        const paid = sumMoneyStrings([
          ...p.items.map((i) => i.paidCash.toString()),
          ...p.items.map((i) => i.paidTransfer.toString()),
        ]);
        const pending = sumMoneyStrings([net, `-${paid}`]);
        const { items, ...rest } = p;
        void items;
        return { ...rest, employeeCount: p._count.items, netTotal: net, paidTotal: paid, pendingTotal: pending };
      });
    },
    60_000,
  );
}

export async function getPayrollById(id: string) {
  return cachedQuery(
    `payroll:detail:${id}`,
    ["payroll", "employees", "branches"],
    () =>
      prisma.payroll.findUnique({
        where: { id },
        include: {
          items: {
            include: {
              employee: { include: { branch: { select: { id: true, name: true } } } },
              payments: { orderBy: { createdAt: "desc" } },
            },
            orderBy: { employee: { fullName: "asc" } },
          },
        },
      }),
    60_000,
  );
}

export async function getPayrollByPeriod(month: number, year: number) {
  const payroll = await prisma.payroll.findUnique({
    where: { periodMonth_periodYear: { periodMonth: month, periodYear: year } },
    select: { id: true },
  });
  return payroll;
}

/**
 * Genera (o recalcula) la pre-liquidación de un período.
 * - Solo borradores: si el período está cerrado, lanza error.
 * - Al recalcular conserva ajuste manual, nota y override de SAC de cada empleado.
 * - La mejor remuneración del SAC sale de las liquidaciones CERRADAS del semestre;
 *   si no hay, se usa el override cargado a mano.
 */
export async function generatePayroll(month: number, year: number) {
  const settings = await getSettings();
  const { start: periodStart, end: periodEnd } = periodRange(month, year);
  const sacDue = settings.sacMonths.includes(month);
  const semester = semesterRange(month, year);

  const result = await prisma.$transaction(async (tx) => {
    let payroll = await tx.payroll.findUnique({
      where: { periodMonth_periodYear: { periodMonth: month, periodYear: year } },
    });
    if (payroll?.status === "closed") {
      throw new Error("Ese período ya está cerrado: no se puede recalcular.");
    }
    if (!payroll) {
      payroll = await tx.payroll.create({
        data: { periodMonth: month, periodYear: year, status: "draft" },
      });
    }

    // Ajustes manuales existentes (se conservan al recalcular)
    const existingItems = await tx.payrollItem.findMany({
      where: { payrollId: payroll.id },
      select: {
        employeeId: true,
        manualAdjustmentAmount: true,
        manualAdjustmentNotes: true,
        sacBestRemunerationOverride: true,
      },
    });
    const preserved = new Map(existingItems.map((i) => [i.employeeId, i]));

    await tx.payrollItem.deleteMany({ where: { payrollId: payroll.id } });

    const employees = await tx.employee.findMany({
      where: {
        hireDate: { lte: periodEnd },
        OR: [{ terminationDate: null }, { terminationDate: { gte: periodStart } }],
      },
      include: { branch: { select: { id: true, name: true } } },
      orderBy: { fullName: "asc" },
    });
    const employeeIds = employees.map((e) => e.id);

    const [attendances, vacations, advances, holidays, priorItems] = await Promise.all([
      tx.scheduleAttendance.findMany({
        where: {
          employeeId: { in: employeeIds },
          date: { gte: periodStart, lte: periodEnd },
        },
        orderBy: { date: "asc" },
      }),
      tx.vacationRecord.findMany({
        where: {
          employeeId: { in: employeeIds },
          startDate: { lte: periodEnd },
          endDate: { gte: periodStart },
        },
      }),
      tx.advanceBonus.findMany({
        where: {
          employeeId: { in: employeeIds },
          periodMonth: month,
          periodYear: year,
        },
      }),
      tx.holiday.findMany({
        where: { date: { gte: periodStart, lte: periodEnd } },
      }),
      sacDue
        ? tx.payrollItem.findMany({
            where: {
              employeeId: { in: employeeIds },
              payroll: {
                status: "closed",
                periodYear: year,
                periodMonth: {
                  gte: semester.start.getUTCMonth() + 1,
                  lte: semester.end.getUTCMonth() + 1,
                },
                NOT: { periodMonth: month, periodYear: year },
              },
            },
            select: {
              employeeId: true,
              baseAmount: true, hoursAmount: true, holidaysAmount: true,
              attendanceBonus: true, performanceBonus: true, otherAdditions: true,
              vacationPlus: true, manualAdjustmentAmount: true,
            },
          })
        : Promise.resolve([]),
    ]);

    // Multiplicador por fecha: el mayor entre los feriados de ese día.
    const holidayMultiplierByISO = new Map<string, string>();
    for (const h of holidays) {
      const key = h.date.toISOString().slice(0, 10);
      const prev = holidayMultiplierByISO.get(key);
      if (!prev || Number(h.multiplier.toString()) > Number(prev)) {
        holidayMultiplierByISO.set(key, h.multiplier.toString());
      }
    }

    const bestByEmployee = new Map<string, string>();
    if (sacDue) {
      for (const item of priorItems) {
        const gross = grossOfItem(item);
        const prev = bestByEmployee.get(item.employeeId);
        if (!prev || Number(gross) > Number(prev)) bestByEmployee.set(item.employeeId, gross);
      }
    }

    const rowsToCreate: Prisma.PayrollItemCreateManyInput[] = [];
    for (const emp of employees) {
      const empAtt = attendances.filter((a) => a.employeeId === emp.id);
      const worked = empAtt.filter((a) => a.status === "worked");

      let commonHours = DEC0;
      const holidayEntries: { quantity: string; multiplier: string }[] = [];
      for (const a of worked) {
        const iso = a.date.toISOString().slice(0, 10);
        const isHoliday = a.isHoliday || holidayMultiplierByISO.has(iso);
        const multiplier = holidayMultiplierByISO.get(iso) ?? "2";
        if (emp.payType === "hourly") {
          const hrs = a.hoursWorked?.toString() ?? DEC0;
          if (isHoliday) holidayEntries.push({ quantity: hrs, multiplier });
          else commonHours = sumMoneyStrings([commonHours, hrs]);
        } else if (isHoliday) {
          holidayEntries.push({
            quantity: a.holidayFraction.toString(),
            multiplier,
          });
        }
      }

      const empAdvances = advances.filter((x) => x.employeeId === emp.id);
      const sumByType = (types: string[]) =>
        sumMoneyStrings(
          empAdvances.filter((x) => types.includes(x.type)).map((x) => x.amount.toString()),
        );

      const vacationDays = vacations
        .filter((v) => v.employeeId === emp.id)
        .reduce(
          (sum, v) => sum + vacationDaysInPeriod(v.startDate, v.endDate, periodStart, periodEnd),
          0,
        );

      const employedDays = employedOverlapDays(emp.hireDate, emp.terminationDate, periodStart, periodEnd);
      const isFull = emp.hireDate <= periodStart && (!emp.terminationDate || emp.terminationDate >= periodEnd);

      const kept = preserved.get(emp.id);
      const override = kept?.sacBestRemunerationOverride?.toString() ?? null;
      const best = sacDue ? (override ?? bestByEmployee.get(emp.id) ?? null) : null;

      const engineInput: EmployeePayrollInput = {
        payType: emp.payType,
        baseRate: emp.baseRate.toString(),
        employedDaysInPeriod: employedDays,
        isFullPeriodEmployed: isFull,
        workedRecordDays: worked.length,
        commonHours,
        holidayEntries,
        unjustifiedAbsences: empAtt.filter((a) => a.status === "absent_unjustified").length,
        lateArrivals: worked.filter((a) => a.lateMinutes > 0).length,
        vacationDays,
        performanceBonus: sumByType(["performance_bonus"]),
        otherAdditions: sumByType(["other_addition"]),
        advancesDeduction: sumByType(["advance"]),
        otherDeductions: sumByType(["other_deduction"]),
        manualAdjustmentAmount: kept?.manualAdjustmentAmount.toString() ?? DEC0,
        sac: {
          due: sacDue,
          bestRemuneration: best,
          daysEmployedInSemester: employedOverlapDays(
            emp.hireDate,
            emp.terminationDate,
            semester.start,
            semester.end,
          ),
        },
      };

      const calc = calculatePayroll(
        {
          attendanceBonusType: settings.attendanceBonusType,
          attendanceBonusValue: settings.attendanceBonusValue.toString(),
          maxUnjustifiedAbsences: settings.maxUnjustifiedAbsences,
          maxLateArrivals: settings.maxLateArrivals,
          holidayDivisorMonthly: settings.holidayDivisorMonthly.toString(),
        },
        engineInput,
      );

      rowsToCreate.push({
        payrollId: payroll.id,
        employeeId: emp.id,
        branchId: emp.branch.id,
        branchName: emp.branch.name,
        payTypeSnapshot: emp.payType,
        baseRateSnapshot: emp.baseRate,
        workedDays: calc.workedDays,
        hoursWorked: calc.hoursWorked,
        holidayHours: calc.holidayHours,
        holidayDays: calc.holidayDays,
        unjustifiedAbsences: calc.unjustifiedAbsences,
        lateArrivals: calc.lateArrivals,
        vacationDays: calc.vacationDays,
        baseAmount: calc.baseAmount,
        hoursAmount: calc.hoursAmount,
        holidaysAmount: calc.holidaysAmount,
        attendanceBonus: calc.attendanceBonus,
        performanceBonus: calc.performanceBonus,
        otherAdditions: calc.otherAdditions,
        vacationPlus: calc.vacationPlus,
        sacAmount: calc.sacAmount,
        sacBestRemunerationOverride: override,
        absencesDeduction: calc.absencesDeduction,
        advancesDeduction: calc.advancesDeduction,
        otherDeductions: calc.otherDeductions,
        manualAdjustmentAmount: calc.manualAdjustmentAmount,
        manualAdjustmentNotes: kept?.manualAdjustmentNotes ?? null,
        netTotal: calc.netTotal,
      });
    }

    if (rowsToCreate.length > 0) {
      await tx.payrollItem.createMany({ data: rowsToCreate });
    }

    return { payroll, itemCount: rowsToCreate.length };
  });
  invalidateCache("payroll");
  return result;
}

/**
 * Actualiza ajuste manual / nota / override de SAC de un ítem en borrador y
 * recalcula el período completo (conservando los demás ajustes).
 */
export async function updateDraftItemAdjustment(
  payrollId: string,
  itemId: string,
  patch: {
    manualAdjustmentAmount: string;
    manualAdjustmentNotes: string | null;
    sacBestRemunerationOverride: string | null;
  },
) {
  const payroll = await prisma.payroll.findUnique({ where: { id: payrollId } });
  if (!payroll) throw new Error("La liquidación no existe.");
  if (payroll.status === "closed") {
    throw new Error("La liquidación está cerrada: solo se pueden registrar pagos.");
  }
  const item = await prisma.payrollItem.findUnique({ where: { id: itemId } });
  if (!item || item.payrollId !== payrollId) throw new Error("El ítem no existe en esta liquidación.");

  await prisma.payrollItem.update({ where: { id: itemId }, data: patch });
  return generatePayroll(payroll.periodMonth, payroll.periodYear);
}

/** Cierra el período: congela los cálculos; solo quedan editables los pagos. */
export async function closePayroll(payrollId: string) {
  const payroll = await prisma.payroll.findUnique({ where: { id: payrollId } });
  if (!payroll) throw new Error("La liquidación no existe.");
  if (payroll.status === "closed") throw new Error("La liquidación ya estaba cerrada.");
  const count = await prisma.payrollItem.count({ where: { payrollId } });
  if (count === 0) {
    throw new Error("No hay ítems para cerrar: generá primero la pre-liquidación.");
  }
  const closed = await prisma.payroll.update({
    where: { id: payrollId },
    data: { status: "closed", closedAt: new Date() },
  });
  invalidateCache("payroll");
  return closed;
}

function paymentStatusFor(net: string, paidCash: string, paidTransfer: string) {
  const paid = Number(sumMoneyStrings([paidCash, paidTransfer]));
  const netNum = Number(net);
  if (paid <= 0) return "pending" as const;
  if (paid >= netNum) return "paid" as const;
  return "partial" as const;
}

async function assertClosedItem(payrollId: string, itemId: string) {
  const payroll = await prisma.payroll.findUnique({ where: { id: payrollId } });
  if (!payroll) throw new Error("La liquidación no existe.");
  if (payroll.status !== "closed") {
    throw new Error("Primero cerrá la liquidación para registrar pagos.");
  }
  const item = await prisma.payrollItem.findUnique({
    where: { id: itemId },
    include: { employee: { select: { preferredPaymentMethod: true, fullName: true } } },
  });
  if (!item || item.payrollId !== payrollId) throw new Error("El ítem no existe en esta liquidación.");
  return item;
}

/** Registra un pago parcial/total (montos adicionales en efectivo y/o transferencia) con auditoría. */
export async function registerPayment(
  payrollId: string,
  itemId: string,
  delta: { cash: string; transfer: string },
  notes: string | null = null,
) {
  const item = await assertClosedItem(payrollId, itemId);
  const cashDelta = Number(delta.cash);
  const transferDelta = Number(delta.transfer);
  if (!Number.isFinite(cashDelta) || cashDelta < 0 || !Number.isFinite(transferDelta) || transferDelta < 0) {
    throw new Error("Los montos a pagar no pueden ser negativos.");
  }
  if (cashDelta === 0 && transferDelta === 0) {
    throw new Error("Indicá un monto mayor a 0 en efectivo o transferencia.");
  }
  const newCash = sumMoneyStrings([item.paidCash.toString(), delta.cash]);
  const newTransfer = sumMoneyStrings([item.paidTransfer.toString(), delta.transfer]);
  const paidTotal = Number(sumMoneyStrings([newCash, newTransfer]));
  const net = Number(item.netTotal.toString());
  if (net > 0 && paidTotal > net) {
    const remaining = sumMoneyStrings([item.netTotal.toString(), `-${sumMoneyStrings([item.paidCash.toString(), item.paidTransfer.toString()])}`]);
    throw new Error(`El pago supera el neto a cobrar. Restan ${remaining} ARS.`);
  }
  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.payrollItem.update({
      where: { id: itemId },
      data: {
        paidCash: newCash,
        paidTransfer: newTransfer,
        paymentStatus: paymentStatusFor(item.netTotal.toString(), newCash, newTransfer),
      },
    });
    await tx.payrollPayment.create({
      data: {
        payrollItemId: itemId,
        cashAmount: cashDelta > 0 ? delta.cash : DEC0,
        transferAmount: transferDelta > 0 ? delta.transfer : DEC0,
        notes: notes?.trim() || null,
      },
    });
    return updated;
  });
  invalidateCache("payroll");
  return result;
}

/**
 * Anula o corrige un pago ya registrado (movimiento negativo auditado en PayrollPayment).
 * Valida que el saldo por canal nunca quede negativo y recalcula paymentStatus.
 */
export async function reversePayment(
  payrollId: string,
  itemId: string,
  delta: { cash: string; transfer: string },
  notes: string,
) {
  const item = await assertClosedItem(payrollId, itemId);
  const cleanNotes = notes.trim();
  if (!cleanNotes) {
    throw new Error("Indicá el motivo de la anulación o corrección.");
  }
  const cashDelta = Number(delta.cash);
  const transferDelta = Number(delta.transfer);
  if (!Number.isFinite(cashDelta) || cashDelta < 0 || !Number.isFinite(transferDelta) || transferDelta < 0) {
    throw new Error("Los montos a anular deben ser positivos (ej. 50.000,00).");
  }
  if (cashDelta === 0 && transferDelta === 0) {
    throw new Error("Indicá un monto mayor a 0 para anular en efectivo o transferencia.");
  }

  const newCash = sumMoneyStrings([item.paidCash.toString(), `-${delta.cash}`]);
  const newTransfer = sumMoneyStrings([item.paidTransfer.toString(), `-${delta.transfer}`]);
  if (Number(newCash) < 0) {
    throw new Error(
      `No podés anular más efectivo del pagado (${item.paidCash.toString()} ARS).`,
    );
  }
  if (Number(newTransfer) < 0) {
    throw new Error(
      `No podés anular más transferencia de la pagada (${item.paidTransfer.toString()} ARS).`,
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.payrollItem.update({
      where: { id: itemId },
      data: {
        paidCash: newCash,
        paidTransfer: newTransfer,
        paymentStatus: paymentStatusFor(item.netTotal.toString(), newCash, newTransfer),
      },
    });
    await tx.payrollPayment.create({
      data: {
        payrollItemId: itemId,
        cashAmount: cashDelta > 0 ? `-${delta.cash}` : DEC0,
        transferAmount: transferDelta > 0 ? `-${delta.transfer}` : DEC0,
        notes: cleanNotes,
      },
    });
    return updated;
  });
  invalidateCache("payroll");
  return result;
}

/** Anula todos los pagos registrados en el ítem y lo devuelve a estado pendiente. */
export async function resetItemPayments(
  payrollId: string,
  itemId: string,
  notes: string,
) {
  const item = await assertClosedItem(payrollId, itemId);
  const paidCash = item.paidCash.toString();
  const paidTransfer = item.paidTransfer.toString();
  if (Number(paidCash) === 0 && Number(paidTransfer) === 0) {
    throw new Error("Este ítem no tiene pagos registrados para anular.");
  }
  return reversePayment(
    payrollId,
    itemId,
    { cash: paidCash, transfer: paidTransfer },
    notes,
  );
}

/**
 * Marca el sueldo como pagado completo según la preferencia del empleado:
 * efectivo → todo en efectivo; transferencia → todo por transferencia;
 * mixto → hay que indicar el reparto con el formulario de pagos.
 */
export async function markFullyPaid(payrollId: string, itemId: string) {
  const item = await assertClosedItem(payrollId, itemId);
  const alreadyPaid = sumMoneyStrings([
    item.paidCash.toString(),
    item.paidTransfer.toString(),
  ]);
  const remaining = sumMoneyStrings([item.netTotal.toString(), `-${alreadyPaid}`]);
  if (Number(remaining) <= 0) {
    throw new Error("Este sueldo ya está pagado por completo.");
  }
  const method = item.employee.preferredPaymentMethod;
  if (method === "mixed") {
    throw new Error(
      "El empleado cobra en forma mixta: indicá cuánto va en efectivo y cuánto por transferencia en el formulario de pagos.",
    );
  }
  return registerPayment(
    payrollId,
    itemId,
    {
      cash: method === "cash" ? remaining : DEC0,
      transfer: method === "transfer" ? remaining : DEC0,
    },
    "Pago completo",
  );
}
