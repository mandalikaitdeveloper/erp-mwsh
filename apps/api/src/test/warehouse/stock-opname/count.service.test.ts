import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as countService from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import * as planService from "../../../modules/application/warehouse/stock-opname/plan/plan.service.js";
import { COUNT_CSV_MAX_BYTES, parseCountedQty } from "../../../modules/application/warehouse/stock-opname/count/count-csv.utils.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { ensureSystemWarehouse } from "../../fixtures/system-warehouse.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createPerson, createPlanRow, month, systemActor, type Person } from "./fixtures.js";

const PREFIX = "socn";
const WH = "socn-wh-";
const all: WarehouseScope = { all: true };
const NOV20 = new Date("2026-11-20T03:00:00.000Z");
const people = {} as Record<"pj" | "other", Person>;
const ids = { fgWh: "", rmWh: "", qcWh: "", f1: "", f2: "", f3: "", gone: "", r1: "" };

const itemQuery = { page: 1, take: 100, sortBy: "code", sortOrder: "asc", uncounted_only: false, outside_only: false } as const;
const csv = (...lines: string[]) => Buffer.from(lines.join("\r\n"), "utf8");
const HEADER = "code,name,entity_type,counted_qty";
const HEADER_ID = `${HEADER},item_id`;

async function clean() {
    await cleanupOpnames(WH);
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: "SOCN-" } } } });
    await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: "SOCN-" } } } });
}

beforeAll(async () => {
    await cleanupRbacFixtures(PREFIX);
    await clean();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "SOCN-" } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: "SOCN-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    ids.fgWh = (await prisma.warehouse.create({ data: { slug: `${WH}fg`, name: "SOCN FG", type: ["FINISH_GOODS"] } })).id;
    ids.rmWh = (await prisma.warehouse.create({ data: { slug: `${WH}rm`, name: "SOCN RM", type: ["RAW_MATERIAL"] } })).id;
    ids.qcWh = (await ensureQcWarehouse()).id;
    ids.f1 = (await prisma.finishGood.create({ data: { code: "SOCN-F1", slug: "socn-f1", name: "Fiksi Satu" } })).id;
    ids.f2 = (await prisma.finishGood.create({ data: { code: "SOCN-F2", slug: "socn-f2", name: "Fiksi Dua" } })).id;
    ids.f3 = (await prisma.finishGood.create({ data: { code: "SOCN-F3", slug: "socn-f3", name: "Fiksi Tiga" } })).id;
    ids.gone = (await prisma.finishGood.create({ data: { code: "SOCN-GONE", slug: "socn-gone", name: "Gone", deleted_at: new Date() } })).id;
    ids.r1 = (await prisma.rawMaterial.create({ data: { barcode: "SOCN-R1", slug: "socn-r1", name: "Bahan Satu" } })).id;
    people.pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write]);
    people.other = await createPerson(PREFIX, "other", ["warehouse:read", PERM.read, PERM.write]);
});

afterEach(clean);

afterAll(async () => {
    await clean();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "SOCN-" } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: "SOCN-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    await cleanupRbacFixtures(PREFIX);
});

const pj = () => actorOf(people.pj);
const plan = (extra: Partial<Parameters<typeof createPlanRow>[0]> = {}) => createPlanRow({ warehouseId: ids.fgWh, pjId: people.pj.id, ...extra });
const fgBalance = (fg: string, period: string, qty: number, condition: "GOOD" | "REJECT" = "GOOD", warehouse = ids.fgWh) =>
    prisma.fGStock.create({ data: { fg_id: fg, location_id: warehouse, stock_condition: condition, period_month: month(period), qty } });

// Starts a plan through the service and answers its slug.
async function started(extra: Partial<Parameters<typeof createPlanRow>[0]> = {}) {
    const row = await plan(extra);
    await countService.start(row.slug, pj(), all, NOV20);
    return row.slug;
}

const socnItems = async (slug: string) => (await planService.listItems(slug, itemQuery, all)).items.filter((item) => (item.code ?? "").startsWith("SOCN-"));
const itemId = async (slug: string, code: string) => (await socnItems(slug)).find((item) => item.code === code)!.id;

// Since S7c2 the preview rows are a LEGACY or an ITEM branch. These tests use LEGACY opnames, so the rows are LEGACY rows.
type Preview = Awaited<ReturnType<typeof countService.previewCounts>>;
const legacyValid = (preview: Preview) => preview.valid.map((row) => {
  if (!("item_id" in row)) throw new Error("expected a LEGACY preview row");
  return row;
});
const legacyRejected = (preview: Preview) => preview.rejected.map((row) => {
  if (!("code" in row)) throw new Error("expected a LEGACY rejected row");
  return row;
});

describe("start (BR6-BR9)", () => {
  test("freezes the plan and snapshots the GOOD ledger balance of the count month (AC11)", async () => {
    await fgBalance(ids.f1, "2026-11", 200);
    await fgBalance(ids.f2, "2026-11", 50);
    await fgBalance(ids.f2, "2026-11", 7, "REJECT");
    const row = await plan();

    const detail = await countService.start(row.slug, pj(), all, NOV20);
    const stored = await prisma.stockOpnameItem.findMany({ where: { stock_opname_id: row.id, entity_type: "FG" } });
    const byEntity = new Map(stored.map((item) => [item.entity_id, item.system_qty.toNumber()]));

    expect(detail).toMatchObject({ status: "COUNTING", count_month: "2026-11", count_round: 1, started_at: NOV20, summary: { counted_count: 0, outside_count: null } });
    expect(byEntity.get(ids.f1)).toBe(200);
    expect(byEntity.get(ids.f2)).toBe(50);
    expect(byEntity.get(ids.f3)).toBe(0);
    expect(byEntity.has(ids.gone)).toBe(false);
    expect(stored.length).toBe(await prisma.finishGood.count({ where: { deleted_at: null } }));
    expect(stored.every((item) => item.counted_qty === null)).toBe(true);
    expect((await prisma.stockOpname.findUniqueOrThrow({ where: { id: row.id } })).started_by_id).toBe(people.pj.id);
  });

  test("takes the latest earlier row when the count month has none (AC38)", async () => {
    await prisma.rMStock.create({ data: { rm_id: ids.r1, location_id: ids.rmWh, stock_condition: "GOOD", period_month: month("2026-10"), qty: "100.00" } });
    const row = await plan({ warehouseId: ids.rmWh });

    await countService.start(row.slug, pj(), all, NOV20);

    const item = await prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: row.id, entity_id: ids.r1 } });
    expect(item.entity_type).toBe("RM");
    expect(item.system_qty.toFixed(2)).toBe("100.00");
    expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: row.id, entity_type: "FG" } })).toBe(0);
  });

  test("only the PJ or a system position starts (BR7)", async () => {
    const row = await plan();

    await expect(countService.start(row.slug, actorOf(people.other), all, NOV20)).rejects.toMatchObject({ statusCode: 403 });
    await expect(countService.start(row.slug, systemActor, all, NOV20)).resolves.toMatchObject({ status: "COUNTING" });
  });

  test("answers 409 STOCK_OPNAME_NOT_SCHEDULED before the scheduled date in Asia/Jakarta (AC9)", async () => {
    const row = await plan({ scheduledOn: "2026-11-30" });

    await expect(countService.start(row.slug, pj(), all, new Date("2026-11-29T16:59:00.000Z"))).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_NOT_SCHEDULED" });
    // 17:00 UTC is already 2026-11-30 in Jakarta.
    await expect(countService.start(row.slug, pj(), all, new Date("2026-11-29T17:00:00.000Z"))).resolves.toMatchObject({ status: "COUNTING", count_month: "2026-11" });
  });

  test("answers 409 STOCK_OPNAME_PERIOD_INVALID when the count month no longer fits the period and the plan stays planned (AC39)", async () => {
    const row = await plan({ scheduledOn: "2026-11-28", period: "2026-11" });

    await expect(countService.start(row.slug, pj(), all, new Date("2026-12-01T03:00:00.000Z"))).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_PERIOD_INVALID" });
    expect((await prisma.stockOpname.findUniqueOrThrow({ where: { id: row.id } })).status).toBe("PLANNED");
    expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: row.id } })).toBe(0);
  });

  test("answers 409 STOCK_OPNAME_ACTIVE_EXISTS while another opname of the Warehouse is active and changes nothing (AC7)", async () => {
    await plan({ status: "WAITING_APPROVAL" });
    const second = await plan();

    await expect(countService.start(second.slug, pj(), all, NOV20)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_ACTIVE_EXISTS" });
    expect((await prisma.stockOpname.findUniqueOrThrow({ where: { id: second.id } })).status).toBe("PLANNED");
    expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: second.id } })).toBe(0);
  });

  // S4-2c (BR49): the QC Warehouse is accepted now; only the system Warehouse "Dalam Perjalanan" stays refused.
  test("answers 409 for a status other than PLANNED, 404 outside the scope, and 400 for the IN_TRANSIT Warehouse", async () => {
    const counting = await plan({ status: "COUNTING" });
    const transit = await ensureSystemWarehouse();
    const planned = await plan({ warehouseId: transit.id });

    try {
      await expect(countService.start(counting.slug, pj(), all, NOV20)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
      await expect(countService.start(counting.slug, pj(), { all: false, slugs: [`${WH}rm`] }, NOV20)).rejects.toMatchObject({ statusCode: 404 });
      await expect(countService.start(planned.slug, pj(), all, NOV20)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_OPNAME_WAREHOUSE_INVALID" });
    } finally {
      await prisma.stockOpname.delete({ where: { id: planned.id } });
    }
  });
});

describe("saveCounts (BR11, BR12)", () => {
  test("saves counted quantities with the counter and keeps the last value of an item (AC15)", async () => {
    const slug = await started();
    const f1 = await itemId(slug, "SOCN-F1");

    await countService.saveCounts(slug, { items: [{ item_id: f1, entity_type: "FG", counted_qty: 12 }] }, pj(), all);
    const detail = await countService.saveCounts(slug, { items: [{ item_id: f1, entity_type: "FG", counted_qty: 15 }] }, pj(), all);

    const row = await prisma.stockOpnameItem.findUniqueOrThrow({ where: { id: f1 } });
    expect(row.counted_qty?.toNumber()).toBe(15);
    expect(row.counted_by_id).toBe(people.pj.id);
    expect(row.counted_at).not.toBeNull();
    expect(detail.summary).toMatchObject({ counted_count: 1, outside_count: null, accuracy_pct: null });
  });

  test("saves an RM quantity with two decimals", async () => {
    const row = await plan({ warehouseId: ids.rmWh });
    await countService.start(row.slug, pj(), all, NOV20);
    const r1 = await itemId(row.slug, "SOCN-R1");

    await countService.saveCounts(row.slug, { items: [{ item_id: r1, entity_type: "RM", counted_qty: 12.55 }] }, pj(), all);

    expect((await prisma.stockOpnameItem.findUniqueOrThrow({ where: { id: r1 } })).counted_qty?.toFixed(2)).toBe("12.55");
  });

  test("stores 12.34 exactly (AC8)", async () => {
    const row = await plan({ warehouseId: ids.rmWh });
    await countService.start(row.slug, pj(), all, NOV20);
    const r1 = await itemId(row.slug, "SOCN-R1");

    await countService.saveCounts(row.slug, { items: [{ item_id: r1, entity_type: "RM", counted_qty: 12.34 }] }, pj(), all);

    const stored = await prisma.stockOpnameItem.findUniqueOrThrow({ where: { id: r1 } });
    expect(stored.counted_qty?.toFixed(2)).toBe("12.34");
    expect(stored.counted_qty?.toString()).toBe("12.34");
  });

  test("refuses an item of another opname or with the wrong type with 422 STOCK_OPNAME_ITEM_UNKNOWN", async () => {
    const slug = await started();
    const other = await plan({ warehouseId: ids.rmWh });
    await countService.start(other.slug, pj(), all, NOV20);
    const foreign = await itemId(other.slug, "SOCN-R1");
    const f1 = await itemId(slug, "SOCN-F1");

    await expect(countService.saveCounts(slug, { items: [{ item_id: foreign, entity_type: "RM", counted_qty: 1 }] }, pj(), all)).rejects.toMatchObject({ statusCode: 422, code: "STOCK_OPNAME_ITEM_UNKNOWN" });
    await expect(countService.saveCounts(slug, { items: [{ item_id: f1, entity_type: "RM", counted_qty: 1 }] }, pj(), all)).rejects.toMatchObject({ statusCode: 422, code: "STOCK_OPNAME_ITEM_UNKNOWN" });
    expect((await prisma.stockOpnameItem.findUniqueOrThrow({ where: { id: f1 } })).counted_qty).toBeNull();
  });

  test("answers 403 for another Account with the write key (AC10) and 409 outside COUNTING", async () => {
    const slug = await started();
    const f1 = await itemId(slug, "SOCN-F1");
    const body = { items: [{ item_id: f1, entity_type: "FG" as const, counted_qty: 1 }] };

    await expect(countService.saveCounts(slug, body, actorOf(people.other), all)).rejects.toMatchObject({ statusCode: 403 });
    await prisma.stockOpname.update({ where: { slug }, data: { status: "COUNTED" } });
    await expect(countService.saveCounts(slug, body, pj(), all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
    await expect(countService.saveCounts(slug, body, pj(), { all: false, slugs: [`${WH}rm`] })).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("count template (BR10, AB8)", () => {
  test("lists FG SKUs with an empty count column and no system quantity (AC1)", async () => {
    await fgBalance(ids.f1, "2026-11", 123);
    const slug = await started();

    const { csv: buffer, filename } = await countService.countTemplate(slug, all);
    const text = buffer.toString("utf8");

    expect(filename).toEndWith("-template-hitungan.csv");
    expect(text).toContain("sku,counted_qty");
    expect(text).toContain("SOCN-F1,");
    // A random item_id UUID can contain "123", so compare whole fields, not the raw text.
    const fields = text.split("\r\n").flatMap((line) => line.split(","));
    expect(fields).not.toContain("123");
    expect(text.split("\r\n").filter((line) => line.startsWith("SOCN-")).every((line) => /^SOCN-[^,]*,$/.test(line))).toBe(true);
  });

  test("escapes formula and comma SKUs in the template and round-trips them in preview", async () => {
    await prisma.finishGood.update({ where: { id: ids.f2 }, data: { code: '=HYPERLINK("x")' } });
    await prisma.finishGood.update({ where: { id: ids.f3 }, data: { code: "A,B" } });
    try {
      const slug = await started();
      const template = (await countService.countTemplate(slug, all)).csv.toString("utf8");
      const lines = template.split("\r\n");
      const opname = await prisma.stockOpname.findUniqueOrThrow({ where: { slug }, select: { id: true } });
      const snapshotItems = await prisma.stockOpnameItem.findMany({
        where: { stock_opname_id: opname.id, entity_id: { in: [ids.f2, ids.f3] } },
        select: { id: true, entity_id: true },
      });
      const snapshotId = (entityId: string) => snapshotItems.find((item) => item.entity_id === entityId)!.id;
      const preview = await countService.previewCounts(slug, csv(
        "sku,counted_qty",
        `"'=HYPERLINK(""x"")",4`,
        `"A,B",5`,
      ), pj(), all);

      expect(lines).toContain(`"'=HYPERLINK(""x"")",`);
      expect(lines).toContain(`"A,B",`);
      expect(legacyValid(preview).map(({ item_id, code, counted_qty }) => [item_id, code, counted_qty])).toEqual([
        [snapshotId(ids.f2), '=HYPERLINK("x")', 4],
        [snapshotId(ids.f3), "A,B", 5],
      ]);
      expect(preview.rejected).toEqual([]);
    } finally {
      await prisma.finishGood.update({ where: { id: ids.f2 }, data: { code: "SOCN-F2" } });
      await prisma.finishGood.update({ where: { id: ids.f3 }, data: { code: "SOCN-F3" } });
    }
  });

  test("answers 409 outside COUNTING and 404 outside the scope", async () => {
    const row = await plan();

    await expect(countService.countTemplate(row.slug, all)).rejects.toMatchObject({ statusCode: 409 });
    await expect(countService.countTemplate(row.slug, { all: false, slugs: [`${WH}rm`] })).rejects.toMatchObject({ statusCode: 404 });
  });

  test("lists only barcoded RM SKUs and leaves RM without barcode for manual counting (AC2, AC3)", async () => {
    const noBarcode = await prisma.rawMaterial.create({ data: { slug: "socn-nobarcode-template", name: "SOCN Tanpa Barcode" } });
    try {
      const row = await plan({ warehouseId: ids.rmWh });
      await countService.start(row.slug, pj(), all, NOV20);
      const text = (await countService.countTemplate(row.slug, all)).csv.toString("utf8");

      expect(text).toContain("sku,counted_qty");
      expect(text).toContain("SOCN-R1,");
      expect(text).not.toContain("SOCN Tanpa Barcode");
    } finally {
      await prisma.rawMaterial.delete({ where: { id: noBarcode.id } });
    }
  });
});

describe("count preview (AC15, AC16, AB8)", () => {
  test("imports new SKU rows using the item type from the snapshot and leaves storage unchanged (AC1)", async () => {
    const slug = await started();
    const f1 = await itemId(slug, "SOCN-F1");
    const template = (await countService.countTemplate(slug, all)).csv.toString("utf8");
    const preview = await countService.previewCounts(slug, csv("sku,counted_qty", "SOCN-F1,12", "SOCN-F9,3", "SOCN-F2,-1"), pj(), all);

    expect(template).toContain("SOCN-F1,");
    expect(preview.valid).toEqual([{ item_id: f1, entity_type: "FG", code: "SOCN-F1", counted_qty: 12 }]);
    expect(preview.rejected).toEqual([
      { line: 3, code: "SOCN-F9", reason: "SKU tidak ditemukan di Stock Opname ini. Cocokkan dengan template dan simpan sebagai teks di Excel." },
      { line: 4, code: "SOCN-F2", reason: "Too small: expected number to be >=0" },
    ]);
    expect(await prisma.stockOpnameItem.findUniqueOrThrow({ where: { id: f1 } })).toMatchObject({ counted_qty: null });
  });

  test("round-trips a barcoded RM SKU with comma decimal and skips empty counts (AC2)", async () => {
    const row = await plan({ warehouseId: ids.rmWh });
    await countService.start(row.slug, pj(), all, NOV20);
    const rmItem = await itemId(row.slug, "SOCN-R1");
    const template = (await countService.countTemplate(row.slug, all)).csv.toString("utf8");
    const preview = await countService.previewCounts(row.slug, csv("sku;counted_qty", "SOCN-R1;2,5", ";"), pj(), all);

    expect(template).toContain("SOCN-R1,");
    expect(preview.valid).toEqual([{ item_id: rmItem, entity_type: "RM", code: "SOCN-R1", counted_qty: 2.5 }]);
    expect(preview.rejected).toEqual([]);
  });

  test("trims SKU on lookup and rejects identities that collide after trimming", async () => {
    await prisma.finishGood.update({ where: { id: ids.f2 }, data: { code: " SOCN-F1 " } });
    try {
      const slug = await started();
      const template = (await countService.countTemplate(slug, all)).csv.toString("utf8");
      const preview = await countService.previewCounts(slug, csv("sku,counted_qty", "SOCN-F1,7"), pj(), all);

      expect(template.split("\r\n").filter((line) => line === "SOCN-F1,")).toHaveLength(2);
      expect(preview.valid).toEqual([]);
      expect(preview.rejected).toEqual([{ line: 2, code: "SOCN-F1", reason: "SKU tidak unik setelah spasi dihapus. Periksa SKU pada template." }]);
    } finally {
      await prisma.finishGood.update({ where: { id: ids.f2 }, data: { code: "SOCN-F2" } });
    }
  });

  test("keeps the last valid duplicate and rejects an invalid later count without replacing it", async () => {
    const slug = await started();
    const earlierValid = await countService.previewCounts(slug, csv("sku,counted_qty", "SOCN-F1,5", "SOCN-F1,-1"), pj(), all);
    const preview = await countService.previewCounts(slug, csv("sku,counted_qty", "SOCN-F1,5", "SOCN-F1,-1", "SOCN-F1,9"), pj(), all);

    expect(earlierValid.valid.map((row) => row.counted_qty)).toEqual([5]);
    expect(earlierValid.rejected).toEqual([{ line: 3, code: "SOCN-F1", reason: "Too small: expected number to be >=0" }]);
    expect(preview.valid.map((row) => row.counted_qty)).toEqual([9]);
    expect(preview.rejected).toEqual([
      { line: 2, code: "SOCN-F1", reason: "duplikat" },
      { line: 3, code: "SOCN-F1", reason: "Too small: expected number to be >=0" },
    ]);
  });
  test("applies valid rows, rejects an unknown code and a bad quantity, and writes nothing (AC16)", async () => {
    const slug = await started();
    const f1 = await itemId(slug, "SOCN-F1");

    const preview = await countService.previewCounts(slug, csv(HEADER, "SOCN-F1,x,FG,12", "SOCN-F9,x,FG,3", "SOCN-F2,x,FG,12.5", "SOCN-F3,x,FG,", "SOCN-F3,x,FG,-1"), pj(), all);

    expect(preview.valid).toEqual([{ item_id: f1, entity_type: "FG", code: "SOCN-F1", counted_qty: 12 }]);
    expect(preview.valid_count).toBe(1);
    expect(legacyRejected(preview).map((row) => [row.line, row.code])).toEqual([[3, "SOCN-F9"], [4, "SOCN-F2"], [6, "SOCN-F3"]]);
    expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: (await prisma.stockOpname.findUniqueOrThrow({ where: { slug } })).id, counted_qty: { not: null } } })).toBe(0);
  });

  test("the last row of a repeated code wins and the earlier line is rejected as duplikat", async () => {
    const slug = await started();

    const preview = await countService.previewCounts(slug, csv(HEADER, "SOCN-F1,x,FG,5", "SOCN-F1,x,FG,9"), pj(), all);

    expect(preview.valid.map((row) => row.counted_qty)).toEqual([9]);
    expect(preview.rejected).toEqual([{ line: 2, code: "SOCN-F1", reason: "duplikat" }]);
  });

  test("a later invalid legacy count does not replace an earlier valid count", async () => {
    const slug = await started();
    const preview = await countService.previewCounts(slug, csv(HEADER, "SOCN-F1,x,FG,5", "SOCN-F1,x,FG,-1"), pj(), all);

    expect(preview.valid.map((row) => row.counted_qty)).toEqual([5]);
    expect(preview.rejected).toEqual([{ line: 3, code: "SOCN-F1", reason: "Too small: expected number to be >=0" }]);
  });

  test("checks the RM scale: 12.55 passes and 12.555 is rejected", async () => {
    const row = await plan({ warehouseId: ids.rmWh });
    await countService.start(row.slug, pj(), all, NOV20);

    const ok = await countService.previewCounts(row.slug, csv(HEADER, "SOCN-R1,x,RM,12.55"), pj(), all);
    const bad = await countService.previewCounts(row.slug, csv(HEADER, "SOCN-R1,x,RM,12.555"), pj(), all);

    expect(ok.valid.map((r) => r.counted_qty)).toEqual([12.55]);
    expect(bad.valid).toEqual([]);
    expect(bad.rejected).toHaveLength(1);
  });

  test("reads a comma decimal in an RM count: 2,5 in a semicolon file is 2.5 (AC13)", async () => {
    const row = await plan({ warehouseId: ids.rmWh });
    await countService.start(row.slug, pj(), all, NOV20);
    const r1 = await itemId(row.slug, "SOCN-R1");

    const preview = await countService.previewCounts(row.slug, csv("code;name;entity_type;counted_qty", "SOCN-R1;x;RM;2,5"), pj(), all);

    expect(preview.valid).toEqual([{ item_id: r1, entity_type: "RM", code: "SOCN-R1", counted_qty: 2.5 }]);
    expect(preview.rejected).toEqual([]);
  });

  test("refuses an ambiguous RM count 1,500 with the row message that names both readings", async () => {
    const row = await plan({ warehouseId: ids.rmWh });
    await countService.start(row.slug, pj(), all, NOV20);

    const preview = await countService.previewCounts(row.slug, csv("code;name;entity_type;counted_qty", "SOCN-R1;x;RM;1,500"), pj(), all);

    expect(preview.valid).toEqual([]);
    expect(preview.rejected).toEqual([{ line: 2, code: "SOCN-R1", reason: "Angka '1,500' ambigu. Tulis 1500 atau 1,5." }]);
  });

  test("keeps the count message for an empty counted cell in parseCountedQty", () => {
    // The preview skips an empty counted cell before parseCountedQty, so the message is checked on the function.
    expect(parseCountedQty("RM", "")).toEqual({ reason: "Jumlah hitung harus angka 0 atau lebih" });
    expect(parseCountedQty("FG", "")).toEqual({ reason: "Jumlah hitung harus angka 0 atau lebih" });
  });

  test("refuses a row with the wrong entity type (AB8)", async () => {
    const slug = await started();

    const preview = await countService.previewCounts(slug, csv(HEADER, "SOCN-F1,x,FG,4", "SOCN-F2,x,RM,1"), pj(), all);

    expect(legacyValid(preview).map((row) => row.code)).toEqual(["SOCN-F1"]);
    expect(preview.rejected).toMatchObject([{ line: 3, code: "SOCN-F2" }]);
  });

  test("a template cell with a leading apostrophe matches the item whose code starts with a formula prefix", async () => {
    await prisma.finishGood.update({ where: { id: ids.f1 }, data: { code: "=SOCN-F1" } });
    try {
      const slug = await started();
      const template = (await countService.countTemplate(slug, all)).csv.toString("utf8");
      expect(template).toContain("'=SOCN-F1,");

      const preview = await countService.previewCounts(slug, csv(HEADER, "'=SOCN-F1,x,FG,4"), pj(), all);

      expect(legacyValid(preview).map((row) => [row.code, row.counted_qty])).toEqual([["=SOCN-F1", 4]]);
    } finally {
      await prisma.finishGood.update({ where: { id: ids.f1 }, data: { code: "SOCN-F1" } });
    }
  });

  test("the template adds the item_id column and the preview matches a row by it (S2 F3)", async () => {
    const slug = await started();
    const f1 = await itemId(slug, "SOCN-F1");

    const template = (await countService.countTemplate(slug, all)).csv.toString("utf8");
    const preview = await countService.previewCounts(slug, csv(HEADER_ID, `SOCN-F1,x,FG,6,${f1}`), pj(), all);

    expect(template).toContain("sku,counted_qty");
    expect(template).not.toContain(f1);
    expect(preview.valid).toEqual([{ item_id: f1, entity_type: "FG", code: "SOCN-F1", counted_qty: 6 }]);
  });

  test("counts two RM without a barcode separately through item_id, and rejects a row with an empty code and no item_id (S2 F3)", async () => {
    const [first, second] = await Promise.all([
      prisma.rawMaterial.create({ data: { slug: "socn-nobarcode-a", name: "SOCN Tanpa Barcode A" } }),
      prisma.rawMaterial.create({ data: { slug: "socn-nobarcode-b", name: "SOCN Tanpa Barcode B" } }),
    ]);
    try {
      const row = await plan({ warehouseId: ids.rmWh });
      await countService.start(row.slug, pj(), all, NOV20);
      const items = await prisma.stockOpnameItem.findMany({ where: { stock_opname_id: row.id, entity_id: { in: [first.id, second.id] } }, select: { id: true, entity_id: true } });
      const idOf = (rmId: string) => items.find((item) => item.entity_id === rmId)!.id;

      const template = (await countService.countTemplate(row.slug, all)).csv.toString("utf8");
      const preview = await countService.previewCounts(row.slug, csv(
        HEADER_ID,
        `,SOCN Tanpa Barcode A,RM,3,${idOf(first.id)}`,
        `,SOCN Tanpa Barcode B,RM,4,${idOf(second.id)}`,
        ",SOCN Tanpa Barcode A,RM,5,",
      ), pj(), all);

      expect(template).not.toContain("SOCN Tanpa Barcode A");
      expect(template).not.toContain("SOCN Tanpa Barcode B");
      expect(legacyValid(preview).map((valid) => [valid.item_id, valid.counted_qty])).toEqual([[idOf(first.id), 3], [idOf(second.id), 4]]);
      expect(preview.rejected).toMatchObject([{ line: 4, code: "" }]);
    } finally {
      await clean();
      await prisma.rawMaterial.deleteMany({ where: { id: { in: [first.id, second.id] } } });
    }
  });

  test("rejects an item_id of another opname and a type that differs from the item (S2 F3)", async () => {
    const slug = await started();
    const f1 = await itemId(slug, "SOCN-F1");

    const preview = await countService.previewCounts(slug, csv(HEADER_ID, `SOCN-F1,x,FG,4,${crypto.randomUUID()}`, `SOCN-F1,x,RM,4,${f1}`, "SOCN-F1,x,FG,4,not-a-uuid"), pj(), all);

    expect(preview.valid).toEqual([]);
    expect(preview.rejected.map((row) => row.line)).toEqual([2, 3, 4]);
  });

  test("a row of the old template without item_id still matches by code", async () => {
    const slug = await started();

    const preview = await countService.previewCounts(slug, csv(HEADER, "SOCN-F2,x,FG,8"), pj(), all);

    expect(legacyValid(preview).map((row) => [row.code, row.counted_qty])).toEqual([["SOCN-F2", 8]]);
  });

  test("refuses a wrong header, an empty file, and more than 2,000 lines with 422", async () => {
    const slug = await started();

    await expect(countService.previewCounts(slug, csv("code,qty"), pj(), all)).rejects.toMatchObject({ statusCode: 422 });
    await expect(countService.previewCounts(slug, csv(""), pj(), all)).rejects.toMatchObject({ statusCode: 422 });
    const rows = Array.from({ length: 2001 }, (_, index) => `SOCN-F1,x,FG,${index}`);
    await expect(countService.previewCounts(slug, csv(HEADER, ...rows), pj(), all)).rejects.toMatchObject({ statusCode: 422 });
    await expect(countService.previewCounts(slug, csv(HEADER, ...rows.slice(0, 2000)), pj(), all)).resolves.toBeDefined();
  });

  test("refuses a file over 1 MB with 413, another Account with 403, and a status outside COUNTING with 409", async () => {
    const slug = await started();

    await expect(countService.previewCounts(slug, Buffer.alloc(COUNT_CSV_MAX_BYTES + 1, 97), pj(), all)).rejects.toMatchObject({ statusCode: 413 });
    await expect(countService.previewCounts(slug, csv(HEADER), actorOf(people.other), all)).rejects.toMatchObject({ statusCode: 403 });
    await prisma.stockOpname.update({ where: { slug }, data: { status: "COUNTED" } });
    await expect(countService.previewCounts(slug, csv(HEADER), pj(), all)).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("finish (BR13-BR17)", () => {
  async function counting(tolerance: number, rows: Array<[number, number | null]>) {
    const row = await plan({ status: "COUNTING", tolerance });
    const codes = [ids.f1, ids.f2, ids.f3];
    await prisma.stockOpnameItem.createMany({
      data: rows.map(([system, counted], index) => ({ stock_opname_id: row.id, entity_type: "FG" as const, entity_id: codes[index]!, system_qty: system, counted_qty: counted })),
    });
    return row.slug;
  }
  const resultOf = async (slug: string) => Object.fromEntries((await socnItems(slug)).map((item) => [item.code, item]));

  test("names the uncounted item with 422 and keeps COUNTING (AC18)", async () => {
    const slug = await counting(2, [[200, 196], [50, 50], [0, null]]);

    await expect(countService.finish(slug, pj(), all)).rejects.toMatchObject({
      statusCode: 422, code: "STOCK_OPNAME_UNCOUNTED", details: [{ message: expect.stringContaining("SOCN-F3") }],
    });
    expect((await prisma.stockOpname.findUniqueOrThrow({ where: { slug } })).status).toBe("COUNTING");
  });

  test("computes the difference and percent, and the accuracy (AC19, AC23)", async () => {
    const slug = await counting(2, [[200, 196], [50, 50], [10, 10]]);

    const detail = await countService.finish(slug, pj(), all, NOV20);
    const items = await resultOf(slug);

    expect(items["SOCN-F1"]).toMatchObject({ system_qty: 200, counted_qty: 196, difference: -4, difference_pct: -2 });
    expect(detail.summary.accuracy_pct).toBe(66.67);
    expect(detail.finished_at).toEqual(NOV20);
  });

  test("moves to COUNTED when every item is within the tolerance (AC21, AC24)", async () => {
    const slug = await counting(2, [[200, 196], [50, 50], [10, 10]]);

    const detail = await countService.finish(slug, pj(), all);

    expect(detail).toMatchObject({ status: "COUNTED", summary: { outside_count: 0 } });
  });

  test("moves to WAITING_APPROVAL when one item is outside the tolerance (AC21, AC25)", async () => {
    const slug = await counting(2, [[200, 195], [50, 50], [10, 10]]);

    const detail = await countService.finish(slug, pj(), all);

    expect(detail).toMatchObject({ status: "WAITING_APPROVAL", summary: { outside_count: 1 } });
    expect((await resultOf(slug))["SOCN-F1"]).toMatchObject({ difference_pct: -2.5, within_tolerance: false });
  });

  test("treats system 0 with a count above 0 as outside every tolerance (AC20)", async () => {
    const slug = await counting(100, [[0, 5], [50, 50], [10, 10]]);

    const detail = await countService.finish(slug, pj(), all);

    expect(detail.status).toBe("WAITING_APPROVAL");
    expect((await resultOf(slug))["SOCN-F1"]).toMatchObject({ difference: 5, difference_pct: null, within_tolerance: false });
  });

  test("with tolerance 0 only an item without a difference is within (AC22)", async () => {
    const slug = await counting(0, [[200, 199], [50, 50], [10, 10]]);

    const detail = await countService.finish(slug, pj(), all);

    expect(detail.status).toBe("WAITING_APPROVAL");
    expect((await resultOf(slug))["SOCN-F1"]).toMatchObject({ difference_pct: -0.5, within_tolerance: false });
  });

  test("with tolerance 0 a tiny difference that rounds to 0.00 percent is still outside", async () => {
    const slug = await counting(0, [[100000, 99999], [50, 50], [10, 10]]);

    expect((await countService.finish(slug, pj(), all)).status).toBe("WAITING_APPROVAL");
  });

  test("system 0 and counted 0 is 0 percent and within", async () => {
    const slug = await counting(0, [[0, 0], [50, 50], [10, 10]]);

    expect((await countService.finish(slug, pj(), all)).status).toBe("COUNTED");
  });

  test("answers 403 for another Account, 409 outside COUNTING, and 404 outside the scope", async () => {
    const slug = await counting(2, [[1, 1], [1, 1], [1, 1]]);

    await expect(countService.finish(slug, actorOf(people.other), all)).rejects.toMatchObject({ statusCode: 403 });
    await expect(countService.finish(slug, pj(), { all: false, slugs: [`${WH}rm`] })).rejects.toMatchObject({ statusCode: 404 });
    await countService.finish(slug, pj(), all);
    await expect(countService.finish(slug, pj(), all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
  });
});
