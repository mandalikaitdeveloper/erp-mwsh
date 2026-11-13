import { describe, test, expect, beforeEach, afterEach, setSystemTime } from "bun:test";
import { addPeriodMonths, currentPeriodMonth } from "@erp/shared/lib/period-month";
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
    const wh = await seedWarehouse();
    const buffer = Buffer.from(`BARCODE,${wh.slug}\nNOPE-BC,10.5\n`);
    const result = await importService.preview(buffer, ACTOR);
    expect(result.total).toBe(1);
    expect(result.valid).toBe(0);
    expect(result.invalid).toBe(1);
  });

  test("returns valid row when BARCODE + warehouse column match master", async () => {
    const rm = await seedRm("RM-SKIMP-BC-001");
    const wh = await seedWarehouse();
    const buffer = Buffer.from(`BARCODE,${wh.slug}\n${rm.barcode},25.5\n`);

    const result = await importService.preview(buffer, ACTOR);
    expect(result.valid).toBe(1);
    expect(result.invalid).toBe(0);
  });

  test("throws 400 on empty file", async () => {
    const buffer = Buffer.from("BARCODE,rm-stkimp-wh\n");
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  test("throws 413 when rows exceed MAX_ROWS", async () => {
    const wh = await seedWarehouse();
    const rows = Array.from({ length: 5001 }, (_, i) => `ROW-${i},1`).join("\n");
    const buffer = Buffer.from(`BARCODE,${wh.slug}\n` + rows);
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({
      statusCode: 413,
    });
  });
});

describe("rmStockImportService.preview — BARCODE + warehouse columns, GOOD only", () => {
  async function seedSecondWarehouse() {
    return prisma.warehouse.create({ data: { slug: "rm-stkimp-cap-b", name: "RM StkImp B", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
  }

  test("accepts uppercase warehouse headers and sets every cell to GOOD at the stored slug", async () => {
    const rm = await seedRm("RM-SKIMP-BC-W01");
    const wh = await seedWarehouse();
    const whB = await seedSecondWarehouse();
    const result = await importService.preview(Buffer.from(
      `BARCODE,${wh.slug.toUpperCase()},${whB.slug.toUpperCase()}\n${rm.barcode},10,2.5\n`,
    ), ACTOR);
    expect(result.valid).toBe(2);
    expect(result.rows.map((r) => [r.location, r.condition, r.qty])).toEqual([
      [wh.slug, "GOOD", 10],
      [whB.slug, "GOOD", 2.5],
    ]);
  });

  test("skips empty cells and keeps an explicit 0", async () => {
    const rm = await seedRm("RM-SKIMP-BC-W02");
    const wh = await seedWarehouse();
    const whB = await seedSecondWarehouse();
    const result = await importService.preview(Buffer.from(
      `BARCODE,${wh.slug},${whB.slug}\n${rm.barcode},,0\n`,
    ), ACTOR);
    expect(result.total).toBe(1);
    expect(result.rows[0]).toMatchObject({ location: whB.slug, condition: "GOOD", qty: 0, errors: [] });
  });

  test("rejects a file without BARCODE or without a warehouse column", async () => {
    const wh = await seedWarehouse();
    for (const csv of [`CODE,${wh.slug}\nX,1\n`, "BARCODE\nX\n"]) {
      await expect(importService.preview(Buffer.from(csv), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    }
  });

  test("rejects an unknown warehouse header and lists the valid slugs", async () => {
    const wh = await seedWarehouse();
    const error = await importService.preview(Buffer.from(`BARCODE,${wh.slug},NOPE-WH\nX,1,2\n`), ACTOR).catch((e: unknown) => e);
    expect(error).toMatchObject({ statusCode: 400 });
    expect(String((error as Error).message)).toContain("nope-wh");
    expect(String((error as Error).message)).toContain(wh.slug);
  });

  test("rejects the old long and CONDITION formats", async () => {
    const rm = await seedRm("RM-SKIMP-BC-W03");
    const wh = await seedWarehouse();
    for (const csv of [`BARCODE,LOCATION,QTY\n${rm.barcode},${wh.slug},5\n`, `BARCODE,LOCATION,CONDITION,QTY\n${rm.barcode},${wh.slug},GOOD,5\n`]) {
      await expect(importService.preview(Buffer.from(csv), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    }
  });

  test("rejects a duplicate warehouse column", async () => {
    const wh = await seedWarehouse();
    const error = await importService.preview(Buffer.from(`BARCODE,${wh.slug},${wh.slug.toUpperCase()}\nX,1,2\n`), ACTOR).catch((e: unknown) => e);
    expect(error).toMatchObject({ statusCode: 400 });
    expect(String((error as Error).message)).toContain("duplikat");
  });

  test("rejects a negative QTY per cell and duplicate BARCODE rows", async () => {
    const rm = await seedRm("RM-SKIMP-BC-W04");
    const rmB = await seedRm("RM-SKIMP-BC-W05");
    const wh = await seedWarehouse();
    const result = await importService.preview(Buffer.from(
      `BARCODE,${wh.slug}\n${rm.barcode},1\n${rm.barcode},2\n${rmB.barcode},-1\n`,
    ), ACTOR);
    expect(result.valid).toBe(0);
    expect(result.rows[0]!.errors.join(" ")).toContain("duplikat");
    expect(result.rows[2]!.errors.length).toBeGreaterThan(0);
  });

  test("rejects a QTY with a thousands dot and accepts a plain or decimal QTY", async () => {
    // sanitizeNumber reads "1.580" as 1.58; an Indonesian spreadsheet means 1580.
    const rm = await seedRm("RM-SKIMP-BC-W07");
    const rmB = await seedRm("RM-SKIMP-BC-W08");
    const rmC = await seedRm("RM-SKIMP-BC-W09");
    const wh = await seedWarehouse();
    const result = await importService.preview(Buffer.from(
      `BARCODE,${wh.slug}\n${rm.barcode},1.580\n${rmB.barcode},12.345.678\n${rmC.barcode},1.58\n`,
    ), ACTOR);
    expect(result.valid).toBe(1);
    expect(result.rows[0]!.errors.join(" ")).toContain("ambigu");
    // Two dots never parse as a number, so the number rule rejects it first.
    expect(result.rows[1]!.errors.length).toBeGreaterThan(0);
    expect(result.rows[2]).toMatchObject({ qty: 1.58, errors: [] });
  });

  test("rejects a QTY with a decimal comma and accepts a thousands comma (rm-stock BR7)", async () => {
    // sanitizeNumber drops every comma, so "12,5" would read as 125.
    const rm = await seedRm("RM-SKIMP-BC-W10");
    const rmB = await seedRm("RM-SKIMP-BC-W11");
    const wh = await seedWarehouse();
    const result = await importService.preview(Buffer.from(
      `BARCODE,${wh.slug}\n${rm.barcode},"12,5"\n${rmB.barcode},"1,580"\n`,
    ), ACTOR);
    expect(result.valid).toBe(1);
    expect(result.rows[0]!.errors.join(" ")).toContain("ambigu");
    expect(result.rows[1]).toMatchObject({ qty: 1580, errors: [] });
  });

  test("rejects cells in a QC_INCOMING warehouse column", async () => {
    const rm = await seedRm("RM-SKIMP-BC-W06");
    await prisma.warehouse.create({ data: { slug: "rm-stkimp-cap-qc", name: "RM StkImp QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", updated_by: ACTOR } });
    const result = await importService.preview(Buffer.from(`BARCODE,rm-stkimp-cap-qc\n${rm.barcode},1\n`), ACTOR);
    expect(result.valid).toBe(0);
    expect(result.rows[0]!.errors.join(" ")).toContain("QC_INCOMING");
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

describe("rmStockImportService.execute — Asia/Jakarta correction window (#140)", () => {
  afterEach(() => { setSystemTime(); });

  const seedPreview = async (): Promise<string> => {
    const importId = crypto.randomUUID();
    const payload: ResponseRMStockImportPreviewDTO = {
      import_id: importId,
      total: 1,
      valid: 1,
      invalid: 0,
      createdAt: Date.now(),
      rows: [{ barcode: "RM-SKIMP-BC-001", location: "rm-stkimp-wh", condition: "GOOD", qty: 10, errors: [] }],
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

describe("rmStockImportService.template", () => {
  const TPL = "rm-stkimp-tpl-";

  async function seedTplWarehouse(suffix: string, data: { stock_role?: "QC_INCOMING"; deleted?: boolean } = {}) {
    return prisma.warehouse.create({
      data: {
        slug: `${TPL}${suffix}`,
        name: `RM Tpl ${suffix}`,
        type: ["RAW_MATERIAL"],
        stock_role: data.stock_role ?? "STANDARD",
        deleted_at: data.deleted ? new Date() : null,
        updated_by: ACTOR,
      },
    });
  }

  afterEach(async () => {
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: TPL } } });
  });

  const lines = (buf: Buffer) => buf.toString("utf8").replace(/^﻿/, "").split("\r\n").filter(Boolean);

  test("header lists active non-QC RM warehouses only", async () => {
    await seedTplWarehouse("std");
    await seedTplWarehouse("qc", { stock_role: "QC_INCOMING" });
    await seedTplWarehouse("gone", { deleted: true });
    const header = lines(await importService.template())[0]!.split(",");
    expect(header[0]).toBe("BARCODE");
    expect(header).toContain(`${TPL}std`);
    expect(header).not.toContain(`${TPL}qc`);
    expect(header).not.toContain(`${TPL}gone`);
  });

  test("rows hold active materials with a barcode; qty cells are empty", async () => {
    await seedTplWarehouse("std");
    const live = await seedRm("RM-SKIMP-TPL-1");
    const gone = await seedRm("RM-SKIMP-TPL-2");
    await prisma.rawMaterial.update({ where: { id: gone.id }, data: { deleted_at: new Date() } });
    const noBarcode = await seedRm("RM-SKIMP-TPL-3");
    await prisma.rawMaterial.update({ where: { id: noBarcode.id }, data: { barcode: null } });

    const all = lines(await importService.template());
    const cols = all[0]!.split(",").length;
    const row = all.find((l) => l.startsWith(`${live.barcode},`))!;
    expect(row).toBeDefined();
    expect(row.split(",").length).toBe(cols);
    expect(all.some((l) => l.startsWith("RM-SKIMP-TPL-2"))).toBe(false);
    expect(all.some((l) => l.startsWith("RM-SKIMP-TPL-3"))).toBe(false);
    for (const l of all.slice(1)) expect(l.split(",").slice(1).every((c) => c === "")).toBe(true);
  });

  test("buffer starts with UTF-8 BOM and uses CRLF", async () => {
    const buf = await importService.template();
    expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(buf.toString("utf8")).toContain("\r\n");
    expect(buf.toString("utf8").replace(/\r\n/g, "")).not.toContain("\n");
  });

  test("barcode starting with = is escaped", async () => {
    await seedTplWarehouse("std");
    await seedRm("=RM-SKIMP-TPL-F");
    const all = lines(await importService.template());
    expect(all.some((l) => l.startsWith("'=RM-SKIMP-TPL-F,"))).toBe(true);
    expect(all.some((l) => l.startsWith("=RM-SKIMP-TPL-F"))).toBe(false);
  });

  test("round trip: empty template previews 0 rows; one filled cell is 1 valid GOOD row", async () => {
    await seedTplWarehouse("std");
    const rm = await seedRm("RM-SKIMP-TPL-RT");
    const buf = await importService.template();
    const empty = await importService.preview(buf, ACTOR);
    expect(empty.total).toBe(0);

    const all = lines(buf);
    const col = all[0]!.split(",").indexOf(`${TPL}std`);
    const filled = all.map((l) => {
      if (!l.startsWith(`${rm.barcode},`)) return l;
      const cells = l.split(",");
      cells[col] = "7";
      return cells.join(",");
    });
    const result = await importService.preview(Buffer.from(filled.join("\r\n") + "\r\n"), ACTOR);
    expect(result.total).toBe(1);
    expect(result.valid).toBe(1);
    expect(result.rows[0]).toMatchObject({ barcode: rm.barcode, location: `${TPL}std`, condition: "GOOD", qty: 7 });
  });

  async function fillFirstCell(barcodeCell: string) {
    const all = lines(await importService.template());
    const col = all[0]!.split(",").indexOf(`${TPL}std`);
    const filled = all.map((l) => {
      if (!l.startsWith(`${barcodeCell},`)) return l;
      const cells = l.split(",");
      cells[col] = "5";
      return cells.join(",");
    });
    return importService.preview(Buffer.from(filled.join("\r\n") + "\r\n"), ACTOR);
  }

  test("round trip: template formula escape on a barcode starting with = or - is stripped on preview", async () => {
    await seedTplWarehouse("std");
    await seedRm("=RM-SKIMP-TPL-E1");
    await seedRm("-RM-SKIMP-TPL-E2");
    const eq = await fillFirstCell("'=RM-SKIMP-TPL-E1");
    expect(eq.total).toBe(1);
    expect(eq.valid).toBe(1);
    expect(eq.rows[0]).toMatchObject({ barcode: "=RM-SKIMP-TPL-E1", condition: "GOOD", qty: 5 });
    const dash = await fillFirstCell("'-RM-SKIMP-TPL-E2");
    expect(dash.valid).toBe(1);
    expect(dash.rows[0]).toMatchObject({ barcode: "-RM-SKIMP-TPL-E2" });
  });

  test("a barcode starting with ' not followed by a formula prefix is kept as is", async () => {
    await seedTplWarehouse("std");
    await seedRm("'RM-SKIMP-TPL-A1");
    const result = await fillFirstCell("'RM-SKIMP-TPL-A1");
    expect(result.valid).toBe(1);
    expect(result.rows[0]).toMatchObject({ barcode: "'RM-SKIMP-TPL-A1" });
  });
});
