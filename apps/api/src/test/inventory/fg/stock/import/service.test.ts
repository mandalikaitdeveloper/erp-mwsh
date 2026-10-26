import { describe, test, expect, beforeEach, afterEach, setSystemTime } from "bun:test";
import { addPeriodMonths, currentPeriodMonth } from "@erp/shared/lib/period-month";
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
  await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "stkimp-cap-" } } });
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await prisma.fGStock.deleteMany();
  await prisma.outlet.deleteMany({ where: { code: "STKIMP-OUT" } });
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
    const buffer = Buffer.from("CODE,LOCATION,CONDITION,QTY\nNOPE-CODE,nope-loc,GOOD,10\n");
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
    const buffer = Buffer.from(`CODE,LOCATION,CONDITION,QTY\n${fg.code},${wh.slug},GOOD,25\n`);

    const result = await importService.preview(buffer, ACTOR);
    expect(result.valid).toBe(1);
    expect(result.invalid).toBe(0);
  });

  test("throws 400 on empty file", async () => {
    const buffer = Buffer.from("CODE,LOCATION,CONDITION,QTY\n");
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  test("throws 413 when rows exceed MAX_ROWS", async () => {
    const rows = Array.from({ length: 5001 }, (_, i) => `ROW-${i},LOC-${i},GOOD,1`).join("\n");
    const buffer = Buffer.from("CODE,LOCATION,CONDITION,QTY\n" + rows);
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({
      statusCode: 413,
    });
  });
});

async function seedFg(code: string) {
  return prisma.finishGood.create({
    data: {
      code,
      slug: code.toLowerCase(),
      name: `Import Test ${code}`,
      category: { create: { slug: `stkimp-cat-${code.toLowerCase()}`, name: `StkImp Cat ${code}` } },
      size: { create: { size: 99000 + Number(code.slice(-2)) } },
      unit: { create: { slug: `pcs-imp-${code.toLowerCase()}`, name: "PCS" } },
    },
  });
}

async function seedOutlet() {
  return prisma.outlet.upsert({
    where: { code: "STKIMP-OUT" },
    update: { deleted_at: null },
    create: { code: "STKIMP-OUT", slug: "stkimp-out", name: "StkImp Outlet" },
  });
}

describe("stockImportService.preview — CONDITION format (S05, ST-15)", () => {
  const FORMAT = "CODE/LOCATION/CONDITION/QTY";

  test("rejects the old long and wide formats and names the new format", async () => {
    const fg = await seedFg("STKIMP-FG-F01");
    const wh = await seedWarehouse();
    for (const csv of [`CODE,LOCATION,QTY\n${fg.code},${wh.slug},5\n`, `CODE,${wh.slug}\n${fg.code},5\n`]) {
      const error = await importService.preview(Buffer.from(csv), ACTOR).catch((e: unknown) => e);
      expect(error).toMatchObject({ statusCode: 400 });
      expect(String((error as Error).message)).toContain(FORMAT);
    }
  });

  test("accepts GOOD and REJECT and QTY 0 at a warehouse and an outlet; rejects HOLD", async () => {
    const fg = await seedFg("STKIMP-FG-F02");
    const wh = await seedWarehouse();
    const outlet = await seedOutlet();
    const result = await importService.preview(Buffer.from(
      `CODE,LOCATION,CONDITION,QTY\n${fg.code},${wh.slug},GOOD,10\n${fg.code},${outlet.code},reject,0\n${fg.code},${wh.slug},HOLD,1\n`,
    ), ACTOR);
    expect(result.rows.map((r) => [r.location, r.condition, r.qty, r.errors.length > 0])).toEqual([
      [wh.slug, "GOOD", 10, false],
      [outlet.code, "REJECT", 0, false],
      [wh.slug, "HOLD", 0, true],
    ]);
  });

  test("rejects duplicate CODE/LOCATION/CONDITION pairs in one file", async () => {
    const fg = await seedFg("STKIMP-FG-F03");
    const wh = await seedWarehouse();
    const result = await importService.preview(Buffer.from(
      `CODE,LOCATION,CONDITION,QTY\n${fg.code},${wh.slug},GOOD,1\n${fg.code},${wh.slug.toUpperCase()},GOOD,2\n${fg.code},${wh.slug},REJECT,3\n`,
    ), ACTOR);
    expect(result.rows.map((r) => r.errors.length > 0)).toEqual([true, true, false]);
    expect(result.rows[0]!.errors.join(" ")).toContain("duplikat");
  });

  test("rejects a QC_INCOMING warehouse location", async () => {
    const fg = await seedFg("STKIMP-FG-F04");
    await prisma.warehouse.create({ data: { slug: "stkimp-cap-qc", name: "StkImp QC", type: ["RAW_MATERIAL", "FINISH_GOODS"], stock_role: "QC_INCOMING", updated_by: ACTOR } });
    const result = await importService.preview(Buffer.from(`CODE,LOCATION,CONDITION,QTY\n${fg.code},stkimp-cap-qc,GOOD,1\n`), ACTOR);
    expect(result.valid).toBe(0);
    expect(result.rows[0]!.errors.join(" ")).toContain("QC_INCOMING");
  });
});

describe("stockImportService.preview — long format location casing", () => {
  test("skips rows whose QTY cell is empty", async () => {
    const fg = await seedFg("STKIMP-FG-L12");
    const wh = await seedWarehouse();
    const buffer = Buffer.from(`CODE,LOCATION,CONDITION,QTY\n${fg.code},${wh.slug},GOOD,\n${fg.code},${wh.slug},GOOD,4\n`);

    const result = await importService.preview(buffer, ACTOR);
    expect(result.total).toBe(1);
    expect(result.rows[0]).toMatchObject({ qty: 4, errors: [] });
  });

  test("matches warehouse slug and outlet code case-insensitively", async () => {
    const fg = await seedFg("STKIMP-FG-L11");
    const wh = await seedWarehouse();
    const outlet = await seedOutlet();
    const buffer = Buffer.from(
      `CODE,LOCATION,CONDITION,QTY\n${fg.code},${wh.slug.toUpperCase()},GOOD,1\n${fg.code},${outlet.code.toLowerCase()},GOOD,2\n`,
    );

    const result = await importService.preview(buffer, ACTOR);
    expect(result.valid).toBe(2);
    expect(result.rows.map((r) => r.location)).toEqual([wh.slug, outlet.code]);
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

describe("stockImportService.execute — Asia/Jakarta correction window (#140)", () => {
  afterEach(() => { setSystemTime(); });

  const seedPreview = async (): Promise<string> => {
    const importId = crypto.randomUUID();
    const payload: ResponseFGStockImportPreviewDTO = {
      import_id: importId,
      total: 1,
      valid: 1,
      invalid: 0,
      createdAt: Date.now(),
      rows: [{ code: "STKIMP-FG-001", location: "stkimp-wh-fg", condition: "GOOD", qty: 10, errors: [] }],
    };
    await ImportCacheService.save(PREFIX, importId, payload, ACTOR);
    return importId;
  };
  const release = async (importId: string) => {
    await redisClient.del(`${PREFIX}:lock:${importId}`);
    await ImportCacheService.remove(PREFIX, importId);
  };
  // 00:30 WIB on the 1st of the next month is still the last day of this month in UTC.
  const freezeAtJakartaMonthStart = (): string => {
    const real = currentPeriodMonth();
    setSystemTime(new Date(`${addPeriodMonths(real, 1)}-01T00:30:00+07:00`));
    return addPeriodMonths(real, 1);
  };

  test("accepts the Jakarta month and 6 months back, rejects 7 months back", async () => {
    const jakartaMonth = freezeAtJakartaMonthStart();

    for (const period of [jakartaMonth, addPeriodMonths(jakartaMonth, -6)]) {
      const importId = await seedPreview();
      await expect(importService.execute(importId, ACTOR, period)).resolves.toMatchObject({ state: "queued" });
      await release(importId);
    }

    await expect(
      importService.execute(await seedPreview(), ACTOR, addPeriodMonths(jakartaMonth, -7)),
    ).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining("jangkauan koreksi") });
  });

  test("rejects the month after the Jakarta month", async () => {
    const jakartaMonth = freezeAtJakartaMonthStart();

    await expect(
      importService.execute(await seedPreview(), ACTOR, addPeriodMonths(jakartaMonth, 1)),
    ).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining("jangkauan koreksi") });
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
