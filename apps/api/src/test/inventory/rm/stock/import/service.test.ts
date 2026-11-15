import { describe, test, expect, beforeEach, afterEach, setSystemTime } from "bun:test";
import { addPeriodMonths, currentPeriodMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import * as importService from "../../../../../modules/application/inventory/rm/stock/import/import.service.js";
import type { ResponseRMStockImportPreviewDTO } from "../../../../../modules/application/inventory/rm/stock/import/import.schema.js";
import { deleteItems, seedItem } from "../../../fg/fg-item.fixture.js";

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

async function seedRm(sku: string, extra: { roles?: Array<"FG" | "RM">; deleted_at?: Date } = {}) {
  return seedItem({
    sku,
    slug: `rm-stkimp-${sku.toLowerCase()}`,
    name: `RM Import Test ${sku}`,
    roles: extra.roles ?? ["RM"],
    deleted_at: extra.deleted_at ?? null,
  });
}

// "contains": some test SKUs start with a formula prefix (= - ') before the shared RM-SKIMP- part.
const ITEM_WHERE = { sku: { contains: "RM-SKIMP-" } };

async function cleanItems() {
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await deleteItems(ITEM_WHERE);
}

beforeEach(async () => {
  await cleanItems();
});

afterEach(async () => {
  await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "rm-stkimp-cap-" } } });
  await cleanItems();
});

describe("rmStockImportService.preview", () => {
  test("returns valid=0 when no rows match master", async () => {
    const wh = await seedWarehouse();
    const buffer = Buffer.from(`SKU,${wh.slug}\nNOPE-BC,10.5\n`);
    const result = await importService.preview(buffer, ACTOR);
    expect(result.total).toBe(1);
    expect(result.valid).toBe(0);
    expect(result.invalid).toBe(1);
  });

  test("returns valid row when SKU + warehouse column match master", async () => {
    const rm = await seedRm("RM-SKIMP-BC-001");
    const wh = await seedWarehouse();
    const buffer = Buffer.from(`SKU,${wh.slug}\n${rm.sku},25.5\n`);

    const result = await importService.preview(buffer, ACTOR);
    expect(result.valid).toBe(1);
    expect(result.invalid).toBe(0);
  });

  test("the old BARCODE header is still read as SKU (alias)", async () => {
    const rm = await seedRm("RM-SKIMP-BC-002");
    const wh = await seedWarehouse();
    const result = await importService.preview(Buffer.from(`BARCODE,${wh.slug}\n${rm.sku},25.5\n`), ACTOR);
    expect(result.valid).toBe(1);
    expect(result.rows[0]).toMatchObject({ sku: rm.sku, location: wh.slug, condition: "GOOD", qty: 25.5, errors: [] });
  });

  test("a row is invalid for an unknown SKU, an item in Trash, and an item without the RM role", async () => {
    const trashed = await seedRm("RM-SKIMP-BC-003", { deleted_at: new Date() });
    const fgOnly = await seedRm("RM-SKIMP-BC-004", { roles: ["FG"] });
    const wh = await seedWarehouse();
    const result = await importService.preview(Buffer.from(`SKU,${wh.slug}\n${trashed.sku},1\n${fgOnly.sku},2\nRM-SKIMP-NOPE,3\n`), ACTOR);
    expect(result.valid).toBe(0);
    expect(result.rows[0]!.errors).toContain(`Barang RM dengan SKU '${trashed.sku}' tidak ditemukan`);
    expect(result.rows[1]!.errors).toContain(`Barang RM dengan SKU '${fgOnly.sku}' tidak ditemukan`);
    expect(result.rows[2]!.errors).toContain("Barang RM dengan SKU 'RM-SKIMP-NOPE' tidak ditemukan");
  });

  test("a fractional QTY for an item that also has the FG role is a row error", async () => {
    const dual = await seedRm("RM-SKIMP-BC-005", { roles: ["FG", "RM"] });
    const wh = await seedWarehouse();
    const fractional = await importService.preview(Buffer.from(`SKU,${wh.slug}\n${dual.sku},2.5\n`), ACTOR);
    expect(fractional.rows[0]!.errors).toContain("QTY harus bilangan bulat untuk barang dengan peran FG");
    const whole = await importService.preview(Buffer.from(`SKU,${wh.slug}\n${dual.sku},3\n`), ACTOR);
    expect(whole.rows[0]!.errors).toEqual([]);
  });

  test("throws 400 on empty file", async () => {
    const buffer = Buffer.from("SKU,rm-stkimp-wh\n");
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  test("throws 413 when rows exceed MAX_ROWS", async () => {
    const wh = await seedWarehouse();
    const rows = Array.from({ length: 5001 }, (_, i) => `ROW-${i},1`).join("\n");
    const buffer = Buffer.from(`SKU,${wh.slug}\n` + rows);
    await expect(importService.preview(buffer, ACTOR)).rejects.toMatchObject({
      statusCode: 413,
    });
  });
});

describe("rmStockImportService.preview — SKU + warehouse columns, GOOD only", () => {
  async function seedSecondWarehouse() {
    return prisma.warehouse.create({ data: { slug: "rm-stkimp-cap-b", name: "RM StkImp B", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
  }

  test("accepts uppercase warehouse headers and sets every cell to GOOD at the stored slug", async () => {
    const rm = await seedRm("RM-SKIMP-BC-W01");
    const wh = await seedWarehouse();
    const whB = await seedSecondWarehouse();
    const result = await importService.preview(Buffer.from(
      `SKU,${wh.slug.toUpperCase()},${whB.slug.toUpperCase()}\n${rm.sku},10,2.5\n`,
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
      `SKU,${wh.slug},${whB.slug}\n${rm.sku},,0\n`,
    ), ACTOR);
    expect(result.total).toBe(1);
    expect(result.rows[0]).toMatchObject({ location: whB.slug, condition: "GOOD", qty: 0, errors: [] });
  });

  test("rejects a file without SKU or without a warehouse column", async () => {
    const wh = await seedWarehouse();
    // ITEM is not an identity header (CODE and BARCODE are accepted as SKU aliases).
    for (const csv of [`ITEM,${wh.slug}\nX,1\n`, "SKU\nX\n"]) {
      const error = await importService.preview(Buffer.from(csv), ACTOR).catch((e: unknown) => e);
      expect(error).toMatchObject({ statusCode: 400 });
      expect(String((error as Error).message)).toContain("Format file harus SKU diikuti kode gudang RM (");
    }
  });

  test("rejects an unknown warehouse header and lists the valid slugs", async () => {
    const wh = await seedWarehouse();
    const error = await importService.preview(Buffer.from(`SKU,${wh.slug},NOPE-WH\nX,1,2\n`), ACTOR).catch((e: unknown) => e);
    expect(error).toMatchObject({ statusCode: 400 });
    expect(String((error as Error).message)).toContain("nope-wh");
    expect(String((error as Error).message)).toContain(wh.slug);
  });

  test("rejects the old long and CONDITION formats", async () => {
    const rm = await seedRm("RM-SKIMP-BC-W03");
    const wh = await seedWarehouse();
    for (const csv of [`SKU,LOCATION,QTY\n${rm.sku},${wh.slug},5\n`, `SKU,LOCATION,CONDITION,QTY\n${rm.sku},${wh.slug},GOOD,5\n`]) {
      await expect(importService.preview(Buffer.from(csv), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    }
  });

  test("rejects a duplicate warehouse column", async () => {
    const wh = await seedWarehouse();
    const error = await importService.preview(Buffer.from(`SKU,${wh.slug},${wh.slug.toUpperCase()}\nX,1,2\n`), ACTOR).catch((e: unknown) => e);
    expect(error).toMatchObject({ statusCode: 400 });
    expect(String((error as Error).message)).toContain("duplikat");
  });

  test("rejects a negative QTY per cell and duplicate SKU rows", async () => {
    const rm = await seedRm("RM-SKIMP-BC-W04");
    const rmB = await seedRm("RM-SKIMP-BC-W05");
    const wh = await seedWarehouse();
    const result = await importService.preview(Buffer.from(
      `SKU,${wh.slug}\n${rm.sku},1\n${rm.sku},2\n${rmB.sku},-1\n`,
    ), ACTOR);
    expect(result.valid).toBe(0);
    expect(result.rows[0]!.errors.join(" ")).toContain(`Baris duplikat untuk SKU '${rm.sku}' di gudang '${wh.slug}'`);
    expect(result.rows[2]!.errors.length).toBeGreaterThan(0);
  });

  test("rejects a QTY with a thousands dot and accepts a plain or decimal QTY", async () => {
    // sanitizeNumber reads "1.580" as 1.58; an Indonesian spreadsheet means 1580.
    const rm = await seedRm("RM-SKIMP-BC-W07");
    const rmB = await seedRm("RM-SKIMP-BC-W08");
    const rmC = await seedRm("RM-SKIMP-BC-W09");
    const wh = await seedWarehouse();
    const result = await importService.preview(Buffer.from(
      `SKU,${wh.slug}\n${rm.sku},1.580\n${rmB.sku},12.345.678\n${rmC.sku},1.58\n`,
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
      `SKU,${wh.slug}\n${rm.sku},"12,5"\n${rmB.sku},"1,580"\n`,
    ), ACTOR);
    expect(result.valid).toBe(1);
    expect(result.rows[0]!.errors.join(" ")).toContain("ambigu");
    expect(result.rows[1]).toMatchObject({ qty: 1580, errors: [] });
  });

  test("rejects cells in a QC_INCOMING warehouse column", async () => {
    const rm = await seedRm("RM-SKIMP-BC-W06");
    await prisma.warehouse.create({ data: { slug: "rm-stkimp-cap-qc", name: "RM StkImp QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", updated_by: ACTOR } });
    const result = await importService.preview(Buffer.from(`SKU,rm-stkimp-cap-qc\n${rm.sku},1\n`), ACTOR);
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
          sku: "RM-SKIMP-BC-001",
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
          sku: "RM-SKIMP-BC-001",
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
      rows: [{ sku: "RM-SKIMP-BC-001", location: "rm-stkimp-wh", condition: "GOOD", qty: 10, errors: [] }],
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
    expect(header[0]).toBe("SKU");
    expect(header).toContain(`${TPL}std`);
    expect(header).not.toContain(`${TPL}qc`);
    expect(header).not.toContain(`${TPL}gone`);
  });

  test("rows hold active materials with the RM role; qty cells are empty", async () => {
    await seedTplWarehouse("std");
    const live = await seedRm("RM-SKIMP-TPL-1");
    const gone = await seedRm("RM-SKIMP-TPL-2");
    await prisma.item.update({ where: { id: gone.id }, data: { deleted_at: new Date() } });
    // An item without the RM role (FG only) is left out of the RM template.
    await seedRm("RM-SKIMP-TPL-3", { roles: ["FG"] });

    const all = lines(await importService.template());
    const cols = all[0]!.split(",").length;
    const row = all.find((l) => l.startsWith(`${live.sku},`))!;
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

  test("SKU starting with = is escaped", async () => {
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
      if (!l.startsWith(`${rm.sku},`)) return l;
      const cells = l.split(",");
      cells[col] = "7";
      return cells.join(",");
    });
    const result = await importService.preview(Buffer.from(filled.join("\r\n") + "\r\n"), ACTOR);
    expect(result.total).toBe(1);
    expect(result.valid).toBe(1);
    expect(result.rows[0]).toMatchObject({ sku: rm.sku, location: `${TPL}std`, condition: "GOOD", qty: 7 });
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

  test("round trip: template formula escape on a SKU starting with = or - is stripped on preview", async () => {
    await seedTplWarehouse("std");
    await seedRm("=RM-SKIMP-TPL-E1");
    await seedRm("-RM-SKIMP-TPL-E2");
    const eq = await fillFirstCell("'=RM-SKIMP-TPL-E1");
    expect(eq.total).toBe(1);
    expect(eq.valid).toBe(1);
    expect(eq.rows[0]).toMatchObject({ sku: "=RM-SKIMP-TPL-E1", condition: "GOOD", qty: 5 });
    const dash = await fillFirstCell("'-RM-SKIMP-TPL-E2");
    expect(dash.valid).toBe(1);
    expect(dash.rows[0]).toMatchObject({ sku: "-RM-SKIMP-TPL-E2" });
  });

  test("a SKU starting with ' not followed by a formula prefix is kept as is", async () => {
    await seedTplWarehouse("std");
    await seedRm("'RM-SKIMP-TPL-A1");
    const result = await fillFirstCell("'RM-SKIMP-TPL-A1");
    expect(result.valid).toBe(1);
    expect(result.rows[0]).toMatchObject({ sku: "'RM-SKIMP-TPL-A1" });
  });
});
