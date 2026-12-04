import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { buildCountTemplate, parseCountCsv } from "../../../modules/application/warehouse/stock-opname/count/count-csv.utils.js";
import * as countService from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { ResponseStockOpnameCountsPreviewSchema, type ResponseStockOpnameCountsPreviewDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { cleanupItemStock, newItem, newWarehouse, postStock } from "../item-stock/stock.fixture.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, createPerson, type Person } from "./fixtures.js";

const csv = (text: string) => Buffer.from(text, "utf8");
const utf16leCsv = (text: string) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
const legacyHeader = "code,name,entity_type,counted_qty";
const legacyHeaderWithId = `${legacyHeader},item_id`;

describe("Stock Opname count CSV parser", () => {
    test("parses the SKU header and preserves leading zeroes", () => {
        expect(parseCountCsv(csv("sku,counted_qty\r\n000042,5\r\n"))).toEqual([
            { line: 2, format: "sku", sku: "000042", code: "000042", entity_type: "", counted_qty: "5", item_id: "" },
        ]);
    });

    test("accepts a genuine UTF-8 BOM before the SKU header", () => {
        expect(parseCountCsv(csv(`\uFEFFsku,counted_qty\r\nFG-001,3\r\n`))).toMatchObject([
            { format: "sku", sku: "FG-001", counted_qty: "3" },
        ]);
    });

    test("accepts one literal UTF-8 BOM prefix before the first SKU header", () => {
        expect(parseCountCsv(csv(`\u00ef\u00bb\u00bfsku,counted_qty\r\nFG-001,3\r\n`))).toMatchObject([
            { format: "sku", sku: "FG-001", counted_qty: "3" },
        ]);
    });

    test("accepts a UTF-16LE BOM before the SKU header", () => {
        expect(parseCountCsv(utf16leCsv("sku,counted_qty\r\nFG-001,3\r\n"))).toMatchObject([
            { format: "sku", sku: "FG-001", counted_qty: "3" },
        ]);
    });

    test("parses semicolon records and preserves a SKU with leading zeroes", () => {
        expect(parseCountCsv(csv("sku;counted_qty\r\n000123;2,5\r\n"))).toEqual([
            { line: 2, format: "sku", sku: "000123", code: "000123", entity_type: "", counted_qty: "2,5", item_id: "" },
        ]);
    });

    test("continues to parse the four-column legacy format", () => {
        expect(parseCountCsv(csv(`${legacyHeader}\r\nFG-001,Barang,FG,3\r\n`))).toEqual([
            { line: 2, format: "legacy", sku: "FG-001", code: "FG-001", entity_type: "FG", counted_qty: "3", item_id: "" },
        ]);
    });

    test("continues to parse the five-column legacy format", () => {
        expect(parseCountCsv(csv(`${legacyHeaderWithId}\r\nFG-001,Barang,FG,3,00000000-0000-4000-8000-000000000001\r\n`))).toEqual([
            { line: 2, format: "legacy", sku: "FG-001", code: "FG-001", entity_type: "FG", counted_qty: "3", item_id: "00000000-0000-4000-8000-000000000001" },
        ]);
    });

    test("preserves the literal BOM fix for a legacy header", () => {
        expect(parseCountCsv(csv(`\u00ef\u00bb\u00bf${legacyHeader}\r\nFG-001,Barang,FG,3\r\n`))).toMatchObject([
            { format: "legacy", code: "FG-001" },
        ]);
    });

    test("rejects a literal BOM prefix in a later header cell and malformed headers", () => {
        expect(() => parseCountCsv(csv("sku,\u00ef\u00bb\u00bfcounted_qty\r\nFG-001,3"))).toThrow();
        expect(() => parseCountCsv(csv("sku,qty\r\nFG-001,3"))).toThrow();
    });

    test("round-trips formula-leading and apostrophe-leading SKUs safely", () => {
        const template = buildCountTemplate([{ sku: "=SUM(1,2)" }, { sku: "'000042" }]);

        expect(template.toString("utf8")).toStartWith("\uFEFFsku,counted_qty\r\n");
        expect(parseCountCsv(template)).toEqual([
            { line: 2, format: "sku", sku: "=SUM(1,2)", code: "=SUM(1,2)", entity_type: "", counted_qty: "", item_id: "" },
            { line: 3, format: "sku", sku: "'000042", code: "'000042", entity_type: "", counted_qty: "", item_id: "" },
        ]);
    });
});

// Count CSV of an ITEM opname (BR62, BR64; AC119, AC123). Real Postgres; stock enters through the ledger and the opname runs
// through the services. `icsv-gfg-sby` plays FG-type gfg-sby. The template, the preview, and the apply (T9 count save) are covered.
const P = "icsv-";
const SBY = `${P}gfg-sby`;
const all: WarehouseScope = { all: true };
const ids = { sby: "" };
let pj: Person;
let outsider: Person;

async function cleanup() {
    await cleanupOpnames(P);
    await cleanupItemStock(P);
}

type Stock = { sku: string; type: "FG" | "RM"; qty: number; name?: string; category?: string; size?: number };

/** Items with GOOD stock at SBY, a PLANNED ITEM opname owned by `pj`, then the real start. */
async function started(stocks: Stock[]) {
    ids.sby = await newWarehouse({ slug: SBY, name: "ICSV Gudang SBY", types: ["FINISH_GOODS"] });
    const lines = [];
    for (const stock of stocks) {
        const itemId = await newItem(stock.type, `${P}${stock.sku}`, stock.name ?? `ICSV ${stock.sku}`, { category: stock.category, size: stock.size });
        lines.push({ itemId, itemType: stock.type, delta: stock.qty });
    }
    await postStock(ids.sby, lines);
    const opname = await createItemOpnameRow({ warehouseId: ids.sby, pjId: pj.id, status: "PLANNED" });
    await countService.start(opname.slug, actorOf(pj), all);
    return opname;
}

const template = async (slug: string) => (await countService.countTemplate(slug, all)).csv.toString("utf8");
const csvText = (...lines: string[]) => Buffer.from(`${lines.join("\r\n")}\r\n`, "utf8");
type ItemValid = { line_id: string; sku: string; counted_qty: number };
type ItemRejected = { line: number; sku: string; reason: string };
// An ITEM preview answers the ITEM row shapes only; the contract union holds both.
const itemValid = (preview: ResponseStockOpnameCountsPreviewDTO) => preview.valid.filter((row): row is ItemValid => "line_id" in row);
const itemRejected = (preview: ResponseStockOpnameCountsPreviewDTO) => preview.rejected.filter((row): row is ItemRejected => "sku" in row);
const countedOf = async (opnameId: string) => {
    const rows = await prisma.stockOpnameItem.findMany({ where: { stock_opname_id: opnameId }, include: { item: { select: { sku: true } } } });
    return Object.fromEntries(rows.map((row) => [(row.item?.sku ?? "?").slice(P.length), row.counted_qty === null ? null : Number(row.counted_qty)]));
};

describe("ITEM count CSV (BR62, BR64)", () => {
    beforeAll(async () => {
        await cleanupRbacFixtures("icsv");
        await cleanup();
        pj = await createPerson("icsv", "pj", ["warehouse:read", PERM.read, PERM.write]);
        outsider = await createPerson("icsv", "out", ["warehouse:read", PERM.read, PERM.write]);
    });
    afterEach(cleanup);
    afterAll(async () => {
        await cleanup();
        await cleanupRbacFixtures("icsv");
    });

    test("the template lists the SKUs in the group order of the item table (AC123)", async () => {
        const opname = await started([
            { sku: "sak-50", type: "FG", qty: 4, name: "Sakura", category: "Parfum", size: 50 },
            { sku: "sak-2", type: "FG", qty: 9, name: "Sakura", category: "Parfum", size: 2 },
            { sku: "alp-30", type: "FG", qty: 3, name: "Alpha", category: "Parfum", size: 30 },
            { sku: "botol-30", type: "RM", qty: 7, name: "Botol 30", category: "Botol" },
        ]);

        const text = await template(opname.slug);

        expect(text).toBe(`﻿sku,counted_qty\r\n${["alp-30", "sak-50", "sak-2", "botol-30"].map((sku) => `${P}${sku},`).join("\r\n")}\r\n`);
    });

    test("an import of three valid rows and one unknown SKU rejects one row and saves three counts (AC119)", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 5 }, { sku: "b", type: "FG", qty: 6 }, { sku: "c", type: "RM", qty: 7 }]);
        expect(await template(opname.slug)).toContain(`${P}a,`);

        const preview = await countService.previewCounts(
            opname.slug,
            csvText("sku,counted_qty", `${P}a,4`, `${P}zzz,9`, `${P}b,6`, `${P}c,7.5`),
            actorOf(pj),
            all,
        );

        expect(ResponseStockOpnameCountsPreviewSchema.safeParse(preview).success).toBe(true);
        expect(preview.valid_count).toBe(3);
        expect(itemValid(preview).map(({ sku, counted_qty }) => [sku, counted_qty])).toEqual([[`${P}a`, 4], [`${P}b`, 6], [`${P}c`, 7.5]]);
        expect(itemRejected(preview)).toEqual([{ line: 3, sku: `${P}zzz`, reason: expect.stringContaining("tidak ditemukan") }]);
        expect(preview.valid[0]).not.toHaveProperty("item_id");
        expect(await countedOf(opname.id)).toEqual({ a: null, b: null, c: null });

        await countService.saveCounts(opname.slug, { items: itemValid(preview).map(({ line_id, counted_qty }) => ({ line_id, counted_qty })) }, actorOf(pj), all);
        expect(await countedOf(opname.id)).toEqual({ a: 4, b: 6, c: 7.5 });
    });

    test("reads the semicolon delimiter and the decimal comma of ADR 0024", async () => {
        const opname = await started([{ sku: "rm", type: "RM", qty: 5 }]);

        const preview = await countService.previewCounts(opname.slug, csvText("sku;counted_qty", `${P}rm;2,5`), actorOf(pj), all);

        expect(itemValid(preview).map(({ sku, counted_qty }) => [sku, counted_qty])).toEqual([[`${P}rm`, 2.5]]);
        expect(preview.rejected).toEqual([]);
    });

    test("skips an empty count cell, keeps the last valid row of a SKU, and refuses a fractional FG count", async () => {
        const opname = await started([{ sku: "f1", type: "FG", qty: 5 }, { sku: "f2", type: "FG", qty: 6 }, { sku: "f3", type: "FG", qty: 7 }]);

        const preview = await countService.previewCounts(
            opname.slug,
            csvText("sku,counted_qty", `${P}f1,`, `${P}f2,3`, `${P}f2,4`, `${P}f3,2.5`),
            actorOf(pj),
            all,
        );

        expect(itemValid(preview).map(({ sku, counted_qty }) => [sku, counted_qty])).toEqual([[`${P}f2`, 4]]);
        expect(itemRejected(preview)).toEqual([
            { line: 3, sku: `${P}f2`, reason: "duplikat" },
            { line: 5, sku: `${P}f3`, reason: expect.any(String) },
        ]);
    });

    test("an item that exists but is not a line of this opname is a row error with its line number", async () => {
        const opname = await started([{ sku: "in", type: "FG", qty: 5 }]);
        await newItem("FG", `${P}out`, "ICSV out");

        const preview = await countService.previewCounts(opname.slug, csvText("sku,counted_qty", `${P}in,1`, `${P}out,2`), actorOf(pj), all);

        expect(preview.valid_count).toBe(1);
        expect(itemRejected(preview)).toEqual([{ line: 3, sku: `${P}out`, reason: expect.any(String) }]);
    });

    test("refuses the old five-column header on an ITEM opname with 422", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 5 }]);

        await expect(countService.previewCounts(opname.slug, csvText("code,name,entity_type,counted_qty", `${P}a,x,FG,3`), actorOf(pj), all))
            .rejects.toMatchObject({ statusCode: 422 });
    });

    test("keeps the status, PJ, and scope rules of the LEGACY preview", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 5 }]);
        const file = csvText("sku,counted_qty", `${P}a,1`);

        await expect(countService.previewCounts(opname.slug, file, actorOf(outsider), all)).rejects.toMatchObject({ statusCode: 403 });
        await expect(countService.previewCounts(opname.slug, file, actorOf(pj), { all: false, slugs: ["other"] })).rejects.toMatchObject({ statusCode: 404 });
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "COUNTED" } });
        await expect(countService.previewCounts(opname.slug, file, actorOf(pj), all)).rejects.toMatchObject({ statusCode: 409 });
        await expect(countService.countTemplate(opname.slug, all)).rejects.toMatchObject({ statusCode: 409 });
    });

    test("a returned round applies through the count save: the reason and the key write a correction row", async () => {
        ids.sby = await newWarehouse({ slug: SBY, name: "ICSV Gudang SBY", types: ["FINISH_GOODS"] });
        const itemId = await newItem("FG", `${P}ret`, "ICSV ret");
        const opname = await createItemOpnameRow({
            warehouseId: ids.sby, pjId: pj.id, status: "COUNTING", countRound: 2, finishedAt: new Date(),
            lines: [{ itemId, itemType: "FG", systemQty: 5, countedQty: 4, initialCountedQty: 4 }],
        });

        const preview = await countService.previewCounts(opname.slug, csvText("sku,counted_qty", `${P}ret,5`), actorOf(pj), all);
        const items = itemValid(preview).map(({ line_id, counted_qty }) => ({ line_id, counted_qty }));
        await expect(countService.saveCounts(opname.slug, { items }, actorOf(pj), all)).rejects.toMatchObject({ statusCode: 422 });
        await countService.saveCounts(opname.slug, { items, reason: "Hitung ulang", idempotency_key: crypto.randomUUID() }, actorOf(pj), all);

        expect(await countedOf(opname.id)).toEqual({ ret: 5 });
        expect(await prisma.stockOpnameCountCorrection.count({ where: { stock_opname_id: opname.id } })).toBe(1);
    });
});
