import { beforeEach, describe, expect, it } from "vitest";
import { cachedQuery, clearServerCache, invalidateCache } from "./server-cache";

describe("server-cache", () => {
  beforeEach(() => {
    clearServerCache();
  });

  it("sirve hits desde memoria preservando Date e invalida al instante por tag", async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      return { calls, at: new Date("2026-12-10T00:00:00.000Z") };
    };

    const first = await cachedQuery("k1", ["employees"], loader, 60_000, { allowInTest: true });
    const second = await cachedQuery("k1", ["employees"], loader, 60_000, { allowInTest: true });
    expect(calls).toBe(1);
    expect(second.at).toBeInstanceOf(Date);
    expect(second.calls).toBe(first.calls);

    // Invalidar otro tag no borra k1
    invalidateCache("holidays");
    await cachedQuery("k1", ["employees"], loader, 60_000, { allowInTest: true });
    expect(calls).toBe(1);

    // Invalidar su tag fuerza recarga inmediata
    invalidateCache("employees");
    const third = await cachedQuery("k1", ["employees"], loader, 60_000, { allowInTest: true });
    expect(calls).toBe(2);
    expect(third.calls).toBe(2);
  });

  it("evita cachear datos obsoletos si el tag se invalida mientras la consulta está en vuelo", async () => {
    let resolvePending!: (v: string) => void;
    const inflight = cachedQuery(
      "k-race",
      ["payroll"],
      () => new Promise<string>((r) => { resolvePending = r; }),
      60_000,
      { allowInTest: true },
    );

    // Ocurre una escritura antes de que termine la lectura en vuelo
    invalidateCache("payroll");
    resolvePending("valor-viejo");
    expect(await inflight).toBe("valor-viejo");

    // La siguiente lectura debe ir al origen y no devolver "valor-viejo" cacheado
    const fresh = await cachedQuery("k-race", ["payroll"], async () => "valor-nuevo", 60_000, {
      allowInTest: true,
    });
    expect(fresh).toBe("valor-nuevo");
  });
});
