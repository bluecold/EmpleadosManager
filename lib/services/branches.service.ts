import { prisma } from "@/lib/prisma";
import { cachedQuery, invalidateCache } from "@/lib/server-cache";

export interface BranchInput {
  name: string;
  address: string | null;
  openingHours: string | null;
}

export async function listBranches() {
  return cachedQuery(
    "branches:all",
    ["branches", "employees", "attendance", "planning"],
    () =>
      prisma.branch.findMany({
        orderBy: { name: "asc" },
        include: {
          shiftTemplates: { orderBy: { startTime: "asc" } },
          _count: { select: { employees: true, attendances: true } },
        },
      }),
    120_000,
  );
}

export async function listActiveBranches() {
  return cachedQuery(
    "branches:active",
    ["branches"],
    () =>
      prisma.branch.findMany({
        where: { active: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
    300_000,
  );
}

export async function getBranch(id: string) {
  return prisma.branch.findUnique({ where: { id } });
}

async function assertNameAvailable(name: string, excludeId?: string) {
  const clash = await prisma.branch.findFirst({
    where: {
      name: { equals: name, mode: "insensitive" },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true },
  });
  if (clash) throw new Error(`Ya existe una sucursal llamada "${name}".`);
}

export async function createBranch(input: BranchInput) {
  const name = input.name.trim();
  if (!name) throw new Error("El nombre de la sucursal es obligatorio.");
  await assertNameAvailable(name);
  const created = await prisma.branch.create({ data: { ...input, name } });
  invalidateCache("branches", "employees", "attendance", "app-users");
  return created;
}

export async function updateBranch(id: string, input: BranchInput) {
  const name = input.name.trim();
  if (!name) throw new Error("El nombre de la sucursal es obligatorio.");
  await assertNameAvailable(name, id);
  const updated = await prisma.branch.update({ where: { id }, data: { ...input, name } });
  invalidateCache("branches", "employees", "attendance", "app-users");
  return updated;
}

export async function setBranchActive(id: string, active: boolean) {
  const updated = await prisma.branch.update({ where: { id }, data: { active } });
  invalidateCache("branches", "employees", "attendance", "app-users");
  return updated;
}

/** Solo borra si la sucursal no tiene empleados ni asistencia cargada. */
export async function deleteBranch(id: string) {
  const [employees, attendances] = await Promise.all([
    prisma.employee.count({ where: { branchId: id } }),
    prisma.scheduleAttendance.count({ where: { branchId: id } }),
  ]);
  if (employees > 0 || attendances > 0) {
    throw new Error(
      "No se puede eliminar: la sucursal tiene empleados o asistencia registrada. Podés desactivarla.",
    );
  }
  await prisma.branch.delete({ where: { id } });
  invalidateCache("branches", "employees", "attendance", "app-users");
}
