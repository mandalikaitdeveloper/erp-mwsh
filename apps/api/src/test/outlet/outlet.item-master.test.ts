import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import prisma from "../../config/prisma.js";
import { QueryOutletSafetyStockSchema } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { QueryOutletStockDetailSchema, QueryOutletStockSchema } from "@erp/shared/outlet/stock/stock.schema";
import { QueryOutletViewSchema } from "@erp/shared/outlet/view/view.schema";
import * as stockService from "../../modules/application/outlet/stock/stock.service.js";
import { detail as safetyDetail, summary as safetySummary } from "../../modules/application/outlet/safety-stock/safety-stock.service.js";
import { grid } from "../../modules/application/outlet/view/view.service.js";
import { prepareUpload } from "../../modules/application/outlet/upload/upload.service.js";
import { createFgItem, deleteItemsBySkuPrefix } from "./outlet.fixture.js";

// Item master T18 (IM3, IM8): outlet stock reads item_stocks, the product master is `items` with an
// active FG role, and the safety-stock status rank follows ItemStatus.
const P = "OIM-";
const OUTLET_A = `${P}A`;
const OUTLET_B = `${P}B`;
const month = new Date("2026-10-01T00:00:00.000Z");
const previousRoot = process.env.OUTLET_JSON_STORAGE_DIR;
let root = "";
const ids = { a: "", b: "", fgActive: "", fgNew: "", fgDisc: "", rmOnly: "", removed: "", trashed: "" };

const sales = (product: string, date: string, quantity: number) => ({ outlet_code: OUTLET_A, product_code: product, date, quantity });
const novRows = [
    sales(`${P}FG-DISC`, "2026-11-03", 5),
    sales(`${P}FG-NEW`, "2026-11-03", 5),
    sales(`${P}FG-ACTIVE`, "2026-11-03", 5),
    sales(`${P}RM-ONLY`, "2026-11-03", 5),
    sales(`${P}FG-REMOVED`, "2026-11-03", 5),
    sales(`${P}FG-TRASHED`, "2026-11-03", 5),
];

async function cleanup() {
    const outlets = await prisma.outlet.findMany({ where: { code: { startsWith: P } }, select: { id: true } });
    await prisma.itemStock.deleteMany({ where: { location_id: { in: outlets.map((row) => row.id) } } });
    await deleteItemsBySkuPrefix(P);
    await prisma.outlet.deleteMany({ where: { code: { startsWith: P } } });
}

beforeAll(async () => {
    await cleanup();
    root = await mkdtemp(join(tmpdir(), "outlet-im-"));
    process.env.OUTLET_JSON_STORAGE_DIR = root;
    await mkdir(join(root, "sales"));
    await writeFile(join(root, "sales/2026-11.json"), JSON.stringify(novRows));
    ids.a = (await prisma.outlet.create({ data: { code: OUTLET_A, slug: "oim-a", name: "OIM A" } })).id;
    ids.b = (await prisma.outlet.create({ data: { code: OUTLET_B, slug: "oim-b", name: "OIM B" } })).id;
    ids.fgActive = (await createFgItem({ sku: `${P}FG-ACTIVE`, slug: "oim-fg-active", name: "OIM Active", status: "ACTIVE" })).id;
    ids.fgNew = (await createFgItem({ sku: `${P}FG-NEW`, slug: "oim-fg-new", name: "OIM New", status: "NEW_LAUNCHING" })).id;
    ids.fgDisc = (await createFgItem({ sku: `${P}FG-DISC`, slug: "oim-fg-disc", name: "OIM Disc", status: "DISCONTINUE" })).id;
    ids.rmOnly = (await createFgItem({ sku: `${P}RM-ONLY`, slug: "oim-rm-only", name: "OIM RM Only", fg_role: "none" })).id;
    ids.removed = (await createFgItem({ sku: `${P}FG-REMOVED`, slug: "oim-fg-removed", name: "OIM Removed", fg_role: "removed" })).id;
    ids.trashed = (await createFgItem({ sku: `${P}FG-TRASHED`, slug: "oim-fg-trashed", name: "OIM Trashed", deleted_at: new Date() })).id;
    const row = (item_id: string, location_id: string, qty: number, stock_condition: "GOOD" | "REJECT" = "GOOD") =>
        ({ item_id, location_id, qty, stock_condition, period_month: month });
    await prisma.itemStock.createMany({
        data: [
            row(ids.fgActive, ids.a, 7),
            row(ids.fgActive, ids.a, 2, "REJECT"),
            row(ids.fgNew, ids.a, 3),
            row(ids.rmOnly, ids.a, 100),
            row(ids.removed, ids.a, 200),
            row(ids.trashed, ids.a, 400),
            row(ids.fgNew, ids.b, 4),
        ],
    });
});

afterAll(async () => {
    if (previousRoot === undefined) delete process.env.OUTLET_JSON_STORAGE_DIR;
    else process.env.OUTLET_JSON_STORAGE_DIR = previousRoot;
    await cleanup();
    await rm(root, { recursive: true, force: true });
});

describe("outlet stock reads item_stocks for items with an active FG role (IM8, api.md)", () => {
    test("the outlet list counts only active-FG-role, non-trashed items", async () => {
        const result = await stockService.list(QueryOutletStockSchema.parse({ search: P, period_month: "2026-10" }));
        const a = result.items.find((row) => row.code === OUTLET_A);
        expect(a).toMatchObject({ sku_count: 2, total_qty: 12, good_qty: 10, reject_qty: 2 });
        expect(result.items.find((row) => row.code === OUTLET_B)).toMatchObject({ sku_count: 1, total_qty: 4 });
    });

    test("the outlet detail lists the sku as fg_code and hides RM-only, role-removed, and trashed items", async () => {
        const result = await stockService.detail("oim-a", QueryOutletStockDetailSchema.parse({ period_month: "2026-10" }));
        expect(result.items.map((row) => row.fg_code).sort()).toEqual([`${P}FG-ACTIVE`, `${P}FG-NEW`]);
        expect(result.items.find((row) => row.fg_code === `${P}FG-ACTIVE`)).toMatchObject({ fg_slug: "oim-fg-active", qty: 9, good_qty: 7, reject_qty: 2 });
        expect(result.summary).toMatchObject({ sku_count: 2, total_qty: 12 });
        expect(result.total).toBe(2);
    });
});

describe("safety stock follows items.status and the FG role (IM3)", () => {
    const query = (overrides: Record<string, string> = {}) =>
        QueryOutletSafetyStockSchema.parse({ month: "11", year: "2026", status: "ACTIVE,NEW_LAUNCHING,DISCONTINUE", ...overrides });

    test("rows rank ACTIVE, then NEW_LAUNCHING, then DISCONTINUE before the sort key", async () => {
        const result = await safetyDetail(query({ sortBy: "product_code", order: "desc" }));
        expect(result.data.map((row) => row.product_status)).toEqual(["ACTIVE", "NEW_LAUNCHING", "DISCONTINUE"]);
        const summary = await safetySummary(query());
        expect(summary.data.map((row) => row.product_status)).toEqual(["ACTIVE", "NEW_LAUNCHING", "DISCONTINUE"]);
    });

    test("an RM-only, role-removed, or trashed item code counts as an unknown product", async () => {
        const result = await safetyDetail(query());
        expect(result.excluded_unknown_products).toBe(3);
        expect(result.data.map((row) => row.product_code).sort()).toEqual([`${P}FG-ACTIVE`, `${P}FG-DISC`, `${P}FG-NEW`]);
    });
});

describe("outlet upload resolves the product code through the item sku (IM3)", () => {
    test("an FG sku passes and an RM-only, role-removed, or trashed sku is a row error", async () => {
        const file = new File([JSON.stringify([
            { outlet_code: OUTLET_A, product_code: `${P}FG-ACTIVE`, date: "2026-04-07", quantity: 1 },
            { outlet_code: OUTLET_A, product_code: `${P}RM-ONLY`, date: "2026-04-07", quantity: 1 },
            { outlet_code: OUTLET_A, product_code: `${P}FG-REMOVED`, date: "2026-04-07", quantity: 1 },
            { outlet_code: OUTLET_A, product_code: `${P}FG-TRASHED`, date: "2026-04-07", quantity: 1 },
        ])], "sales.json", { type: "application/json" });
        const prepared = await prepareUpload("SALES", file);
        expect(prepared.summary.valid_rows).toBe(1);
        expect(prepared.invalid.map((row) => row.product_code).sort()).toEqual([`${P}FG-REMOVED`, `${P}FG-TRASHED`, `${P}RM-ONLY`]);
    });
});

describe("outlet view names come from items, history stays visible", () => {
    test("a trashed item keeps its name on the historical grid", async () => {
        await mkdir(join(root, "sales"), { recursive: true });
        await writeFile(join(root, "sales/2026-04.json"), JSON.stringify([
            { outlet_code: OUTLET_A, product_code: `${P}FG-TRASHED`, date: "2026-04-07", quantity: 2 },
        ]));
        const result = await grid("SALES", QueryOutletViewSchema.parse({ month: "4", year: "2026" }));
        expect(JSON.stringify(result)).toContain("OIM Trashed");
    });
});
