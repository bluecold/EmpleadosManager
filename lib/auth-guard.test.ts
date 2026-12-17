import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  findFirst: vi.fn(),
  count: vi.fn(),
  upsert: vi.fn(),
  update: vi.fn(),
}));
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  cache: <T>(fn: T) => fn,
}));
vi.mock("@/lib/prisma", () => ({ prisma: { appUser: db } }));
vi.mock("@/lib/supabase/server", () => ({
  getCurrentUser: async () => ({ id: "sb-1", email: "Persona@Test.com" }),
}));

import { getAccessContext, requireAdmin, requireAttendanceAccess } from "./auth-guard";

describe("acceso de cuentas sin perfil", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.findFirst.mockResolvedValue(null);
  });

  it("si ya hay administradores, no entra (ej. encargado eliminado)", async () => {
    db.count.mockResolvedValue(1);
    expect((await getAccessContext())?.active).toBe(false);
    await expect(requireAdmin()).rejects.toMatchObject({ status: 403 });
    await expect(requireAttendanceAccess()).rejects.toMatchObject({ status: 403 });
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it("la primera cuenta queda registrada como administradora", async () => {
    db.count.mockResolvedValue(0);
    db.upsert.mockImplementation(async ({ create }) => ({
      ...create,
      branchId: null,
      branch: null,
      active: true,
    }));
    const ctx = await getAccessContext();
    expect(ctx).toMatchObject({ role: "admin", active: true });
    expect(db.upsert.mock.calls[0][0].create).toEqual({
      email: "persona@test.com",
      supabaseUserId: "sb-1",
      role: "admin",
    });
  });
});
