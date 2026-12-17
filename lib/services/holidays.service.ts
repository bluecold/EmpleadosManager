import { todayDbDate } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { getArgentineNationalHolidays } from "@/domain/ar-holidays";
import { cachedQuery, invalidateCache } from "@/lib/server-cache";

export interface HolidayInput {
  date: Date;
  name: string;
  /** String normalizado para Decimal (ej. "2"). */
  multiplier: string;
  isLocal: boolean;
}

function validate(input: HolidayInput) {
  if (!input.name.trim()) throw new Error("El nombre del feriado es obligatorio.");
  const m = Number(input.multiplier);
  if (!Number.isFinite(m) || m <= 0) {
    throw new Error("El multiplicador debe ser mayor a 0 (ej. 2 para pago doble).");
  }
}

export async function listHolidaysByYear(year: number) {
  return cachedQuery(
    `holidays:year:${year}`,
    ["holidays"],
    () => {
      const from = new Date(Date.UTC(year, 0, 1));
      const to = new Date(Date.UTC(year + 1, 0, 1));
      return prisma.holiday.findMany({
        where: { date: { gte: from, lt: to } },
        orderBy: [{ date: "asc" }, { name: "asc" }],
      });
    },
    300_000,
  );
}

export async function listHolidayYears(): Promise<number[]> {
  return cachedQuery(
    "holidays:years",
    ["holidays"],
    async () => {
      const rows = await prisma.holiday.findMany({
        select: { date: true },
        orderBy: { date: "asc" },
      });
      const set = new Set(rows.map((r) => r.date.getUTCFullYear()));
      const current = todayDbDate().getUTCFullYear();
      for (let y = current - 1; y <= current + 3; y++) {
        set.add(y);
      }
      return [...set].sort((a, b) => a - b);
    },
    300_000,
  );
}

/** Carga idempotente de feriados nacionales argentinos para el año indicado (no pisa existentes). */
export async function importNationalHolidaysForYear(
  year: number,
): Promise<{ created: number; skipped: number }> {
  const entries = getArgentineNationalHolidays(year);
  const { count } = await prisma.holiday.createMany({
    data: entries.map((e) => ({
      date: new Date(`${e.dateIso}T00:00:00.000Z`),
      name: e.name,
      multiplier: e.multiplier,
      isLocal: false,
    })),
    skipDuplicates: true,
  });
  invalidateCache("holidays", "attendance");
  return { created: count, skipped: entries.length - count };
}

export async function getHoliday(id: string) {
  return prisma.holiday.findUnique({ where: { id } });
}

async function assertAvailable(input: HolidayInput, excludeId?: string) {
  const clash = await prisma.holiday.findFirst({
    where: {
      date: input.date,
      name: { equals: input.name.trim(), mode: "insensitive" },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true },
  });
  if (clash) throw new Error("Ya existe un feriado con ese nombre en esa fecha.");
}

export async function createHoliday(input: HolidayInput) {
  validate(input);
  await assertAvailable(input);
  const created = await prisma.holiday.create({ data: { ...input, name: input.name.trim() } });
  invalidateCache("holidays", "attendance");
  return created;
}

export async function updateHoliday(id: string, input: HolidayInput) {
  validate(input);
  await assertAvailable(input, id);
  const updated = await prisma.holiday.update({ where: { id }, data: { ...input, name: input.name.trim() } });
  invalidateCache("holidays", "attendance");
  return updated;
}

export async function deleteHoliday(id: string) {
  await prisma.holiday.delete({ where: { id } });
  invalidateCache("holidays", "attendance");
}

/** Feriados entre dos fechas (inclusive), para grillas y detección de feriado trabajado. */
export async function listHolidaysBetween(from: Date, to: Date) {
  const key = `holidays:between:${from.toISOString().slice(0, 10)}:${to.toISOString().slice(0, 10)}`;
  return cachedQuery(
    key,
    ["holidays"],
    () =>
      prisma.holiday.findMany({
        where: { date: { gte: from, lte: to } },
        orderBy: [{ date: "asc" }, { name: "asc" }],
      }),
    300_000,
  );
}
