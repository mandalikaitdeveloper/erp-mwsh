import { afterAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { ResponseItemStockCardSchema, ResponseItemStockSummarySchema } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import prisma from "../../../../config/prisma.js";
import { get, newItem, post, postStock, query, tokenWith } from "../stock.fixture.js";
import {
    GFG_SLUG,
    REJECT_PREFIX,
    cleanupRejects,
    dbClock,
    documentIdOf,
    movementsOf,
    newRejectFixture,
    rejectBody,
    reverseBody,
    type RejectFixture,
} from "./condition.fixture.js";

// End to end through the routes and the live reads (api.md → Endpoints; flow.md → Reads; README AC17, AC58). The clock is
// 2026-12-02. Business months come from `created_at` of the movements (BR4): the ledger stamps the database clock, so each
// test sets `created_at` of its own movements to the business day of its README row after the N9 check. This is the same
// one-UPDATE placement that the stock card tests use.

const BASE = "/api/app/warehouse/item-stock";
const READ = "warehouse:item-stock:fg:read";
const REJECT = "warehouse:item-stock:fg:reject";
const REVERSE = "warehouse:item-stock:fg:reverse-reject";
const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
// Noon in Asia/Jakarta on the given day, as the UTC wall time that created_at stores (the card tests use the same form).
const noonOn = (day: string): string => `${day}T05:00:00.000`;

let fixture: RejectFixture;
let token = "";

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newRejectFixture();
    token = await tokenWith([READ, REJECT, REVERSE]);
});

afterAll(async () => {
    setSystemTime();
    await cleanupRejects();
});

// Sets created_at of the movements that match the filter to one business day.
async function placeMovements(where: { item_id: string; condition_document_id?: string | null } | { condition_document_id: string }, day: string): Promise<void> {
    const rows = await prisma.itemStockMovement.findMany({ where, select: { id: true } });
    for (const row of rows) {
        await prisma.$executeRaw`UPDATE item_stock_movements SET created_at = ${noonOn(day)}::timestamp WHERE id = ${row.id}`;
    }
}

// One FG card of one Warehouse and condition for one month range.
async function card(itemId: string, condition: "GOOD" | "REJECT", month: string) {
    const res = await get(`${BASE}/fg/${itemId}/card?${query({ location_slug: GFG_SLUG, stock_condition: condition, period_month: month, period_month_to: month })}`, token);
    expect(res.status).toBe(200);
    return ResponseItemStockCardSchema.parse((await res.json()).data);
}

// The Ringkasan row of one SKU prefix for one month range.
async function summaryOf(sku: string, month: string) {
    const res = await get(`${BASE}/fg/summary?${query({ search: sku, period_month: month, period_month_to: month })}`, token);
    expect(res.status).toBe(200);
    const body = ResponseItemStockSummarySchema.parse((await res.json()).data);
    expect(body.items).toHaveLength(1);
    return body.items[0]!;
}

describe("FG reject end to end (AC17, AC58)", () => {
    test("AC17: a reject of 4 on 2026-12-02 gives GOOD 6 and REJECT 4 with the README Kartu Stok and Ringkasan values", async () => {
        // The GOOD 10 of the item comes from 2026-11-02 (README AC17), so the December Kartu Stok starts at Saldo awal 10.
        await placeMovements({ item_id: fixture.fgId, condition_document_id: null }, "2026-11-02");

        const before = await dbClock();
        const res = await post(`${BASE}/fg/condition`, rejectBody(fixture, { occurred_on: "2026-12-02", qty: 4 }), token);
        expect(res.status).toBe(201);
        const slug = (await res.json()).data.document.slug as string;
        const documentId = await documentIdOf(slug);

        // N9: the posting time of both movements is after the request, read from the database clock.
        const movements = await movementsOf(documentId);
        expect(movements).toHaveLength(2);
        for (const movement of movements) {
            expect(movement.created_at.getTime()).toBeGreaterThanOrEqual(before.getTime());
        }
        await placeMovements({ condition_document_id: documentId }, "2026-12-02");

        expect(await card(fixture.fgId, "GOOD", "2026-12")).toMatchObject({
            summary: { opening_qty: 10, in_qty: 0, out_qty: 4, closing_qty: 6 },
            items: [expect.objectContaining({ out_qty: 4, balance_qty: 6 })],
        });
        expect(await card(fixture.fgId, "REJECT", "2026-12")).toMatchObject({
            summary: { opening_qty: 0, in_qty: 4, out_qty: 0, closing_qty: 4 },
            items: [expect.objectContaining({ in_qty: 4, balance_qty: 4 })],
        });
        expect(await summaryOf(`${REJECT_PREFIX}fg-a`, "2026-12")).toMatchObject({
            opening_qty: 10,
            in_qty: 0,
            out_qty: 0,
            closing_qty: 10,
            available_qty: 6,
        });
    });

    test("AC58: a reject of 4 on 2026-11-30 reversed on 2026-12-02 restores GOOD 10; the November Ringkasan stays", async () => {
        // A second FG item: GOOD 10 from 2026-11-02 (README AC58).
        const itemId = await newItem("FG", `${REJECT_PREFIX}fg-b`, "IRJ FG B");
        await postStock(fixture.gfgId, [{ itemId, itemType: "FG", delta: 10 }]);
        await placeMovements({ item_id: itemId, condition_document_id: null }, "2026-11-02");

        const rejectRes = await post(`${BASE}/fg/condition`, rejectBody(fixture, { item_id: itemId, occurred_on: "2026-11-30", qty: 4 }), token);
        expect(rejectRes.status).toBe(201);
        const rejectSlug = (await rejectRes.json()).data.document.slug as string;
        const rejectId = await documentIdOf(rejectSlug);
        await placeMovements({ condition_document_id: rejectId }, "2026-11-30");

        const before = await dbClock();
        const reverseRes = await post(`${BASE}/fg/condition/${rejectSlug}/reverse`, reverseBody(), token);
        expect(reverseRes.status).toBe(201);

        const reversal = await prisma.itemStockConditionDocument.findFirstOrThrow({ where: { reversal_of_id: rejectId } });
        expect(reversal.occurred_on.toISOString()).toBe("2026-12-02T00:00:00.000Z");
        // N9 for the reversal: its movements post after the request.
        const reversalMovements = await movementsOf(reversal.id);
        expect(reversalMovements).toHaveLength(2);
        for (const movement of reversalMovements) {
            expect(movement.created_at.getTime()).toBeGreaterThanOrEqual(before.getTime());
        }
        await placeMovements({ condition_document_id: reversal.id }, "2026-12-02");

        // December: GOOD starts at 6 (after the November reject) and returns to 10; REJECT goes from 4 to 0.
        expect(await card(itemId, "GOOD", "2026-12")).toMatchObject({
            summary: { opening_qty: 6, in_qty: 4, out_qty: 0, closing_qty: 10 },
            items: [expect.objectContaining({ in_qty: 4, balance_qty: 10 })],
        });
        expect(await card(itemId, "REJECT", "2026-12")).toMatchObject({
            summary: { opening_qty: 4, in_qty: 0, out_qty: 4, closing_qty: 0 },
            items: [expect.objectContaining({ out_qty: 4, balance_qty: 0 })],
        });
        // The reversal is a December movement, so the December Ringkasan shows no in and no out (README AC58).
        expect(await summaryOf(`${REJECT_PREFIX}fg-b`, "2026-12")).toMatchObject({
            opening_qty: 10,
            in_qty: 0,
            out_qty: 0,
            closing_qty: 10,
            available_qty: 10,
        });
        // November is unchanged by the December reversal (README AC58).
        expect(await summaryOf(`${REJECT_PREFIX}fg-b`, "2026-11")).toMatchObject({
            opening_qty: 0,
            in_qty: 10,
            out_qty: 0,
            closing_qty: 10,
            available_qty: null,
        });
    });
});
