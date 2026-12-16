import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OutletUploadRowSchema } from "@erp/shared/outlet/upload/upload.schema";
import { QueryOutletSafetyStockSchema } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { detail as safetyStockDetail } from "../../../../modules/application/outlet/safety-stock/safety-stock.service.js";
import { preview as oldUploadPreview } from "../../../../modules/application/outlet/upload/upload.service.js";
import { previewSessionKey } from "../../../../modules/application/outlet/upload/upload.shared.js";
import { newItem } from "../stock.fixture.js";
import { cleanupSalesImport,clearSalesImportRedis, codeOf, postGoodAt, postSalesImportThroughWorker, seedFgItems, seedOutlets } from "./outlet-sales.fixture.js";

// S7g isolation (README BR95, AC176; review r1 PLAN F1). The item sales import feeds no old stock, no old sales JSON file, and no
// outlet safety stock. Each side is read from its own storage before and after the import, so a write that crosses over fails the test.
// The old upload keeps its own rule: a negative quantity is not a stored row.

const P = "osi-";
const OLD_FG = `${P.toUpperCase()}FG-1`;
const code = (tag: string): string => codeOf(P, tag);
const previousRoot = process.env.OUTLET_JSON_STORAGE_DIR;

let root = "";
let outlets: Awaited<ReturnType<typeof seedOutlets>>;
let items: Record<string, string>;
let oldFgId: string;

const NOV_ROWS = [
    { outlet_code: code("tp"), product_code: OLD_FG, date: "2026-11-03", quantity: 11 },
    { outlet_code: code("tp"), product_code: OLD_FG, date: "2026-11-10", quantity: 9 },
    { outlet_code: code("tp"), product_code: OLD_FG, date: "2026-11-17", quantity: 15 },
    { outlet_code: code("tp"), product_code: OLD_FG, date: "2026-11-24", quantity: 10 },
];
const DEC_ROWS = [
    { outlet_code: code("tp"), product_code: OLD_FG, date: "2026-12-01", quantity: 6 },
    { outlet_code: code("tp"), product_code: OLD_FG, date: "2026-12-05", quantity: 5 },
];

const sha = (bytes: string): string => createHash("sha256").update(bytes).digest("hex");
const readOld = async (name: string): Promise<string> => readFile(join(root, "sales", name), "utf8");
const query = (month: string) => QueryOutletSafetyStockSchema.parse({ month, year: "2026", outlet_code: code("tp") });

// The old FG stock rows of the two outlets, as the old outlet views read them.
const oldFgStocks = () =>
    prisma.fGStock.findMany({
        where: { location_id: { in: [outlets.tp!.id, outlets.gc!.id] } },
        orderBy: [{ location_id: "asc" }, { stock_condition: "asc" }],
        select: { fg_id: true, location_id: true, stock_condition: true, period_month: true, qty: true, qty_before: true, updated_by: true, updated_at: true },
    });
const oldMovementCount = () => prisma.stockMovement.count({ where: { location_id: { in: [outlets.tp!.id, outlets.gc!.id] } } });

beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "item-sales-iso-"));
    process.env.OUTLET_JSON_STORAGE_DIR = root;
    await mkdir(join(root, "sales"));
    await writeFile(join(root, "sales/2026-11.json"), JSON.stringify(NOV_ROWS));
    await writeFile(join(root, "sales/2026-12.json"), JSON.stringify(DEC_ROWS));
});
beforeEach(async () => {
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: P.toUpperCase() } } });
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    outlets = await seedOutlets(P, ["tp", "gc"]);
    items = await seedFgItems(P, ["GOR-30"]);
    // After T7 the old upload reads FG items by SKU: an FG item with the SKU OLD_FG lets the old preview match its rows.
    await prisma.item.deleteMany({ where: { sku: OLD_FG } });
    await newItem("FG", OLD_FG, "OSI old FG item");
    await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 10);
    await postGoodAt(outlets.gc!.id, items["GOR-30"]!, 5);
    // The old FG has its own code and its own stock rows at the outlet (BR21: no link to the item).
    const old = await prisma.finishGood.create({ data: { code: OLD_FG, slug: `${P}fg-1`, name: "OSI old FG", status: "ACTIVE" } });
    oldFgId = old.id;
    await prisma.fGStock.createMany({ data: [
        { fg_id: oldFgId, location_id: outlets.tp!.id, stock_condition: "GOOD", period_month: new Date("2026-12-01"), qty: 8, qty_before: 2, updated_by: "old@test.local" },
        { fg_id: oldFgId, location_id: outlets.gc!.id, stock_condition: "GOOD", period_month: new Date("2026-12-01"), qty: 3, qty_before: 1, updated_by: "old@test.local" },
    ] });
});
afterAll(async () => {
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: P.toUpperCase() } } });
    await prisma.item.deleteMany({ where: { sku: OLD_FG } });
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    if (previousRoot === undefined) delete process.env.OUTLET_JSON_STORAGE_DIR;
    else process.env.OUTLET_JSON_STORAGE_DIR = previousRoot;
    await rm(root, { recursive: true, force: true });
});

describe("AC176, BR95: an item sales import changes nothing of the old outlet sales", () => {
    test("old fg_stocks rows, old sales JSON files, and the outlet safety stock read the same after an import", async () => {
        const fgBefore = await oldFgStocks();
        const movementsBefore = await oldMovementCount();
        const novBefore = await readOld("2026-11.json");
        const decBefore = await readOld("2026-12.json");
        const safetyNov = await safetyStockDetail(query("11"));
        const safetyDec = await safetyStockDetail(query("12"));
        expect(safetyNov.has_data).toBe(true);
        expect(safetyNov.data.length).toBeGreaterThan(0);
        expect(fgBefore).toHaveLength(2);

        // AC164: the sales date 2026-12-05 is a date of the December file too, so a crossing write would show there.
        const { slug } = await postSalesImportThroughWorker([`${code("tp")},${P}GOR-30,3`, `${code("gc")},${P}GOR-30,2`], "2026-12-05");

        expect(await prisma.itemStockSalesImport.count({ where: { slug } })).toBe(1);
        expect(await oldFgStocks()).toEqual(fgBefore);
        expect(await oldMovementCount()).toBe(movementsBefore);
        expect(sha(await readOld("2026-11.json"))).toBe(sha(novBefore));
        expect(sha(await readOld("2026-12.json"))).toBe(sha(decBefore));
        expect(await safetyStockDetail(query("11"))).toEqual(safetyNov);
        expect(await safetyStockDetail(query("12"))).toEqual(safetyDec);
    });

    test("the import creates no old sales file and no file in the old storage root", async () => {
        await postSalesImportThroughWorker([`${code("tp")},${P}GOR-30,3`], "2026-12-05");

        const { readdir } = await import("node:fs/promises");
        expect((await readdir(join(root, "sales"))).sort()).toEqual(["2026-11.json", "2026-12.json"]);
        expect((await readdir(root)).sort()).toEqual(["sales"]);
    });
});

describe("AC176, BR95: the old upload keeps its own rule after the item import", () => {
    test("the old row schema refuses quantity -1", () => {
        const row = { outlet_code: code("tp"), product_code: OLD_FG, date: "2026-12-05", quantity: -1 };

        expect(OutletUploadRowSchema.safeParse(row).success).toBe(false);
        expect(OutletUploadRowSchema.safeParse({ ...row, quantity: 0 }).success).toBe(true);
    });

    test("the old upload preview counts a quantity -1 row as invalid and stores no row for it, also after an item import", async () => {
        await postSalesImportThroughWorker([`${code("tp")},${P}GOR-30,3`], "2026-12-05");
        const rows = [
            { outlet_code: code("tp"), product_code: OLD_FG, date: "2026-12-05", quantity: 4 },
            { outlet_code: code("tp"), product_code: OLD_FG, date: "2026-12-06", quantity: -1 },
        ];

        const result = await oldUploadPreview("SALES", new File([JSON.stringify(rows)], "sales.json", { type: "application/json" }), "old-upload@test.local");

        try {
            expect(result.summary).toMatchObject({ invalid_rows: 1, stored_rows: 1, total_quantity: 4 });
        } finally {
            await redisClient.del(previewSessionKey(result.upload_id));
        }
    });
});
