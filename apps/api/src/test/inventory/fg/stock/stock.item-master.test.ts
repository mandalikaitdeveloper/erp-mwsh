import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma, type StockCondition } from "@prisma/client";
import {
    QueryFGStockSchema,
    QueryFGStockSummarySchema,
    ResponseFGStockAdjustSchema,
    ResponseFGStockSchema,
} from "@erp/shared/inventory/fg/stock/stock.schema";
import { ResponseRejectFGSchema } from "@erp/shared/inventory/fg/stock/reject/reject.schema";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../../config/prisma.js";
import * as stockService from "../../../../modules/application/inventory/fg/stock/stock.service.js";
import * as importService from "../../../../modules/application/inventory/fg/stock/import/import.service.js";
import { processFGStockImportJob } from "../../../../modules/application/inventory/fg/stock/import/queue/fg-stock-import.worker.js";
import * as rejectService from "../../../../modules/application/inventory/fg/stock/reject/reject.service.js";
import { deleteItems, seedItem } from "../fg-item.fixture.js";

// Plan T7 (docs/plans/2026-11-15-item-master.md): the FG stock view, adjust, absolute import, and reject
// read and write item_stocks (IM8). HOLD shows in its own column (AC13). Writers lock the item (N3, IM4)
// and answer ITEM_NOT_FOUND for an unknown item, an item in Trash, or an item without the FG role (N7).
const P = "T7F-";
const SLUG = "t7f-";
const ACTOR = { id: "t7f-actor", email: "t7f@test.local" };
const MONTH = currentPeriodMonth();
const PERIOD = new Date(`${MONTH}-01T00:00:00.000Z`);
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const ids = { fgOnly: "", dual: "", rmOnly: "", trashed: "", fgWh: "", rmWh: "", qc: "" };

async function cleanup() {
    const items = await prisma.item.findMany({ where: { sku: { startsWith: P } }, select: { id: true } });
    const itemIds = items.map((item) => item.id);
    const docs = await prisma.stockConditionDocument.findMany({
        where: { OR: [{ item_id: { in: itemIds } }, { entity_id: { in: itemIds } }] }, select: { id: true },
    });
    await prisma.stockMovement.deleteMany({ where: { OR: [{ item_id: { in: itemIds } }, { entity_id: { in: itemIds } }] } });
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: docs.map((doc) => doc.id) }, reversal_of_id: { not: null } } });
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: docs.map((doc) => doc.id) } } });
    await deleteItems({ sku: { startsWith: P } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: SLUG } } });
}

async function seedStock(itemId: string, locationId: string, condition: StockCondition, qty: Prisma.Decimal.Value) {
    await prisma.itemStock.create({ data: { item_id: itemId, location_id: locationId, stock_condition: condition, period_month: PERIOD, qty } });
}

beforeAll(async () => {
    await cleanup();
    ids.fgOnly = (await seedItem({ sku: `${P}FG`, slug: `${SLUG}fg`, name: `${P}Rose`, roles: ["FG"] })).id;
    ids.dual = (await seedItem({ sku: `${P}DUAL`, slug: `${SLUG}dual`, name: `${P}Dual`, roles: ["FG", "RM"] })).id;
    ids.rmOnly = (await seedItem({ sku: `${P}RM`, slug: `${SLUG}rm`, name: `${P}Botol`, roles: ["RM"] })).id;
    ids.trashed = (await seedItem({ sku: `${P}TRASH`, slug: `${SLUG}trash`, roles: ["FG"], deleted_at: new Date() })).id;
    ids.fgWh = (await prisma.warehouse.create({ data: { slug: `${SLUG}wh-fg`, name: "T7F FG", type: ["FINISH_GOODS"] } })).id;
    ids.rmWh = (await prisma.warehouse.create({ data: { slug: `${SLUG}wh-rm`, name: "T7F RM", type: ["RAW_MATERIAL"] } })).id;
    ids.qc = (await prisma.warehouse.create({ data: { slug: `${SLUG}wh-qc`, name: "T7F QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } })).id;
});

beforeEach(async () => {
    const itemIds = [ids.fgOnly, ids.dual, ids.rmOnly, ids.trashed];
    await prisma.stockMovement.deleteMany({ where: { item_id: { in: itemIds } } });
    await prisma.stockConditionDocument.deleteMany({ where: { item_id: { in: itemIds } } });
    await prisma.itemStock.deleteMany({ where: { item_id: { in: itemIds } } });
});

afterAll(cleanup);

const listRow = async (sku: string) => {
    const result = await stockService.list(QueryFGStockSchema.parse({ search: sku, take: 50 }));
    return result.items.find((row) => row.sku === sku);
};

describe("FG stock view on item_stocks (IM8, AC13)", () => {
    test("a dual-role item shows HOLD in its own column, not as REJECT; physical = GOOD + HOLD + REJECT", async () => {
        await seedStock(ids.dual, ids.fgWh, "GOOD", 10);
        await seedStock(ids.dual, ids.rmWh, "HOLD", 4);
        await seedStock(ids.dual, ids.fgWh, "REJECT", 1);

        const row = await listRow(`${P}DUAL`);

        expect(row).toBeDefined();
        expect(ResponseFGStockSchema.safeParse(row).success).toBe(true);
        expect(row).toMatchObject({ good_qty: 10, hold_qty: 4, reject_qty: 1, physical_qty: 15, available_qty: 10, total: 15 });
        const held = row!.locations.find((location) => location.location_code === `${SLUG}wh-rm`);
        expect(held).toMatchObject({ hold_qty: 4, reject_qty: 0, qty: 4 });
    });

    test("summary months carry hold_qty for the same balance", async () => {
        await seedStock(ids.dual, ids.rmWh, "HOLD", 3);

        const result = await stockService.summary(QueryFGStockSummarySchema.parse({ search: `${P}DUAL`, period_month: MONTH, period_month_to: MONTH }));

        const month = result.items.find((row) => row.sku === `${P}DUAL`)?.months[0];
        expect(month).toMatchObject({ hold_qty: 3, reject_qty: 0, physical_qty: 3, total_qty: 3 });
    });

    test("lists active items with the FG role only, by sku", async () => {
        const result = await stockService.list(QueryFGStockSchema.parse({ search: P, take: 50, sortBy: "sku", sortOrder: "asc" }));

        expect(result.items.map((row) => row.sku)).toEqual([`${P}DUAL`, `${P}FG`]);
        expect(result.total).toBe(2);
    });

    test("the stock_condition filter reads item_stocks", async () => {
        await seedStock(ids.fgOnly, ids.fgWh, "REJECT", 2);

        const result = await stockService.list(QueryFGStockSchema.parse({ search: P, stock_condition: "REJECT" }));

        expect(result.items.map((row) => row.sku)).toEqual([`${P}FG`]);
    });
});

describe("FG stock adjust on item_stocks (IM8, N3, N7)", () => {
    const adjust = (slug: string, qty = 5) => stockService.adjust({
        fg_slug: slug, location_slug: `${SLUG}wh-fg`, mode: "IN", qty, reason: "T7", idempotency_key: crypto.randomUUID(),
    }, ACTOR);

    test("posts the item balance and names the item by sku", async () => {
        const result = await adjust(`${SLUG}dual`, 7);

        expect(ResponseFGStockAdjustSchema.parse(result)).toMatchObject({ fg_sku: `${P}DUAL`, qty: 7, qty_before: 0, replayed: false });
        const stock = await prisma.itemStock.findFirst({ where: { item_id: ids.dual, location_id: ids.fgWh, stock_condition: "GOOD" } });
        expect(Number(stock?.qty)).toBe(7);
        const movement = await prisma.stockMovement.findFirst({ where: { item_id: ids.dual } });
        expect(movement).toMatchObject({ entity_type: "FG", entity_id: ids.dual });
    });

    test.each([
        ["an item without the FG role", `${SLUG}rm`],
        ["an item in Trash", `${SLUG}trash`],
        ["an unknown slug", `${SLUG}none`],
    ])("refuses %s with 404 ITEM_NOT_FOUND", async (_label, slug) => {
        await expect(adjust(slug)).rejects.toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
        expect(await prisma.itemStock.count({ where: { item_id: { in: [ids.rmOnly, ids.trashed] } } })).toBe(0);
    });
});

describe("FG stock opname import sets absolute item_stocks balances (IM8, IM9, IM1b)", () => {
    const csv = (text: string) => Buffer.from(text, "utf8");

    async function runImport(text: string) {
        const preview = await importService.preview(csv(text), ACTOR.email);
        const result = await processFGStockImportJob({
            data: { import_id: preview.import_id, actorEmail: ACTOR.email, period_month: MONTH },
            updateProgress: async () => {},
        });
        return { preview, result };
    }

    test("an SKU row sets the GOOD balance of the item and records the movement with item_id", async () => {
        await seedStock(ids.dual, ids.fgWh, "GOOD", 4);

        const { preview, result } = await runImport(`SKU,${SLUG}wh-fg\n${P}DUAL,9\n`);

        expect(preview.rows[0]).toMatchObject({ sku: `${P}DUAL`, qty: 9, errors: [] });
        expect(result).toMatchObject({ applied: 1, skipped: 0 });
        const stock = await prisma.itemStock.findFirst({ where: { item_id: ids.dual, location_id: ids.fgWh, stock_condition: "GOOD", period_month: PERIOD } });
        expect(Number(stock?.qty)).toBe(9);
        expect(await prisma.stockMovement.findFirst({ where: { item_id: ids.dual } })).toMatchObject({ qty_before: new Prisma.Decimal(4), qty_after: new Prisma.Decimal(9) });
    });

    test("the old CODE header is accepted as SKU", async () => {
        const { result } = await runImport(`CODE,${SLUG}wh-fg\n${P}FG,3\n`);

        expect(result.applied).toBe(1);
        expect(Number((await prisma.itemStock.findFirst({ where: { item_id: ids.fgOnly } }))?.qty)).toBe(3);
    });

    test("an SKU without the FG role, or in Trash, is a row error", async () => {
        const preview = await importService.preview(csv(`SKU,${SLUG}wh-fg\n${P}RM,3\n${P}TRASH,2\n`), ACTOR.email);

        expect(preview.valid).toBe(0);
        expect(preview.rows.every((row) => row.errors.length > 0)).toBe(true);
    });

    test("the template lists the SKU of every active FG-role item", async () => {
        const text = (await importService.template()).toString("utf8");

        expect(text.split("\r\n")[0]).toStartWith("﻿SKU,");
        expect(text).toContain(`${P}DUAL`);
        expect(text).not.toContain(`${P}RM`);
        expect(text).not.toContain(`${P}TRASH`);
    });
});

describe("FG reject on items (IM8, N3, N7)", () => {
    const reject = (slug: string) => rejectService.create({
        fg_slug: slug, location_type: "WAREHOUSE", location_slug: `${SLUG}wh-fg`, occurred_on: today, qty: 2, reason: "T7", idempotency_key: crypto.randomUUID(),
    }, ACTOR);

    test("moves GOOD to REJECT of the item and stores the document item_id and sku", async () => {
        await seedStock(ids.dual, ids.fgWh, "GOOD", 5);

        const { document } = await reject(`${SLUG}dual`);

        expect(ResponseRejectFGSchema.parse(document).fg).toEqual({ slug: `${SLUG}dual`, sku: `${P}DUAL`, name: `${P}Dual` });
        expect(document.balances).toEqual({ good: { before: 5, after: 3 }, reject: { before: 0, after: 2 } });
        expect((await prisma.stockConditionDocument.findUnique({ where: { slug: document.slug } }))?.item_id).toBe(ids.dual);
    });

    test("refuses an item without the FG role with 404 ITEM_NOT_FOUND", async () => {
        await seedStock(ids.rmOnly, ids.fgWh, "GOOD", 5);

        await expect(reject(`${SLUG}rm`)).rejects.toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
    });
});
