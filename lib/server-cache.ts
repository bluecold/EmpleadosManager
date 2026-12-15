/**
 * Caché tipado en memoria de servidor con invalidación por tags y deduplicación
 * de requests en vuelo. Preserva tipos nativos (Date, Prisma.Decimal) sin
 * serialización JSON, y se invalida al instante en cada mutación de dominio.
 */

export type CacheTag =
  | "app-users"
  | "settings"
  | "branches"
  | "holidays"
  | "employees"
  | "planning"
  | "attendance"
  | "vacations"
  | "advances"
  | "payroll"
  | "performance";

interface CacheEntry {
  value: unknown;
  expiresAt: number;
  tags: CacheTag[];
}

interface CacheStore {
  entries: Map<string, CacheEntry>;
  inflight: Map<string, Promise<unknown>>;
  versions: Map<CacheTag, number>;
}

const MAX_ENTRIES = 500;
const DEFAULT_TTL_MS = 60_000; // 60 s (se invalida antes ante cualquier escritura)

const globalForCache = globalThis as unknown as {
  __sueldosServerCache?: CacheStore;
};

function getStore(): CacheStore {
  if (!globalForCache.__sueldosServerCache) {
    globalForCache.__sueldosServerCache = {
      entries: new Map(),
      inflight: new Map(),
      versions: new Map(),
    };
  }
  return globalForCache.__sueldosServerCache;
}

function versionOf(store: CacheStore, tag: CacheTag): number {
  return store.versions.get(tag) ?? 0;
}

export async function cachedQuery<T>(
  key: string,
  tags: CacheTag[],
  fn: () => Promise<T>,
  ttlMs: number = DEFAULT_TTL_MS,
  options?: { allowInTest?: boolean },
): Promise<T> {
  // En Vitest nunca cacheamos salvo que el test explícitamente pruebe el caché.
  if (process.env.VITEST && !options?.allowInTest) {
    return fn();
  }

  const store = getStore();
  const now = Date.now();
  const hit = store.entries.get(key);
  if (hit && hit.expiresAt > now) {
    return hit.value as T;
  }

  const existingInflight = store.inflight.get(key);
  if (existingInflight) {
    return existingInflight as Promise<T>;
  }

  const snapshotVersions = tags.map((t) => versionOf(store, t));

  const promise = fn()
    .then((value) => {
      // Solo guardar en caché si ningún tag fue invalidado mientras la consulta estaba en vuelo.
      const stillFresh = tags.every(
        (t, idx) => versionOf(store, t) === snapshotVersions[idx],
      );
      if (stillFresh) {
        if (store.entries.size >= MAX_ENTRIES) {
          const oldestKey = store.entries.keys().next().value;
          if (oldestKey !== undefined) store.entries.delete(oldestKey);
        }
        store.entries.set(key, {
          value,
          expiresAt: Date.now() + ttlMs,
          tags,
        });
      }
      return value;
    })
    .finally(() => {
      if (store.inflight.get(key) === promise) {
        store.inflight.delete(key);
      }
    });

  store.inflight.set(key, promise);
  return promise;
}

/** Invalida inmediatamente todas las entradas asociadas a cualquiera de los tags indicados. */
export function invalidateCache(...tags: CacheTag[]): void {
  const store = getStore();
  const tagSet = new Set<CacheTag>(tags);
  for (const tag of tagSet) {
    store.versions.set(tag, versionOf(store, tag) + 1);
  }
  for (const [key, entry] of store.entries.entries()) {
    if (entry.tags.some((t) => tagSet.has(t))) {
      store.entries.delete(key);
    }
  }
}

/** Limpia por completo el caché (útil para diagnósticos o tests). */
export function clearServerCache(): void {
  const store = getStore();
  store.entries.clear();
  store.inflight.clear();
  store.versions.clear();
}
