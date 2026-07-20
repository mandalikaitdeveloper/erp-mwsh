import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import * as importService from "../../../../../modules/application/inventory/fg/stock/import/import.service.js";
import type { ResponseFGStockImportPreviewDTO } from "../../../../../modules/application/inventory/fg/stock/import/import.schema.js";

const ACTOR = "stock-import.test@test.local";
const PREFIX = "fg:stock:import";

async function seedWarehouse() {
  return prisma.warehouse.upsert({
    where: { slug: "stkimp-wh-fg" },
    update: {},
    create: {
      slug: "stkimp-wh-fg",
      name: "StkImp WH FG",
      type: ["FINISH_GOODS"],
      updated_by: ACTOR,
    },
  });
}

beforeEach(async () => {
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await prisma.fGStock.deleteMany();
  await prisma.finishGood.deleteMany({
    where: { code: { startsWith: "STKIMP-" } },
  });
  await prisma.finishGoodCategory.deleteMany({
    where: { slug: { startsWith: "stkimp-" } },
  });
  await prisma.finishGoodSize.deleteMany({
    where: { size: { gte: 99000, lte: 99999 } },
  });
  await prisma.unit.deleteMany({
    where: { slug: { startsWith: "pcs-imp" } },
  });
});

afterEach(async () => {
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await prisma.fGStock.deleteMany();
  await prisma.finishGood.deleteMany({
    where: { code: { startsWith: "STKIMP-" } },
  });
  await prisma.finishGoodCategory.deleteMany({
    where: { slug: { startsWith: "stkimp-" } },
  });
  await prisma.finishGoodSize.deleteMany({
    where: { size: { gte: 99000, lte: 99999 } },
  });
  await prisma.unit.deleteMany({
    where: { slug: { startsWith: "pcs-imp" } },
  });
});

describe("stockImportService.preview", () => {
  test("returns valid=0 when no rows match master", async () => {
    const buffer = Buffer.from("CODE,LOCATION,QTY\nNOPE-CODE,nope-loc,10\n");
    const result = await importService.preview(buffer, ACTOR);
    expect(result.total).toBe(1);
    expect(result.valid).toBe(0);
    expect(result.invalid).toBe(1);
  });

  test("returns valid row when CODE + LOCATION match master", async () => {
    const fg = await prisma.finishGood.create({
      data: {
        code: "STKIMP-FG-001",
        slug: "stkimp-fg-001",
        name: "Import Test FG",
        category: { create: { slug: "stkimp-cat", name: "StkImp Cat" } },
        size: { create: { size: 99001 } },
        unit: { create: { slug: "pcs-imp", name: "PCS" } },
      },
    });
    const wh = await seedWarehouse();
    const buffer = Buffer.from(`CODE,LOCATION,QTY\n${fg.code},${wh.slug},25\n`);

    const result = await importService.preview(buffer, ACTOR);
    expect(result.valid).toBe(1);
    expect(result.invalid).toBe(0);
  });

  test("throws 400 on empty file", async () => {
    const buffer = Buffer.from("CODE,LOCATION,QTY\n");
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  test("throws 413 when rows exceed MAX_ROWS", async () => {
    const rows = Array.from({ length: 5001 }, (_, i) => `ROW-${i},LOC-${i},1`).join("\n");
    const buffer = Buffer.from("CODE,LOCATION,QTY\n" + rows);
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({
      statusCode: 413,
    });
  });
});

describe("stockImportService.execute", () => {
  test("throws 400 when cache missing", async () => {
    await expect(
      importService.execute(crypto.randomUUID(), ACTOR, "2026-07"),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  test("throws 409 on double execute before lock expires", async () => {
    const importId = crypto.randomUUID();
    const payload: ResponseFGStockImportPreviewDTO = {
      import_id: importId,
      total: 1,
      valid: 1,
      invalid: 0,
      createdAt: Date.now(),
      rows: [
        {
          code: "STKIMP-FG-001",
          location: "stkimp-wh-fg",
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
    const payload: ResponseFGStockImportPreviewDTO = {
      import_id: importId,
      total: 1,
      valid: 1,
      invalid: 0,
      createdAt: Date.now(),
      rows: [
        {
          code: "STKIMP-FG-001",
          location: "stkimp-wh-fg",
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

describe("stockImportService.getPreview / getStatus", () => {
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
