import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ResponseItemStockOutletCardSchema } from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import prisma from "../../../../config/prisma.js";
import { adjust, card } from "../../../../modules/application/warehouse/item-stock/outlet/outlet.service.js";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { newItem } from "../stock.fixture.js";
import { cleanupOutletStock, newOutlet, postOutletStock, type OutletFixture } from "./outlet.fixture.js";
import { getItemStockSalesImportQueue } from "../../../../modules/application/warehouse/item-stock/outlet-sales/queue/outlet-sales.queue.js";
import { cleanupSalesImport, clearSalesImportRedis, codeOf, postSalesImportThroughWorker } from "../outlet-sales/outlet-sales.fixture.js";
import { randomUUID } from "node:crypto";
import { TEST_STAFF_ID } from "../../../setup.js";

// The Kartu Stok of one item at one outlet (api.md → S7f delta: GET /outlet/:itemId/card; README BR84; AC156).
// Real Postgres. The range rules of the Warehouse card apply; the location is an outlet and the condition is GOOD or RETURN.

const P = "ioc-";
const ACTOR = { id: TEST_STAFF_ID, email: "outlet-card@test.local" };
const month = currentPeriodMonth();
const range = (over: Record<string, unknown> = {}) => ({
    stock_condition: "GOOD" as const,
    period_month: month,
    period_month_to: month,
    page: 1,
    take: 25,
    ...over,
});

let tp: OutletFixture;
let other: OutletFixture;
let gor30: string;
let rmAlc: string;

beforeAll(async () => {
    await cleanupSalesImport(P);
    tp = await newOutlet(P, "tp");
    other = await newOutlet(P, "other");
    gor30 = await newItem("FG", `${P}gor-30`, "IOC GOR 30");
    rmAlc = await newItem("RM", `${P}rm-alc`, "IOC RM Alc");
    await postOutletStock(tp.id, [{ itemId: gor30, delta: 9 }]);
    await postOutletStock(other.id, [{ itemId: gor30, delta: 2 }]);
});

afterAll(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await getItemStockSalesImportQueue().obliterate({ force: true });
});

describe("card", () => {
    test("AC156: after an adjust OUT 4 the Kartu Stok shows the adjust with its reason and the balance 5", async () => {
        await adjust({ item_id: gor30, outlet_slug: tp.slug, qty: -4, reason: "Penjualan 4 Des", idempotency_key: randomUUID() }, ACTOR);

        const result = await card(gor30, { ...range(), outlet: tp.slug });

        expect(ResponseItemStockOutletCardSchema.safeParse(result).success).toBe(true);
        expect(result.location).toEqual({ slug: tp.slug, name: tp.name });
        expect(result.locations.map((row) => row.slug)).toEqual([other.slug, tp.slug]);
        expect(result.summary).toEqual({ opening_qty: 0, in_qty: 9, out_qty: 4, closing_qty: 5 });
        expect(result.total).toBe(2);
        const last = result.items[result.items.length - 1]!;
        expect(last).toMatchObject({ movement_type: "OUT", reason: "Penjualan 4 Des", out_qty: 4, balance_qty: 5 });
    });

    test("the card of RETURN reads the RETURN movements of that outlet only", async () => {
        await postOutletStock(tp.id, [{ itemId: gor30, condition: "RETURN", delta: 2 }]);

        const result = await card(gor30, { ...range({ stock_condition: "RETURN" }), outlet: tp.slug });

        expect(result.stock_condition).toBe("RETURN");
        expect(result.summary).toEqual({ opening_qty: 0, in_qty: 2, out_qty: 0, closing_qty: 2 });
    });

    test("the card of one outlet never shows the movements of another outlet", async () => {
        const result = await card(gor30, { ...range(), outlet: other.slug });

        expect(result.summary).toEqual({ opening_qty: 0, in_qty: 2, out_qty: 0, closing_qty: 2 });
        expect(result.total).toBe(1);
    });

    test("an outlet with no balance row of the item answers 404 STOCK_LOCATION_NOT_FOUND", async () => {
        const empty = await newOutlet(P, "empty");

        await expect(card(gor30, { ...range(), outlet: empty.slug })).rejects.toMatchObject({ statusCode: 404, code: "STOCK_LOCATION_NOT_FOUND" });
    });

    test("an unknown outlet slug answers 404 STOCK_LOCATION_NOT_FOUND", async () => {
        await expect(card(gor30, { ...range(), outlet: `${P}nobody` })).rejects.toMatchObject({ statusCode: 404, code: "STOCK_LOCATION_NOT_FOUND" });
    });

    test("an RM item, a trashed item, and a missing item answer 404 STOCK_ITEM_NOT_FOUND", async () => {
        const trashed = await newItem("FG", `${P}gor-trash`, "IOC trash");
        await prisma.item.update({ where: { id: trashed }, data: { deleted_at: new Date() } });

        for (const id of [rmAlc, trashed, randomUUID()]) {
            await expect(card(id, { ...range(), outlet: tp.slug })).rejects.toMatchObject({ statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" });
        }
    });

    test("a card past the last month shows opening balance and no row", async () => {
        const future = "2099-01";

        const result = await card(gor30, { ...range({ period_month: future, period_month_to: future }), outlet: tp.slug });

        expect(result.items).toEqual([]);
        expect(result.total).toBe(0);
        expect(result.summary).toEqual({ opening_qty: 5, in_qty: 0, out_qty: 0, closing_qty: 5 });
    });
});

// S7g (BR96, AC164): the Kartu Stok row of an import movement names the import and its sales date; other rows carry null.
describe("card rows of a sales import (S7g)", () => {
    test("a movement of an import has sales_import (slug, document number, sales date); the opening movement has null", async () => {
        const outlet = await newOutlet(P, "sales");
        const item = await newItem("FG", `${P}sales-1`, "IOC sales item");
        await postOutletStock(outlet.id, [{ itemId: item, delta: 10 }]);
        const posted = await postSalesImportThroughWorker([`${codeOf(P, "sales")},${P}sales-1,3`], "2026-12-05");
        const header = await prisma.itemStockSalesImport.findUniqueOrThrow({ where: { id: posted.importId } });

        const result = await card(item, { ...range(), outlet: outlet.slug });

        expect(ResponseItemStockOutletCardSchema.safeParse(result).success).toBe(true);
        expect(result.items).toHaveLength(2);
        expect(result.items[0]!.sales_import).toBeNull();
        expect(result.items[1]).toMatchObject({
            movement_type: "OUT",
            out_qty: 3,
            sales_import: { slug: posted.slug, document_number: header.document_number, sales_date: "2026-12-05" },
        });
    });
});
