import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import * as importService from "../../../../../modules/application/inventory/rm/stock/import/import.service.js";
import type { ResponseRMStockImportPreviewDTO } from "../../../../../modules/application/inventory/rm/stock/import/import.schema.js";

const ACTOR = "rm-stock-import.test@test.local";
const PREFIX = "rm:stock:import";

async function seedWarehouse() {
  return prisma.warehouse.upsert({
    where: { slug: "rm-stkimp-wh" },
    update: {},
    create: {
      slug: "rm-stkimp-wh",
      name: "RM StkImp WH",
      type: ["RAW_MATERIAL"],
      updated_by: ACTOR,
    },
  });
}

async function seedRm(barcode: string) {
  return prisma.rawMaterial.create({
    data: {
      barcode,
      slug: `rm-stkimp-${barcode.toLowerCase()}`,
      name: `RM Import Test ${barcode}`,
      unit: { create: { slug: `rm-stkimp-uom-${barcode}`, name: "KG" } },
    },
  });
}

beforeEach(async () => {
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await prisma.rMStock.deleteMany();
  await prisma.rawMaterial.deleteMany({
    where: { name: { startsWith: "RM Import Test" } },
  });
  await prisma.unit.deleteMany({
    where: { slug: { startsWith: "rm-stkimp-uom-" } },
  });
});

afterEach(async () => {
  await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "rm-stkimp-cap-" } } });
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await prisma.rMStock.deleteMany();
  await prisma.rawMaterial.deleteMany({
    where: { name: { startsWith: "RM Import Test" } },
  });
  await prisma.unit.deleteMany({
    where: { slug: { startsWith: "rm-stkimp-uom-" } },
  });
});

describe("rmStockImportService.preview", () => {
  test("returns valid=0 when no rows match master", async () => {
    const buffer = Buffer.from("BARCODE,LOCATION,QTY\nNOPE-BC,nope-loc,10.5\n");
    const result = await importService.preview(buffer, ACTOR);
    expect(result.total).toBe(1);
    expect(result.valid).toBe(0);
    expect(result.invalid).toBe(1);
  });

  test("returns valid row when BARCODE + LOCATION match master", async () => {
    const rm = await seedRm("RM-SKIMP-BC-001");
    const wh = await seedWarehouse();
    const buffer = Buffer.from(
      `BARCODE,LOCATION,QTY\n${rm.barcode},${wh.slug},25.5\n`,
    );

    const result = await importService.preview(buffer, ACTOR);
    expect(result.valid).toBe(1);
    expect(result.invalid).toBe(0);
  });

  test("throws 400 on empty file", async () => {
    const buffer = Buffer.from("BARCODE,LOCATION,QTY\n");
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  test("throws 413 when rows exceed MAX_ROWS", async () => {
    const rows = Array.from({ length: 5001 }, (_, i) => `ROW-${i},LOC-${i},1`).join("\n");
    const buffer = Buffer.from("BARCODE,LOCATION,QTY\n" + rows);
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({
      statusCode: 413,
    });
  });
});

describe("rmStockImportService.preview — wide format", () => {
  test("maps each warehouse column to a row with canonical slug (header case-insensitive)", async () => {
    const rm = await seedRm("RM-SKIMP-BC-W01");
    const wh = await seedWarehouse();
    const buffer = Buffer.from(
      `BARCODE,${wh.slug.toUpperCase()}\n${rm.barcode},12.5\n`,
    );

    const result = await importService.preview(buffer, ACTOR);
    expect(result.total).toBe(1);
    expect(result.valid).toBe(1);
    expect(result.rows[0]).toEqual({
      barcode: rm.barcode!,
      location: wh.slug,
      condition: "GOOD",
      qty: 12.5,
      errors: [],
    });
  });

  test("skips empty cells but keeps explicit zero", async () => {
    const a = await seedRm("RM-SKIMP-BC-W02");
    const b = await seedRm("RM-SKIMP-BC-W03");
    const wh = await seedWarehouse();
    const buffer = Buffer.from(
      `BARCODE,${wh.slug}\n${a.barcode},0\n${b.barcode},\n`,
    );

    const result = await importService.preview(buffer, ACTOR);
    expect(result.total).toBe(1);
    expect(result.rows[0]).toMatchObject({ barcode: a.barcode, qty: 0, errors: [] });
  });

  test("throws 400 naming valid slugs when a warehouse header is unknown", async () => {
    const wh = await seedWarehouse();
    const buffer = Buffer.from(`BARCODE,${wh.slug},GUDANG-ASING\nX,1,2\n`);
    const error = await importService.preview(buffer, ACTOR).catch((e: unknown) => e);
    expect(error).toMatchObject({ statusCode: 400 });
    expect(String((error as Error).message)).toContain("gudang-asing");
    expect(String((error as Error).message)).toContain(wh.slug);
  });

  test("throws 413 when wide cells exceed MAX_CELLS", async () => {
    const columns = Math.ceil((importService.MAX_CELLS + 1) / 5000);
    const whs = await Promise.all(
      Array.from({ length: columns }, (_, i) =>
        prisma.warehouse.create({
          data: { slug: `rm-stkimp-cap-${i}`, name: `RM StkImp Cap ${i}`, type: ["RAW_MATERIAL"], updated_by: ACTOR },
        }),
      ),
    );
    const header = ["BARCODE", ...whs.map((w) => w.slug)].join(",");
    const rows = Array.from({ length: 5000 }, (_, i) => [`BC-${i}`, ...whs.map(() => "1")].join(","));
    const buffer = Buffer.from(`${header}\n${rows.join("\n")}\n`);
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({ statusCode: 413 });
  });

  test("throws 400 when wide header has no warehouse column", async () => {
    const buffer = Buffer.from("BARCODE\nX\n");
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});

describe("rmStockImportService.preview — long format location casing", () => {
  test("skips rows whose QTY cell is empty", async () => {
    const rm = await seedRm("RM-SKIMP-BC-L02");
    const wh = await seedWarehouse();
    const buffer = Buffer.from(
      `BARCODE,LOCATION,QTY\n${rm.barcode},${wh.slug},\n${rm.barcode},${wh.slug},4\n`,
    );

    const result = await importService.preview(buffer, ACTOR);
    expect(result.total).toBe(1);
    expect(result.rows[0]).toMatchObject({ qty: 4, errors: [] });
  });

  test("matches LOCATION case-insensitively and returns canonical slug", async () => {
    const rm = await seedRm("RM-SKIMP-BC-L01");
    const wh = await seedWarehouse();
    const buffer = Buffer.from(
      `BARCODE,LOCATION,QTY\n${rm.barcode},${wh.slug.toUpperCase()},3\n`,
    );

    const result = await importService.preview(buffer, ACTOR);
    expect(result.valid).toBe(1);
    expect(result.rows[0]!.location).toBe(wh.slug);
  });
});

describe("rmStockImportService.execute", () => {
  test("throws 400 when cache missing", async () => {
    await expect(
      importService.execute(crypto.randomUUID(), ACTOR, "2026-07"),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  test("throws 409 on double execute before lock expires", async () => {
    const importId = crypto.randomUUID();
    const payload: ResponseRMStockImportPreviewDTO = {
      import_id: importId,
      total: 1,
      valid: 1,
      invalid: 0,
      createdAt: Date.now(),
      rows: [
        {
          barcode: "RM-SKIMP-BC-001",
          location: "rm-stkimp-wh",
          condition: "GOOD",
          qty: 10,
          errors: [],
        },
      ],
    };
    await ImportCacheService.save(PREFIX, importId, payload, ACTOR);
    await importService.execute(importId, ACTOR, "2026-07");

    await expect(importService.execute(importId, ACTOR, "2026-07")).rejects.toMatchObject({
      statusCode: 409,
    });

    await redisClient.del(`${PREFIX}:lock:${importId}`);
    await ImportCacheService.remove(PREFIX, importId);
  });

  test("enqueues job with jobId = import_id", async () => {
    const importId = crypto.randomUUID();
    const payload: ResponseRMStockImportPreviewDTO = {
      import_id: importId,
      total: 1,
      valid: 1,
      invalid: 0,
      createdAt: Date.now(),
      rows: [
        {
          barcode: "RM-SKIMP-BC-001",
          location: "rm-stkimp-wh",
          condition: "GOOD",
          qty: 10,
          errors: [],
        },
      ],
    };
    await ImportCacheService.save(PREFIX, importId, payload, ACTOR);

    const result = await importService.execute(importId, ACTOR, "2026-07");
    expect(result.import_id).toBe(importId);
    expect(result.jobId).toBe(importId);
    expect(result.state).toBe("queued");

    await redisClient.del(`${PREFIX}:lock:${importId}`);
    await ImportCacheService.remove(PREFIX, importId);
  });
});

describe("rmStockImportService.getPreview / getStatus", () => {
  test("getPreview throws 404 when cache expired/missing", async () => {
    await expect(
      importService.getPreview(crypto.randomUUID(), ACTOR),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("getStatus throws 404 when job not found", async () => {
    await expect(
      importService.getStatus(crypto.randomUUID(), ACTOR),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
