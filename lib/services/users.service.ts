import type { AppUserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { cachedQuery, invalidateCache } from "@/lib/server-cache";

export interface AppUserInput {
  email: string;
  fullName: string | null;
  role: AppUserRole;
  branchId: string | null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userInclude = {
  branch: { select: { id: true, name: true } },
} as const;

export async function listAppUsers() {
  return cachedQuery(
    "app-users:list",
    ["app-users", "branches"],
    () =>
      prisma.appUser.findMany({
        orderBy: [{ role: "asc" }, { email: "asc" }],
        include: userInclude,
      }),
    120_000,
  );
}

async function validateUserInput(input: AppUserInput, excludeId?: string) {
  const email = input.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) {
    throw new Error("El correo electrónico no es válido.");
  }
  if (input.role === "branch_manager") {
    if (!input.branchId) {
      throw new Error("Para el rol Encargado de sucursal tenés que asignar una sucursal.");
    }
    const branch = await prisma.branch.findUnique({
      where: { id: input.branchId },
      select: { id: true },
    });
    if (!branch) throw new Error("La sucursal seleccionada no existe.");
  }
  const clash = await prisma.appUser.findFirst({
    where: {
      email: { equals: email, mode: "insensitive" },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true },
  });
  if (clash) throw new Error(`Ya existe un usuario registrado con el email ${email}.`);

  return {
    email,
    fullName: input.fullName?.trim() || null,
    role: input.role,
    branchId: input.role === "branch_manager" ? input.branchId : null,
  };
}

/** Evita quedarse sin ningún administrador activo con acceso al sistema. */
async function assertAnotherActiveAdmin(id: string) {
  const target = await prisma.appUser.findUnique({
    where: { id },
    select: { role: true, active: true },
  });
  if (!target) throw new Error("El usuario no existe.");
  if (target.role !== "admin" || !target.active) return;
  const others = await prisma.appUser.count({
    where: { role: "admin", active: true, supabaseUserId: { not: null }, id: { not: id } },
  });
  if (others === 0) {
    throw new Error(
      "Es el único administrador activo que ya ingresó al sistema. Antes, otro administrador tiene que iniciar sesión.",
    );
  }
}

export async function createAppUser(input: AppUserInput) {
  const data = await validateUserInput(input);
  const created = await prisma.appUser.create({ data, include: userInclude });
  invalidateCache("app-users");
  return created;
}

export async function updateAppUser(id: string, input: AppUserInput) {
  const data = await validateUserInput(input, id);
  if (data.role !== "admin") await assertAnotherActiveAdmin(id);
  const updated = await prisma.appUser.update({
    where: { id },
    data,
    include: userInclude,
  });
  invalidateCache("app-users");
  return updated;
}

export async function setAppUserActive(id: string, active: boolean) {
  if (!active) await assertAnotherActiveAdmin(id);
  const updated = await prisma.appUser.update({
    where: { id },
    data: { active },
  });
  invalidateCache("app-users");
  return updated;
}

export async function deleteAppUser(id: string) {
  await assertAnotherActiveAdmin(id);
  await prisma.appUser.delete({ where: { id } });
  invalidateCache("app-users");
}
