import { gzipSync } from "node:zlib";
import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { BACKUP_TABLES, backupFileName, parseBackup } from "./backup.service";

const pack = (value: unknown) => gzipSync(JSON.stringify(value));
const valid = {
  format: "empleadosmanager-respaldo",
  version: 1,
  createdAt: "2026-12-28T18:30:00.000Z",
  tables: { branch: [{ id: "b1", name: "Centro" }] },
};

describe("respaldo", () => {
  it("incluye todas las tablas del esquema", () => {
    const models = Prisma.dmmf.datamodel.models.map((m) => m.name[0].toLowerCase() + m.name.slice(1));
    expect([...BACKUP_TABLES].sort()).toEqual(models.sort());
  });

  it("ordena cada tabla después de las que referencia", () => {
    const order: readonly string[] = BACKUP_TABLES;
    for (const model of Prisma.dmmf.datamodel.models) {
      const own = order.indexOf(model.name[0].toLowerCase() + model.name.slice(1));
      for (const field of model.fields.filter((f) => f.relationFromFields?.length)) {
        expect(order.indexOf(field.type[0].toLowerCase() + field.type.slice(1))).toBeLessThan(own);
      }
    }
  });

  it("nombra el archivo con la fecha y hora argentinas", () => {
    expect(backupFileName(new Date("2026-12-29T01:05:00Z"))).toBe(
      "respaldo-sueldos-2026-12-28-2205.json.gz",
    );
  });
});

describe("parseBackup", () => {
  it("lee un respaldo válido", async () => {
    expect(await parseBackup(pack(valid))).toEqual(valid);
  });

  it("rechaza archivos ajenos, dañados o incompatibles", async () => {
    await expect(parseBackup(Buffer.from("hola"))).rejects.toThrow("dañado");
    await expect(parseBackup(pack(valid).subarray(0, 40))).rejects.toThrow("dañado");
    await expect(parseBackup(pack({ a: 1 }))).rejects.toThrow("no es un respaldo");
    await expect(parseBackup(pack(null))).rejects.toThrow("no es un respaldo");
    await expect(parseBackup(pack({ ...valid, version: 2 }))).rejects.toThrow("versión");
    await expect(parseBackup(pack({ ...valid, tables: { otra: [] } }))).rejects.toThrow("no reconoce");
  });
});
