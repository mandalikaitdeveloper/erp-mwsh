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
    const buffer = Buffer.from("BARCODE,LOCATION,CONDITION,QTY\nNOPE-BC,nope-loc,GOOD,10.5\n");
    const result = await importService.preview(buffer, ACTOR);
    expect(result.total).toBe(1);
    expect(result.valid).toBe(0);
    expect(result.invalid).toBe(1);
  });

  test("returns valid row when BARCODE + LOCATION match master", async () => {
    const rm = await seedRm("RM-SKIMP-BC-001");
    const wh = await seedWarehouse();
    const buffer = Buffer.from(
      `BARCODE,LOCATION,CONDITION,QTY\n${rm.barcode},${wh.slug},GOOD,25.5\n`,
    );

    const result = await importService.preview(buffer, ACTOR);
    expect(result.valid).toBe(1);
    expect(result.invalid).toBe(0);
  });

  test("throws 400 on empty file", async () => {
    const buffer = Buffer.from("BARCODE,LOCATION,CONDITION,QTY\n");
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  test("throws 413 when rows exceed MAX_ROWS", async () => {
    const rows = Array.from({ length: 5001 }, (_, i) => `ROW-${i},LOC-${i},GOOD,1`).join("\n");
    const buffer = Buffer.from("BARCODE,LOCATION,CONDITION,QTY\n" + rows);
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({
      statusCode: 413,
    });
  });
});

describe("rmStockImportService.preview — CONDITION format (S05, ST-15)", () => {
  const FORMAT = "BARCODE/LOCATION/CONDITION/QTY";

  test("rejects the old long format without CONDITION and names the new format", async () => {
    const rm = await seedRm("RM-SKIMP-BC-F01");
    const wh = await seedWarehouse();
    const error = await importService.preview(Buffer.from(`BARCODE,LOCATION,QTY\n${rm.barcode},${wh.slug},5\n`), ACTOR).catch((e: unknown) => e);
    expect(error).toMatchObject({ statusCode: 400 });
    expect(String((error as Error).message)).toContain(FORMAT);
  });

  test("rejects the old wide format (warehouse columns) and names the new format", async () => {
    const wh = await seedWarehouse();
    const error = await importService.preview(Buffer.from(`BARCODE,${wh.slug}\nX,1\n`), ACTOR).catch((e: unknown) => e);
    expect(error).toMatchObject({ statusCode: 400 });
    expect(String((error as Error).message)).toContain(FORMAT);
  });

  test("accepts GOOD, HOLD, and REJECT rows and QTY 0", async () => {
    const rm = await seedRm("RM-SKIMP-BC-F02");
    const wh = await seedWarehouse();
    const result = await importService.preview(Buffer.from(
      `BARCODE,LOCATION,CONDITION,QTY\n${rm.barcode},${wh.slug},GOOD,10\n${rm.barcode},${wh.slug},hold,2.5\n${rm.barcode},${wh.slug},REJECT,0\n`,
    ), ACTOR);
    expect(result.valid).toBe(3);
    expect(result.rows.map((r) => [r.condition, r.qty])).toEqual([["GOOD", 10], ["HOLD", 2.5], ["REJECT", 0]]);
  });

  test("rejects an empty or unknown CONDITION and a negative QTY per row", async () => {
    const rm = await seedRm("RM-SKIMP-BC-F03");
    const wh = await seedWarehouse();
    const result = await importService.preview(Buffer.from(
      `BARCODE,LOCATION,CONDITION,QTY\n${rm.barcode},${wh.slug},,1\n${rm.barcode},${wh.slug},BROKEN,1\n${rm.barcode},${wh.slug},GOOD,-1\n`,
    ), ACTOR);
    expect(result.valid).toBe(0);
    expect(result.rows.every((r) => r.errors.length > 0)).toBe(true);
  });

  test("rejects duplicate BARCODE/LOCATION/CONDITION pairs in one file", async () => {
    const rm = await seedRm("RM-SKIMP-BC-F04");
    const wh = await seedWarehouse();
    const result = await importService.preview(Buffer.from(
      `BARCODE,LOCATION,CONDITION,QTY\n${rm.barcode},${wh.slug},GOOD,1\n${rm.barcode},${wh.slug.toUpperCase()},good,2\n${rm.barcode},${wh.slug},REJECT,3\n`,
    ), ACTOR);
    expect(result.rows.map((r) => r.errors.length > 0)).toEqual([true, true, false]);
    expect(result.rows[0]!.errors.join(" ")).toContain("duplikat");
  });

  test("rejects a QC_INCOMING warehouse location", async () => {
    const rm = await seedRm("RM-SKIMP-BC-F05");
    await prisma.warehouse.create({ data: { slug: "rm-stkimp-cap-qc", name: "RM StkImp QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", updated_by: ACTOR } });
    const result = await importService.preview(Buffer.from(
      `BARCODE,LOCATION,CONDITION,QTY\n${rm.barcode},rm-stkimp-cap-qc,GOOD,1\n`,
    ), ACTOR);
    expect(result.valid).toBe(0);
    expect(result.rows[0]!.errors.join(" ")).toContain("QC_INCOMING");
  });
});

describe("rmStockImportService.preview — long format location casing", () => {
  test("skips rows whose QTY cell is empty", async () => {
    const rm = await seedRm("RM-SKIMP-BC-L02");
    const wh = await seedWarehouse();
    const buffer = Buffer.from(
      `BARCODE,LOCATION,CONDITION,QTY\n${rm.barcode},${wh.slug},GOOD,\n${rm.barcode},${wh.slug},GOOD,4\n`,
    );

    const result = await importService.preview(buffer, ACTOR);
    expect(result.total).toBe(1);
    expect(result.rows[0]).toMatchObject({ qty: 4, errors: [] });
  });

  test("matches LOCATION case-insensitively and returns canonical slug", async () => {
    const rm = await seedRm("RM-SKIMP-BC-L01");
    const wh = await seedWarehouse();
    const buffer = Buffer.from(
      `BARCODE,LOCATION,CONDITION,QTY\n${rm.barcode},${wh.slug.toUpperCase()},GOOD,3\n`,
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
