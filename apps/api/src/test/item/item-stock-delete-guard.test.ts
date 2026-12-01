import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import {
    cleanupItemStock,
    monthDate,
    monthKey,
    newItem,
    newWarehouse,
    postStock,
    tokenWith,
    trashItem,
} from "../warehouse/item-stock/stock.fixture.js";

// AC21 (BR19): an item with stock history cannot be deleted permanently. Clean Trash keeps it and counts it as
// skipped. The permanent delete answers 409 ITEM_HAS_STOCK. Fixed order (N11): issuance first, then stock, then
// the recipe, then a use as component. Stock enters through the item ledger, the same path as adjust.

const P = "idg-";
const ACTOR_EMAIL = "item-stock-delete-guard@test.local";
const ISSUANCE_CHANNEL = "IDG-CH";
const WAREHOUSE = `${P}gdg`;

let token = "";

beforeAll(async () => {
    token = await tokenWith(["item:rm:read", "item:rm:delete"]);
});

async function cleanup(): Promise<void> {
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: P } } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: ISSUANCE_CHANNEL } });
    await cleanupItemStock(P);
}

const auth = () => ({ Authorization: `Bearer ${token}` });
const cleanTrash = () => app.request("/api/app/item/rm/trash", { method: "DELETE", headers: auth() });
const permanent = (id: string) => app.request(`/api/app/item/rm/${id}/permanent`, { method: "DELETE", headers: auth() });

// One live RM item with one movement of GOOD 1 at the Warehouse, then moved to Trash.
async function trashedWithStock(sku: string): Promise<string> {
    const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: WAREHOUSE }, select: { id: true } });
    const item = await newItem("RM", sku, `IDG ${sku}`);
    await postStock(warehouse.id, [{ itemId: item, itemType: "RM", period: monthDate(monthKey(0)), delta: 1 }]);
    await trashItem(item);
    return item;
}

beforeEach(async () => {
    await cleanup();
    await newWarehouse({ slug: WAREHOUSE, name: "IDG Gudang", types: ["RAW_MATERIAL"] });
});
afterAll(cleanup);

describe("item stock delete guard: Clean Trash (BR19, AC21)", () => {
    test("keeps the item with one movement, counts it as skipped 1, and deletes the item without history", async () => {
        const withStock = await trashedWithStock("idg-x-01");
        const withoutHistory = await newItem("RM", "idg-x-02", "IDG X 02");
        await trashItem(withoutHistory);

        const response = await cleanTrash();

        expect(response.status).toBe(200);
        expect(((await response.json()) as { data: unknown }).data).toEqual({ count: 1, skipped: 1 });
        expect(await prisma.item.count({ where: { id: withStock } })).toBe(1);
        expect(await prisma.item.count({ where: { id: withoutHistory } })).toBe(0);
        expect(await prisma.itemStockMovement.count({ where: { item_id: withStock } })).toBe(1);
    });
});

describe("item stock delete guard: permanent delete (BR19, AC21)", () => {
    test("answers 409 ITEM_HAS_STOCK for an item with one movement, not ITEM_HAS_ISSUANCE, and keeps the row", async () => {
        const item = await trashedWithStock("idg-x-01");

        const response = await permanent(item);

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "ITEM_HAS_STOCK" });
        expect(await prisma.item.count({ where: { id: item } })).toBe(1);
        expect(await prisma.itemStockBalance.count({ where: { item_id: item } })).toBe(1);
    });

    test("deletes an item in Trash without history (200)", async () => {
        const item = await newItem("RM", "idg-x-02", "IDG X 02");
        await trashItem(item);

        const response = await permanent(item);

        expect(response.status).toBe(200);
        expect(await prisma.item.count({ where: { id: item } })).toBe(0);
    });

    test("with issuance and stock, answers ITEM_HAS_ISSUANCE: issuance is the first reason in the fixed order", async () => {
        const item = await trashedWithStock("idg-x-03");
        const channel = await prisma.issuanceChannel.create({
            data: { code: ISSUANCE_CHANNEL, name: "IDG Channel", created_by: ACTOR_EMAIL },
        });
        await prisma.itemIssuance.create({
            data: { item_id: item, item_type: "RM", channel_id: channel.id, year: 2026, month: 10, qty: 5, created_by: ACTOR_EMAIL },
        });

        const response = await permanent(item);

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "ITEM_HAS_ISSUANCE" });
        expect(await prisma.item.count({ where: { id: item } })).toBe(1);
    });
});
