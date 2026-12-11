import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

/**
 * Cliente Prisma singleton (evita agotar conexiones en dev con HMR).
 * Server-only: nunca importar desde componentes de cliente.
 * En Vercel se conecta vía DATABASE_URL pooled (puerto 6543, Supabase).
 */
export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
