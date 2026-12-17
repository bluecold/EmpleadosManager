import { cache } from "react";
import { redirect } from "next/navigation";
import type { AppUserRole, Prisma } from "@prisma/client";
import { getCurrentUser } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { cachedQuery, invalidateCache } from "@/lib/server-cache";

export class AuthGuardError extends Error {
  status: 401 | 403;
  constructor(message: string, status: 401 | 403) {
    super(message);
    this.name = "AuthGuardError";
    this.status = status;
  }
}

export interface AccessContext {
  userId: string;
  email: string | null;
  role: AppUserRole;
  branchId: string | null;
  branchName: string | null;
  active: boolean;
}

/**
 * Resuelve el contexto de permisos del usuario actual (cacheado por request).
 * - Si el usuario tiene fila en `app_users` (por `supabaseUserId` o por `email`,
 *   auto-vinculando `supabaseUserId` en su primer ingreso), aplica su rol y sucursal.
 * - Si todavía no hay ningún administrador registrado, la primera cuenta que
 *   ingresa queda registrada como tal (alta inicial).
 * - En cualquier otro caso, una cuenta sin perfil NO tiene acceso.
 */
export const getAccessContext = cache(async (): Promise<AccessContext | null> => {
  const user = await getCurrentUser();
  if (!user) return null;

  return cachedQuery(
    `access:${user.id}:${(user.email ?? "").toLowerCase()}`,
    ["app-users", "branches"],
    async () => {
      const orClauses: Prisma.AppUserWhereInput[] = [{ supabaseUserId: user.id }];
      if (user.email) {
        orClauses.push({ email: { equals: user.email, mode: "insensitive" } });
      }

      let profile = await prisma.appUser.findFirst({
        where: { OR: orClauses },
        include: { branch: { select: { name: true } } },
      });

      if (profile && !profile.supabaseUserId) {
        profile = await prisma.appUser.update({
          where: { id: profile.id },
          data: { supabaseUserId: user.id },
          include: { branch: { select: { name: true } } },
        });
        invalidateCache("app-users");
      }

      if (!profile && user.email) {
        const admins = await prisma.appUser.count({ where: { role: "admin" } });
        if (admins === 0) {
          const email = user.email.toLowerCase();
          profile = await prisma.appUser.upsert({
            where: { email },
            update: {},
            create: { email, supabaseUserId: user.id, role: "admin" },
            include: { branch: { select: { name: true } } },
          });
          invalidateCache("app-users");
        }
      }

      if (!profile) {
        return {
          userId: user.id,
          email: user.email,
          role: "branch_manager" as AppUserRole,
          branchId: null,
          branchName: null,
          active: false,
        };
      }

      return {
        userId: user.id,
        email: user.email ?? profile.email,
        role: profile.role,
        branchId: profile.branchId,
        branchName: profile.branch?.name ?? null,
        active: profile.active,
      };
    },
    120_000,
  );
});

/** Exige administrador activo (para Server Actions y rutas API exclusivas de admin). */
export async function requireAdmin(): Promise<AccessContext> {
  const ctx = await getAccessContext();
  if (!ctx) {
    throw new AuthGuardError("Sesión no iniciada o expirada. Volvé a ingresar.", 401);
  }
  if (!ctx.active || ctx.role !== "admin") {
    throw new AuthGuardError("Tu usuario no tiene permisos de administración.", 403);
  }
  return ctx;
}

/**
 * Guard para Server Components de páginas exclusivas de Administrador:
 * redirige al Encargado de sucursal a `/attendance` para que nunca vea sueldos ni reportes.
 */
export async function requireAdminPage(): Promise<AccessContext> {
  const ctx = await getAccessContext();
  if (!ctx) redirect("/login");
  if (!ctx.active) redirect("/attendance");
  if (ctx.role !== "admin") redirect("/attendance");
  return ctx;
}

/**
 * Permite acceso tanto a Administrador como a Encargado de sucursal activo
 * (para módulos de Asistencia y Vacaciones).
 */
export async function requireAttendanceAccess(): Promise<AccessContext> {
  const ctx = await getAccessContext();
  if (!ctx) {
    throw new AuthGuardError("Sesión no iniciada o expirada. Volvé a ingresar.", 401);
  }
  if (!ctx.active) {
    throw new AuthGuardError("Tu cuenta está desactivada. Consultá con el administrador.", 403);
  }
  if (ctx.role === "branch_manager" && !ctx.branchId) {
    throw new AuthGuardError(
      "Tu usuario Encargado no tiene una sucursal asignada. Pedile al administrador que la configure.",
      403,
    );
  }
  return ctx;
}

/** Verifica que un Encargado de sucursal opere únicamente sobre su sucursal asignada. */
export function assertBranchScope(ctx: AccessContext, branchId: string): void {
  if (ctx.role === "branch_manager" && ctx.branchId !== branchId) {
    throw new AuthGuardError("Solo podés operar sobre tu sucursal asignada.", 403);
  }
}
