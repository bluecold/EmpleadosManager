"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type {
  EmployeeRole,
  PayType,
  PreferredPaymentMethod,
} from "@prisma/client";

import { requireAdmin } from "@/lib/auth-guard";
import { errorState, formString, type ActionState } from "@/lib/action-utils";
import { parseDateInput, todayDbDate } from "@/lib/dates";
import {
  cleanPhone,
  normalizeDni,
  parseArAmount,
} from "@/lib/validation";
import {
  createEmployee,
  deactivateEmployee,
  reactivateEmployee,
  registerSalaryRaise,
  updateEmployee,
  type EmployeeInput,
} from "@/lib/services/employees.service";

const ROLES: EmployeeRole[] = ["vendedor", "administrativo"];
const PAY_TYPES: PayType[] = ["monthly", "hourly"];
const PAYMENT_METHODS: PreferredPaymentMethod[] = ["cash", "transfer", "mixed"];

function parseDateField(formData: FormData, key: string, required: boolean): Date | null {
  const raw = formString(formData, key).trim();
  if (!raw) {
    if (required) throw new Error(`La fecha "${key}" es obligatoria.`);
    return null;
  }
  const date = parseDateInput(raw);
  if (!date) throw new Error("Una de las fechas cargadas no es válida.");
  return date;
}

function parseOptionalDateField(formData: FormData, key: string): Date | null {
  const raw = formString(formData, key).trim();
  if (!raw) return null;
  const date = parseDateInput(raw);
  if (!date) throw new Error("Una de las fechas cargadas no es válida.");
  return date;
}

function parseEmployee(formData: FormData): EmployeeInput {
  const dni = normalizeDni(formString(formData, "dni"));
  if (!dni) throw new Error("El DNI debe tener 7 u 8 dígitos (podés usar puntos).");

  const baseRate = parseArAmount(formString(formData, "baseRate"));
  if (baseRate == null) {
    throw new Error("El sueldo base / valor hora no es válido (ej. 1.250.000,00).");
  }

  const defaultHoursRaw = formString(formData, "defaultHours").trim();
  const defaultHours = defaultHoursRaw ? parseArAmount(defaultHoursRaw) : null;
  if (defaultHoursRaw && defaultHours == null) {
    throw new Error("Las horas habituales por jornada no son válidas (ej. 8).");
  }

  const phoneRaw = formString(formData, "phone");
  const phone = phoneRaw.trim() ? cleanPhone(phoneRaw) : null;
  if (phoneRaw.trim() && !phone) {
    throw new Error("El teléfono no parece válido (mínimo 6 dígitos).");
  }

  const role = formString(formData, "role") as EmployeeRole;
  if (!ROLES.includes(role)) throw new Error("El rol seleccionado no es válido.");
  const payType = formString(formData, "payType") as PayType;
  if (!PAY_TYPES.includes(payType)) throw new Error("La modalidad de pago no es válida.");
  const preferredPaymentMethod = formString(
    formData,
    "preferredPaymentMethod",
  ) as PreferredPaymentMethod;
  if (!PAYMENT_METHODS.includes(preferredPaymentMethod)) {
    throw new Error("La preferencia de pago no es válida.");
  }

  return {
    fullName: formString(formData, "fullName"),
    dni,
    phone,
    birthDate: parseOptionalDateField(formData, "birthDate"),
    address: formString(formData, "address").trim() || null,
    hireDate: parseDateField(formData, "hireDate", true)!,
    terminationDate: parseOptionalDateField(formData, "terminationDate"),
    branchId: formString(formData, "branchId"),
    role,
    payType,
    baseRate,
    paymentAlias: formString(formData, "paymentAlias").trim() || null,
    preferredPaymentMethod,
    defaultShift: formString(formData, "defaultShift").trim() || null,
    defaultHours,
    active: formData.get("active") === "on",
  };
}

export async function createEmployeeAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let createdId: string;
  try {
    await requireAdmin();
    const created = await createEmployee(parseEmployee(formData));
    createdId = created.id;
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/employees");
  redirect(`/employees/${createdId}?saved=Empleado+creado`);
}

export async function updateEmployeeAction(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireAdmin();
    await updateEmployee(id, {
      ...parseEmployee(formData),
      salaryEffectiveDate: parseOptionalDateField(formData, "salaryEffectiveDate"),
      salaryNotes: formString(formData, "salaryNotes").trim() || null,
    });
  } catch (e) {
    return errorState(e);
  }
  revalidatePath("/employees");
  revalidatePath(`/employees/${id}`);
  redirect(`/employees/${id}?saved=Legajo+actualizado`);
}

export async function registerRaiseAction(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireAdmin();
    const newRate = parseArAmount(formString(formData, "newRate"));
    if (newRate == null) {
      throw new Error("El nuevo sueldo / valor hora no es válido (ej. 1.400.000,00).");
    }
    const effectiveDate =
      parseOptionalDateField(formData, "effectiveDate") ?? todayDbDate();
    await registerSalaryRaise(
      id,
      newRate,
      effectiveDate,
      formString(formData, "notes").trim() || null,
    );
  } catch (e) {
    return errorState(e);
  }
  revalidatePath(`/employees/${id}`);
  redirect(`/employees/${id}?saved=Aumento+registrado&section=salary`);
}

export async function deactivateEmployeeAction(id: string, formData: FormData) {
  try {
    await requireAdmin();
    const date =
      parseOptionalDateField(formData, "terminationDate") ?? todayDbDate();
    await deactivateEmployee(id, date);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo dar de baja al empleado.";
    redirect(`/employees/${id}?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath(`/employees/${id}`);
  revalidatePath("/employees");
  redirect(`/employees/${id}?saved=Empleado+dado+de+baja`);
}

export async function reactivateEmployeeAction(id: string, formData: FormData) {
  void formData;
  try {
    await requireAdmin();
    await reactivateEmployee(id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo reactivar al empleado.";
    redirect(`/employees/${id}?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath(`/employees/${id}`);
  revalidatePath("/employees");
  redirect(`/employees/${id}?saved=Empleado+reactivado`);
}
