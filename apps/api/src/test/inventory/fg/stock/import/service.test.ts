import { describe, test, expect, beforeEach, afterEach, setSystemTime } from "bun:test";
import { addPeriodMonths, currentPeriodMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import * as importService from "../../../../../modules/application/inventory/fg/stock/import/import.service.js";
import type { ResponseFGStockImportPreviewDTO } from "../../../../../modules/application/inventory/fg/stock/import/import.schema.js";
import { deleteItems, seedItem } from "../../fg-item.fixture.js";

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

// "contains": some test SKUs start with a formula prefix (= - ') before the shared STKIMP- part.
const ITEM_WHERE = { sku: { contains: "STKIMP-" } };

async function cleanItems() {
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await deleteItems(ITEM_WHERE);
}

beforeEach(async () => {
  await cleanItems();
});

afterEach(async () => {
  await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "stkimp-cap-" } } });
  await prisma.outlet.deleteMany({ where: { code: "STKIMP-OUT" } });
  await cleanItems();
});

describe("stockImportService.preview", () => {
  test("returns valid=0 when no rows match master", async () => {
    const wh = await seedWarehouse();
    const buffer = Buffer.from(`SKU,${wh.slug}\nNOPE-CODE,10\n`);
    const result = await importService.preview(buffer, ACTOR);
    expect(result.total).toBe(1);
    expect(result.valid).toBe(0);
    expect(result.invalid).toBe(1);
  });

  test("returns valid row when SKU + location column match master", async () => {
    const fg = await seedItem({ sku: "STKIMP-FG-001", slug: "stkimp-fg-001", name: "Import Test FG", roles: ["FG"] });
    const wh = await seedWarehouse();
    const buffer = Buffer.from(`SKU,${wh.slug}\n${fg.sku},25\n`);

    const result = await importService.preview(buffer, ACTOR);
    expect(result.valid).toBe(1);
    expect(result.invalid).toBe(0);
  });

  test("the old CODE header is still read as SKU (alias)", async () => {
    const fg = await seedItem({ sku: "STKIMP-FG-002", slug: "stkimp-fg-002", name: "Import Test FG alias", roles: ["FG"] });
    const wh = await seedWarehouse();
    const result = await importService.preview(Buffer.from(`CODE,${wh.slug}\n${fg.sku},25\n`), ACTOR);
    expect(result.valid).toBe(1);
    expect(result.rows[0]).toMatchObject({ sku: fg.sku, location: wh.slug, condition: "GOOD", qty: 25, errors: [] });
  });

  test("a row is invalid for an unknown SKU, an item in Trash, and an item without the FG role", async () => {
    const trashed = await seedItem({ sku: "STKIMP-FG-003", slug: "stkimp-fg-003", roles: ["FG"], deleted_at: new Date() });
    const rmOnly = await seedItem({ sku: "STKIMP-RM-004", slug: "stkimp-rm-004", roles: ["RM"] });
    const wh = await seedWarehouse();
    const result = await importService.preview(Buffer.from(`SKU,${wh.slug}\n${trashed.sku},1\n${rmOnly.sku},2\nSTKIMP-NOPE,3\n`), ACTOR);
    expect(result.valid).toBe(0);
    expect(result.rows[0]!.errors).toContain(`Barang FG dengan SKU '${trashed.sku}' tidak ditemukan`);
    expect(result.rows[1]!.errors).toContain(`Barang FG dengan SKU '${rmOnly.sku}' tidak ditemukan`);
    expect(result.rows[2]!.errors).toContain("Barang FG dengan SKU 'STKIMP-NOPE' tidak ditemukan");
  });

  test("throws 400 on empty file", async () => {
    const buffer = Buffer.from("SKU,stkimp-wh-fg\n");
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

async function seedFg(code: string) {
  return seedItem({ sku: code, slug: code.toLowerCase(), name: `Import Test ${code}`, roles: ["FG"] });
}

async function seedOutlet() {
  return prisma.outlet.upsert({
    where: { code: "STKIMP-OUT" },
    update: { deleted_at: null },
    create: { code: "STKIMP-OUT", slug: "stkimp-out", name: "StkImp Outlet" },
  });
}

describe("stockImportService.preview — SKU + location columns, GOOD only", () => {
  test("accepts warehouse slugs and outlet codes in any case and sets every cell to GOOD at the stored form", async () => {
    const fg = await seedFg("STKIMP-FG-W01");
    const wh = await seedWarehouse();
    const outlet = await seedOutlet();
    const result = await importService.preview(Buffer.from(
      `SKU,${wh.slug.toUpperCase()},${outlet.code.toLowerCase()}\n${fg.sku},10,3\n`,
    ), ACTOR);
    expect(result.valid).toBe(2);
    expect(result.rows.map((r) => [r.location, r.condition, r.qty])).toEqual([
      [wh.slug, "GOOD", 10],
      [outlet.code, "GOOD", 3],
    ]);
  });

  test("skips empty cells and keeps an explicit 0", async () => {
    const fg = await seedFg("STKIMP-FG-W02");
    const wh = await seedWarehouse();
    const outlet = await seedOutlet();
    const result = await importService.preview(Buffer.from(`SKU,${wh.slug},${outlet.code}\n${fg.sku},,0\n`), ACTOR);
    expect(result.total).toBe(1);
    expect(result.rows[0]).toMatchObject({ location: outlet.code, condition: "GOOD", qty: 0, errors: [] });
  });

  test("rejects a file without SKU or without a location column", async () => {
    const wh = await seedWarehouse();
    // ITEM is not an identity header (CODE and BARCODE are accepted as SKU aliases).
    for (const csv of [`ITEM,${wh.slug}\nX,1\n`, "SKU\nX\n"]) {
      const error = await importService.preview(Buffer.from(csv), ACTOR).catch((e: unknown) => e);
      expect(error).toMatchObject({ statusCode: 400 });
      expect(String((error as Error).message)).toBe("Format file harus SKU diikuti kode gudang FG / kode outlet");
    }
  });

  test("rejects an unknown location header", async () => {
    const wh = await seedWarehouse();
    const error = await importService.preview(Buffer.from(`SKU,${wh.slug},NOPE-LOC\nX,1,2\n`), ACTOR).catch((e: unknown) => e);
    expect(error).toMatchObject({ statusCode: 400 });
    expect(String((error as Error).message)).toContain("NOPE-LOC");
  });

  test("rejects the old long and CONDITION formats", async () => {
    const fg = await seedFg("STKIMP-FG-W03");
    const wh = await seedWarehouse();
    for (const csv of [`SKU,LOCATION,QTY\n${fg.sku},${wh.slug},5\n`, `SKU,LOCATION,CONDITION,QTY\n${fg.sku},${wh.slug},GOOD,5\n`]) {
      await expect(importService.preview(Buffer.from(csv), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    }
  });

  test("rejects a duplicate location column", async () => {
    const wh = await seedWarehouse();
    const error = await importService.preview(Buffer.from(`SKU,${wh.slug},${wh.slug.toUpperCase()}\nX,1,2\n`), ACTOR).catch((e: unknown) => e);
    expect(error).toMatchObject({ statusCode: 400 });
    expect(String((error as Error).message)).toContain("duplikat");
  });

  test("rejects a negative or decimal QTY per cell and duplicate SKU rows", async () => {
    const fg = await seedFg("STKIMP-FG-W04");
    const fgB = await seedFg("STKIMP-FG-W05");
    const wh = await seedWarehouse();
    const outlet = await seedOutlet();
    const result = await importService.preview(Buffer.from(
      `SKU,${wh.slug},${outlet.code}\n${fg.sku},1,\n${fg.sku},2,\n${fgB.sku},-1,1.5\n`,
    ), ACTOR);
    expect(result.valid).toBe(0);
    expect(result.rows[0]!.errors.join(" ")).toContain(`Baris duplikat untuk SKU '${fg.sku}' di lokasi '${wh.slug}'`);
    expect(result.rows.slice(2).every((r) => r.errors.length > 0)).toBe(true);
  });

  test("rejects a QTY with a thousands dot or a decimal comma (rm-stock BR7)", async () => {
    // sanitizeNumber reads "1.000" as 1 and drops the comma of "12,5" (125); an Indonesian spreadsheet means 1000 and 12.5.
    const fg = await seedFg("STKIMP-FG-W07");
    const fgB = await seedFg("STKIMP-FG-W08");
    const fgC = await seedFg("STKIMP-FG-W09");
    const wh = await seedWarehouse();
    const result = await importService.preview(Buffer.from(
      `SKU,${wh.slug}\n${fg.sku},1.000\n${fgB.sku},"12,5"\n${fgC.sku},1000\n`,
    ), ACTOR);
    expect(result.valid).toBe(1);
    expect(result.rows[0]!.errors.join(" ")).toContain("ambigu");
    expect(result.rows[1]!.errors.join(" ")).toContain("ambigu");
    expect(result.rows[2]).toMatchObject({ qty: 1000, errors: [] });
  });

  test("rejects cells in a QC_INCOMING warehouse column", async () => {
    const fg = await seedFg("STKIMP-FG-W06");
    await prisma.warehouse.create({ data: { slug: "stkimp-cap-qc", name: "StkImp QC", type: ["RAW_MATERIAL", "FINISH_GOODS"], stock_role: "QC_INCOMING", updated_by: ACTOR } });
    const result = await importService.preview(Buffer.from(`SKU,stkimp-cap-qc\n${fg.sku},1\n`), ACTOR);
    expect(result.valid).toBe(0);
    expect(result.rows[0]!.errors.join(" ")).toContain("QC_INCOMING");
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
          sku: "STKIMP-FG-001",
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
          sku: "STKIMP-FG-001",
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
      rows: [{ sku: "STKIMP-FG-001", location: "stkimp-wh-fg", condition: "GOOD", qty: 10, errors: [] }],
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

describe("stockImportService.template", () => {
  const TPL = "stkimp-tpl-";

  async function seedTplWarehouse(
    suffix: string,
    data: { stock_role?: "QC_INCOMING"; deleted?: boolean; type?: ("FINISH_GOODS" | "RAW_MATERIAL")[] } = {},
  ) {
    return prisma.warehouse.create({
      data: {
        slug: `${TPL}${suffix}`,
        name: `FG Tpl ${suffix}`,
        type: data.type ?? ["FINISH_GOODS"],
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

  test("header lists active non-QC FG warehouses only, no outlet column", async () => {
    await seedTplWarehouse("std");
    await seedTplWarehouse("qc", { stock_role: "QC_INCOMING", type: ["FINISH_GOODS", "RAW_MATERIAL"] });
    await seedTplWarehouse("gone", { deleted: true });
    await seedTplWarehouse("rmonly", { type: ["RAW_MATERIAL"] });
    await seedOutlet();
    const header = lines(await importService.template())[0]!.split(",");
    expect(header[0]).toBe("SKU");
    expect(header).toContain(`${TPL}std`);
    expect(header).not.toContain(`${TPL}qc`);
    expect(header).not.toContain(`${TPL}gone`);
    expect(header).not.toContain(`${TPL}rmonly`);
    expect(header).not.toContain("STKIMP-OUT");
  });

  test("rows hold active finish goods; qty cells are empty", async () => {
    await seedTplWarehouse("std");
    const live = await seedFg("STKIMP-FG-T01");
    const gone = await seedFg("STKIMP-FG-T02");
    await prisma.item.update({ where: { id: gone.id }, data: { deleted_at: new Date() } });
    await seedItem({ sku: "STKIMP-RM-T04", slug: "stkimp-rm-t04", roles: ["RM"] });
    const lostRole = await seedFg("STKIMP-FG-T05");
    await prisma.finishGoodDetail.update({ where: { item_id: lostRole.id }, data: { removed_at: new Date() } });

    const all = lines(await importService.template());
    const cols = all[0]!.split(",").length;
    const row = all.find((l) => l.startsWith(`${live.sku},`))!;
    expect(row).toBeDefined();
    expect(row.split(",").length).toBe(cols);
    expect(all.some((l) => l.startsWith("STKIMP-FG-T02"))).toBe(false);
    expect(all.some((l) => l.startsWith("STKIMP-RM-T04"))).toBe(false);
    expect(all.some((l) => l.startsWith("STKIMP-FG-T05"))).toBe(false);
    for (const l of all.slice(1)) expect(l.split(",").slice(1).every((c) => c === "")).toBe(true);
  });

  test("buffer starts with UTF-8 BOM and uses CRLF", async () => {
    const buf = await importService.template();
    expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(buf.toString("utf8")).toContain("\r\n");
    expect(buf.toString("utf8").replace(/\r\n/g, "")).not.toContain("\n");
  });

  test("code starting with = is escaped", async () => {
    await seedTplWarehouse("std");
    await seedItem({ sku: "=STKIMP-FG-T09", slug: "stkimp-fg-t09", name: "Import Test =T09", roles: ["FG"] });
    const all = lines(await importService.template());
    expect(all.some((l) => l.startsWith("'=STKIMP-FG-T09,"))).toBe(true);
    expect(all.some((l) => l.startsWith("=STKIMP-FG-T09"))).toBe(false);
  });

  test("round trip: empty template previews 0 rows; one filled cell is 1 valid GOOD row", async () => {
    await seedTplWarehouse("std");
    const fg = await seedFg("STKIMP-FG-T03");
    const buf = await importService.template();
    expect((await importService.preview(buf, ACTOR)).total).toBe(0);

    const all = lines(buf);
    const col = all[0]!.split(",").indexOf(`${TPL}std`);
    const filled = all.map((l) => {
      if (!l.startsWith(`${fg.sku},`)) return l;
      const cells = l.split(",");
      cells[col] = "7";
      return cells.join(",");
    });
    const result = await importService.preview(Buffer.from(filled.join("\r\n") + "\r\n"), ACTOR);
    expect(result.total).toBe(1);
    expect(result.valid).toBe(1);
    expect(result.rows[0]).toMatchObject({ sku: fg.sku, location: `${TPL}std`, condition: "GOOD", qty: 7 });
  });

  async function createFgWithCode(code: string, n: number) {
    return seedItem({ sku: code, slug: `stkimp-fg-esc-${n}`, name: `Import Test Esc ${n}`, roles: ["FG"] });
  }

  async function fillFirstCell(codeCell: string) {
    const all = lines(await importService.template());
    const col = all[0]!.split(",").indexOf(`${TPL}std`);
    const filled = all.map((l) => {
      if (!l.startsWith(`${codeCell},`)) return l;
      const cells = l.split(",");
      cells[col] = "5";
      return cells.join(",");
    });
    return importService.preview(Buffer.from(filled.join("\r\n") + "\r\n"), ACTOR);
  }

  test("round trip: template formula escape on a code starting with = or - is stripped on preview", async () => {
    await seedTplWarehouse("std");
    await createFgWithCode("=STKIMP-FG-E1", 1);
    await createFgWithCode("-STKIMP-FG-E2", 2);
    const eq = await fillFirstCell("'=STKIMP-FG-E1");
    expect(eq.total).toBe(1);
    expect(eq.valid).toBe(1);
    expect(eq.rows[0]).toMatchObject({ sku: "=STKIMP-FG-E1", condition: "GOOD", qty: 5 });
    const dash = await fillFirstCell("'-STKIMP-FG-E2");
    expect(dash.valid).toBe(1);
    expect(dash.rows[0]).toMatchObject({ sku: "-STKIMP-FG-E2" });
  });

  test("a code starting with ' not followed by a formula prefix is kept as is", async () => {
    await seedTplWarehouse("std");
    await createFgWithCode("'STKIMP-FG-A1", 3);
    const result = await fillFirstCell("'STKIMP-FG-A1");
    expect(result.valid).toBe(1);
    expect(result.rows[0]).toMatchObject({ sku: "'STKIMP-FG-A1" });
  });
});
