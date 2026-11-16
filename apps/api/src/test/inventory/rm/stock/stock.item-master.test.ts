import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma, type StockCondition } from "@prisma/client";
import { QueryRMStockSchema, ResponseRMStockSchema } from "@erp/shared/inventory/rm/stock/stock.schema";
import { QueryStockConditionSchema, ResponseStockConditionSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../../config/prisma.js";
import * as stockService from "../../../../modules/application/inventory/rm/stock/stock.service.js";
import * as importService from "../../../../modules/application/inventory/rm/stock/import/import.service.js";
import { processRMStockImportJob } from "../../../../modules/application/inventory/rm/stock/import/queue/rm-stock-import.worker.js";
import * as stockConditionService from "../../../../modules/application/inventory/stock-condition/stock-condition.service.js";
import * as warehouseService from "../../../../modules/application/warehouse/warehouse.service.js";
import { deleteItems, seedItem } from "../../fg/fg-item.fixture.js";

// Plan T7 (docs/plans/2026-11-15-item-master.md): the RM stock view, adjust, absolute import, the stock
// condition reader, and the warehouse role lock read and write item_stocks (IM8). An item with the FG role
// takes whole quantities (IM9, AB8). Writers answer ITEM_NOT_FOUND for an item without the RM role (N7).
const P = "T7R-";
const SLUG = "t7r-";
const ACTOR = { id: "t7r-actor", email: "t7r@test.local" };
const MONTH = currentPeriodMonth();
const PERIOD = new Date(`${MONTH}-01T00:00:00.000Z`);
const ids = { rmOnly: "", dual: "", fgOnly: "", rmWh: "", lockWh: "" };

async function cleanup() {
    const items = await prisma.item.findMany({ where: { sku: { startsWith: P } }, select: { id: true } });
    const itemIds = items.map((item) => item.id);
    await prisma.stockMovement.deleteMany({ where: { OR: [{ item_id: { in: itemIds } }, { entity_id: { in: itemIds } }] } });
    await prisma.stockConditionDocument.deleteMany({ where: { OR: [{ item_id: { in: itemIds } }, { entity_id: { in: itemIds } }] } });
    await deleteItems({ sku: { startsWith: P } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: SLUG } } });
}

async function seedStock(itemId: string, locationId: string, condition: StockCondition, qty: Prisma.Decimal.Value) {
    await prisma.itemStock.create({ data: { item_id: itemId, location_id: locationId, stock_condition: condition, period_month: PERIOD, qty } });
}

beforeAll(async () => {
    await cleanup();
    ids.rmOnly = (await seedItem({ sku: `${P}RM`, slug: `${SLUG}rm`, name: `${P}Kertas`, roles: ["RM"] })).id;
    ids.dual = (await seedItem({ sku: `${P}DUAL`, slug: `${SLUG}dual`, name: `${P}Dual`, roles: ["FG", "RM"] })).id;
    ids.fgOnly = (await seedItem({ sku: `${P}FG`, slug: `${SLUG}fg`, roles: ["FG"] })).id;
    ids.rmWh = (await prisma.warehouse.create({ data: { slug: `${SLUG}wh-rm`, name: "T7R RM", type: ["RAW_MATERIAL"] } })).id;
    ids.lockWh = (await prisma.warehouse.create({ data: { slug: `${SLUG}wh-lock`, name: "T7R Lock", type: ["RAW_MATERIAL"] } })).id;
});

beforeEach(async () => {
    const itemIds = [ids.rmOnly, ids.dual, ids.fgOnly];
    await prisma.stockMovement.deleteMany({ where: { item_id: { in: itemIds } } });
    await prisma.stockConditionDocument.deleteMany({ where: { item_id: { in: itemIds } } });
    await prisma.itemStock.deleteMany({ where: { item_id: { in: itemIds } } });
});

afterAll(cleanup);

describe("RM stock view on item_stocks (IM8, IM1b)", () => {
    test("lists active items with the RM role by sku; a dual-role item shows the one item balance", async () => {
        await seedStock(ids.dual, ids.rmWh, "GOOD", 2.5);
        await seedStock(ids.dual, ids.rmWh, "HOLD", 1);

        const result = await stockService.list(QueryRMStockSchema.parse({ search: P, take: 50, sortBy: "sku", sortOrder: "asc" }));

        expect(result.items.map((row) => row.sku)).toEqual([`${P}DUAL`, `${P}RM`]);
        const dual = result.items[0]!;
        expect(ResponseRMStockSchema.safeParse(dual).success).toBe(true);
        expect(dual).toMatchObject({ good_qty: 2.5, hold_qty: 1, physical_qty: 3.5 });
    });
});

describe("RM stock adjust on item_stocks (IM9, N7)", () => {
    const adjust = (slug: string, qty: number) => stockService.adjust({
        rm_slug: slug, location_slug: `${SLUG}wh-rm`, mode: "IN", qty, reason: "T7", idempotency_key: crypto.randomUUID(),
    }, ACTOR);

    test("posts a fractional quantity for an RM-only item", async () => {
        const result = await adjust(`${SLUG}rm`, 1.25);

        expect(result).toMatchObject({ qty: 1.25, replayed: false });
        expect(Number((await prisma.itemStock.findFirst({ where: { item_id: ids.rmOnly } }))?.qty)).toBe(1.25);
    });

    test("refuses a fractional quantity for a dual-role item with 422 STOCK_QTY_NOT_WHOLE", async () => {
        await expect(adjust(`${SLUG}dual`, 1.5)).rejects.toMatchObject({ statusCode: 422, code: "STOCK_QTY_NOT_WHOLE" });
        expect(await prisma.itemStock.count({ where: { item_id: ids.dual } })).toBe(0);
    });

    test("refuses an item without the RM role with 404 ITEM_NOT_FOUND", async () => {
        await expect(adjust(`${SLUG}fg`, 1)).rejects.toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
    });
});

describe("RM stock opname import sets absolute item_stocks balances (IM8, IM9, AB8)", () => {
    const csv = (text: string) => Buffer.from(text, "utf8");

    test("an SKU row sets the GOOD balance; the old BARCODE header is accepted", async () => {
        const preview = await importService.preview(csv(`BARCODE,${SLUG}wh-rm\n${P}RM,4.5\n`), ACTOR.email);
        const result = await processRMStockImportJob({
            data: { import_id: preview.import_id, actorEmail: ACTOR.email, period_month: MONTH },
            updateProgress: async () => {},
        });

        expect(preview.rows[0]).toMatchObject({ sku: `${P}RM`, qty: 4.5, errors: [] });
        expect(result.applied).toBe(1);
        expect(Number((await prisma.itemStock.findFirst({ where: { item_id: ids.rmOnly, period_month: PERIOD } }))?.qty)).toBe(4.5);
        expect(await prisma.stockMovement.findFirst({ where: { item_id: ids.rmOnly } })).toMatchObject({ entity_type: "RM", qty_after: new Prisma.Decimal(4.5) });
    });

    test("AB8: a fractional quantity for an item with the FG role is a row error", async () => {
        const preview = await importService.preview(csv(`SKU,${SLUG}wh-rm\n${P}DUAL,2.5\n${P}FG,1\n`), ACTOR.email);

        expect(preview.valid).toBe(0);
        expect(preview.rows[0]!.errors.join(" ")).toContain("bilangan bulat");
        expect(preview.rows[1]!.errors.length).toBeGreaterThan(0);
    });

    test("a whole quantity for a dual-role item is applied", async () => {
        const preview = await importService.preview(csv(`SKU,${SLUG}wh-rm\n${P}DUAL,3\n`), ACTOR.email);
        const result = await processRMStockImportJob({
            data: { import_id: preview.import_id, actorEmail: ACTOR.email, period_month: MONTH },
            updateProgress: async () => {},
        });

        expect(result.applied).toBe(1);
        expect(Number((await prisma.itemStock.findFirst({ where: { item_id: ids.dual } }))?.qty)).toBe(3);
    });
});

describe("stock condition documents name the item by sku (IM1b)", () => {
    test("the reader resolves item_id and filters by item slug", async () => {
        const doc = await prisma.stockConditionDocument.create({
            data: {
                slug: `${SLUG}doc-${crypto.randomUUID()}`, document_number: `T7R-${Date.now().toString(36)}`.slice(0, 30), operation: "RECLASSIFY",
                entity_type: "RM", entity_id: ids.dual, item_id: ids.dual, location_type: "WAREHOUSE", location_id: ids.rmWh,
                from_condition: "GOOD", to_condition: "REJECT", qty: 1, occurred_on: PERIOD, reason: "T7",
                posting_group_id: crypto.randomUUID(), idempotency_scope: "T7R", idempotency_key: crypto.randomUUID(),
                request_hash: "t7r", created_by: ACTOR.email,
            },
        });

        const detail = await stockConditionService.detail(doc.slug);
        const list = await stockConditionService.list(QueryStockConditionSchema.parse({ item_slug: `${SLUG}dual` }));

        expect(ResponseStockConditionSchema.parse(detail).item).toEqual({ slug: `${SLUG}dual`, sku: `${P}DUAL`, name: `${P}Dual` });
        expect(list.items.map((row) => row.slug)).toEqual([doc.slug]);
    });
});

describe("warehouse stock role lock reads item_stocks", () => {
    test("a warehouse with an item_stocks row keeps its stock role", async () => {
        await seedStock(ids.rmOnly, ids.lockWh, "GOOD", 1);

        await expect(warehouseService.update(`${SLUG}wh-lock`, { stock_role: "QC_INCOMING" }, ACTOR.email))
            .rejects.toMatchObject({ statusCode: 400, code: "WAREHOUSE_STOCK_ROLE_LOCKED" });
    });
});
