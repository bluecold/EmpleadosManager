import type {
  EmployeeRole,
  PayType,
  PreferredPaymentMethod,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { roundMoney } from "@/lib/money";
import { todayDbDate } from "@/lib/dates";
import { cachedQuery, invalidateCache } from "@/lib/server-cache";

export interface EmployeeInput {
  fullName: string;
  dni: string;
  phone: string | null;
  birthDate: Date | null;
  address: string | null;
  hireDate: Date;
  terminationDate: Date | null;
  branchId: string;
  role: EmployeeRole;
  payType: PayType;
  /** String normalizado para Decimal. Mensual: $/mes. Por hora: $/hora. */
  baseRate: string;
  paymentAlias: string | null;
  preferredPaymentMethod: PreferredPaymentMethod;
  defaultShift: string | null;
  /** String normalizado para Decimal, o null. */
  defaultHours: string | null;
  active: boolean;
}

export interface UpdateEmployeeInput extends EmployeeInput {
  /** Fecha efectiva si cambia el sueldo (default: hoy). */
  salaryEffectiveDate: Date | null;
  salaryNotes: string | null;
}

export interface EmployeeFilters {
  search?: string;
  branchId?: string;
  /** "active" | "inactive" | "all" */
  status?: string;
}

const employeeInclude = {
  branch: { select: { id: true, name: true, active: true } },
} as const;

export async function listEmployees(filters: EmployeeFilters = {}) {
  const key = `employees:list:${filters.branchId ?? ""}:${filters.status ?? ""}:${(filters.search ?? "").trim().toLowerCase()}`;
  return cachedQuery(
    key,
    ["employees", "branches"],
    () => {
      const where: Record<string, unknown> = {};
      if (filters.branchId) where.branchId = filters.branchId;
      if (filters.status === "active") where.active = true;
      if (filters.status === "inactive") where.active = false;
      if (filters.search?.trim()) {
        const q = filters.search.trim();
        where.OR = [
          { fullName: { contains: q, mode: "insensitive" } },
          { dni: { contains: q.replace(/\D/g, "") || q } },
        ];
      }
      return prisma.employee.findMany({
        where,
        orderBy: [{ active: "desc" }, { fullName: "asc" }],
        include: employeeInclude,
      });
    },
    120_000,
  );
}

export async function getEmployee(id: string) {
  return cachedQuery(
    `employees:detail:${id}`,
    ["employees", "branches", "attendance", "vacations", "advances", "payroll", "planning"],
    () =>
      prisma.employee.findUnique({
        where: { id },
        include: {
          branch: true,
          salaryHistory: { orderBy: { effectiveDate: "desc" } },
          workSchedules: { orderBy: { effectiveFrom: "desc" } },
          _count: {
            select: { attendances: true, vacations: true, advances: true, payrollItems: true },
          },
        },
      }),
    60_000,
  );
}

function validateInput(input: EmployeeInput): void {
  if (!input.fullName.trim()) throw new Error("El nombre completo es obligatorio.");
  if (!/^[0-9]{7,8}$/.test(input.dni)) {
    throw new Error("El DNI debe tener 7 u 8 dígitos.");
  }
  const rate = Number(input.baseRate);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error("El sueldo base / valor hora debe ser mayor a 0.");
  }
  if (input.birthDate && input.birthDate >= input.hireDate) {
    throw new Error("La fecha de nacimiento debe ser anterior a la fecha de ingreso.");
  }
  if (input.terminationDate && input.terminationDate < input.hireDate) {
    throw new Error("La fecha de baja no puede ser anterior a la fecha de ingreso.");
  }
  if (input.defaultHours != null) {
    const h = Number(input.defaultHours);
    if (!Number.isFinite(h) || h <= 0 || h > 24) {
      throw new Error("Las horas habituales por jornada deben estar entre 0 y 24.");
    }
  }
}

async function assertDniAvailable(dni: string, excludeId?: string) {
  const clash = await prisma.employee.findFirst({
    where: { dni, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true },
  });
  if (clash) throw new Error(`Ya existe un empleado con DNI ${dni}.`);
}

async function assertBranchExists(branchId: string) {
  const branch = await prisma.branch.findUnique({
    where: { id: branchId },
    select: { id: true },
  });
  if (!branch) throw new Error("La sucursal seleccionada no existe.");
}

export async function createEmployee(input: EmployeeInput) {
  validateInput(input);
  await assertDniAvailable(input.dni);
  await assertBranchExists(input.branchId);
  const created = await prisma.employee.create({ data: input, include: employeeInclude });
  invalidateCache("employees", "branches", "attendance", "vacations", "advances", "payroll");
  return created;
}

/**
 * Edita el legajo. Si cambia `baseRate`, registra automáticamente el aumento
 * en SalaryHistory (misma transacción), con la fecha efectiva indicada o hoy.
 */
export async function updateEmployee(id: string, input: UpdateEmployeeInput) {
  validateInput(input);
  await assertDniAvailable(input.dni, id);

  const updated = await prisma.$transaction(async (tx) => {
    const current = await tx.employee.findUnique({ where: { id } });
    if (!current) throw new Error("El empleado no existe.");

    const rateChanged =
      roundMoney(current.baseRate.toString()) !== roundMoney(input.baseRate);

    const row = await tx.employee.update({
      where: { id },
      data: {
        fullName: input.fullName,
        dni: input.dni,
        phone: input.phone,
        birthDate: input.birthDate,
        address: input.address,
        hireDate: input.hireDate,
        terminationDate: input.terminationDate,
        branchId: input.branchId,
        role: input.role,
        payType: input.payType,
        baseRate: input.baseRate,
        paymentAlias: input.paymentAlias,
        preferredPaymentMethod: input.preferredPaymentMethod,
        defaultShift: input.defaultShift,
        defaultHours: input.defaultHours,
        active: input.active,
      },
      include: employeeInclude,
    });

    if (rateChanged) {
      await tx.salaryHistory.create({
        data: {
          employeeId: id,
          previousRate: current.baseRate,
          newRate: input.baseRate,
          effectiveDate: input.salaryEffectiveDate ?? todayDbDate(),
          notes: input.salaryNotes,
        },
      });
    }
    return row;
  });
  invalidateCache("employees", "branches", "attendance", "vacations", "advances", "payroll");
  return updated;
}

/**
 * Registra un aumento puntual: actualiza `baseRate` y crea el registro en
 * SalaryHistory de forma atómica.
 */
export async function registerSalaryRaise(
  employeeId: string,
  newRate: string,
  effectiveDate: Date,
  notes: string | null,
) {
  const rate = Number(newRate);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error("El nuevo sueldo / valor hora debe ser mayor a 0.");
  }
  const updated = await prisma.$transaction(async (tx) => {
    const current = await tx.employee.findUnique({ where: { id: employeeId } });
    if (!current) throw new Error("El empleado no existe.");
    if (roundMoney(current.baseRate.toString()) === roundMoney(newRate)) {
      throw new Error("El nuevo monto es igual al sueldo actual.");
    }
    const row = await tx.employee.update({
      where: { id: employeeId },
      data: { baseRate: newRate },
    });
    await tx.salaryHistory.create({
      data: {
        employeeId,
        previousRate: current.baseRate,
        newRate,
        effectiveDate,
        notes,
      },
    });
    return row;
  });
  invalidateCache("employees", "payroll");
  return updated;
}

/** Baja: marca inactivo y fija la fecha de baja indicada. */
export async function deactivateEmployee(id: string, terminationDate: Date) {
  const emp = await prisma.employee.findUnique({ where: { id } });
  if (!emp) throw new Error("El empleado no existe.");
  if (terminationDate < emp.hireDate) {
    throw new Error("La fecha de baja no puede ser anterior a la fecha de ingreso.");
  }
  const updated = await prisma.employee.update({
    where: { id },
    data: { active: false, terminationDate },
  });
  invalidateCache("employees", "branches", "attendance", "vacations", "advances", "payroll");
  return updated;
}

/** Reactivación: activo y sin fecha de baja. */
export async function reactivateEmployee(id: string) {
  const updated = await prisma.employee.update({
    where: { id },
    data: { active: true, terminationDate: null },
  });
  invalidateCache("employees", "branches", "attendance", "vacations", "advances", "payroll");
  return updated;
}
