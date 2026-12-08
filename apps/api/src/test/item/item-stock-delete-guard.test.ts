import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { transfers } from "../fixtures/transfer-api.js";
import { archiveTrashedItems } from "../../modules/application/item/retention/item-retention.service.js";
import { cleanItemTrash, deleteTrashedItem } from "../../modules/application/item/shared/item-trash.shared.js";
import { actorOf, cleanupTransferFixtures as cleanupTransferFixturesBase, seedItemStock, TRF_PREFIX, seedTransferFixture, type TransferFixture } from "../fixtures/transfer.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";
import { cleanupOpnames, createItemOpnameRow } from "../warehouse/stock-opname/fixtures.js";
import {
    cleanupItemStock,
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
    // S7c2: an opname line is a Restrict key of the item and its header of the Warehouse, so they go first.
    await cleanupOpnames(P);
    await prisma.$executeRaw`DELETE FROM items_archive WHERE sku LIKE ${`${P}%`}`;
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: P } } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: ISSUANCE_CHANNEL } });
    // S7e: an outlet return line and a disposal line are Restrict keys of the item. Their headers hold the outlet and the Warehouse.
    await prisma.itemStockOutletReturn.deleteMany({ where: { slug: { startsWith: P } } });
    await prisma.itemStockDisposal.deleteMany({ where: { slug: { startsWith: P } } });
    await prisma.outlet.deleteMany({ where: { code: { startsWith: P } } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before the item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: P } } } });
    await cleanupItemStock(P);
}

const auth = () => ({ Authorization: `Bearer ${token}` });
const cleanTrash = () => app.request("/api/app/item/rm/trash", { method: "DELETE", headers: auth() });
const permanent = (id: string) => app.request(`/api/app/item/rm/${id}/permanent`, { method: "DELETE", headers: auth() });

// One live RM item with one movement of GOOD 1 at the Warehouse, then moved to Trash.
async function trashedWithStock(sku: string): Promise<string> {
    const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: WAREHOUSE }, select: { id: true } });
    const item = await newItem("RM", sku, `IDG ${sku}`);
    await postStock(warehouse.id, [{ itemId: item, itemType: "RM", delta: 1 }]);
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

// S7c1 (item-stock data.md → Delete strategy S7c1, SOP decisions row 47): the soft Trash refuses an item that an open ITEM
// transfer names, or that has reserved_qty > 0. Transfer history counts as stock history for the permanent delete.
describe("item stock delete guard: transfers (S7c1, BR19, BR31)", () => {
    const MAKER = actorOf("eeeeeeee-0000-0000-0000-0000000000e1", "idg-maker@test.local");
    let fx: TransferFixture;
    let rmToken = "";
    const soft = (id: string) => app.request(`/api/app/item/rm/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${rmToken}` } });
    const draftOf = (itemId: string, qty: number) => transfers.create({
        entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
        items: [{ item_id: itemId, qty }], idempotency_key: crypto.randomUUID(),
    }, MAKER);
    const deletedAt = async (id: string) => (await prisma.item.findUniqueOrThrow({ where: { id }, select: { deleted_at: true } })).deleted_at;

    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key. The transfer fixture cleanup (outside this folder)
    // deletes the items, so the rows go first.
    const cleanupTransferFixtures = async (): Promise<void> => {
        await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: TRF_PREFIX } } } });
        await cleanupTransferFixturesBase();
    };

    beforeEach(async () => {
        await cleanupTransferFixtures();
        fx = await seedTransferFixture();
        rmToken = await tokenWith(["item:rm:read", "item:rm:delete"]);
    });
    afterAll(cleanupTransferFixtures);

    test("soft Trash of an item in an open ITEM transfer answers 409 ITEM_HAS_ACTIVE_TRANSFER and keeps the item live", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await draftOf(fx.itemRm.id, 4);

        const response = await soft(fx.itemRm.id);

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "ITEM_HAS_ACTIVE_TRANSFER" });
        expect(await deletedAt(fx.itemRm.id)).toBeNull();
    });

    test("soft Trash is allowed after the transfer is cancelled (it released its reservation)", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const draft = await draftOf(fx.itemRm.id, 4);
        await transfers.cancel(draft.slug, { reason: "Batal", expected_version: draft.version, idempotency_key: crypto.randomUUID() }, MAKER);

        const response = await soft(fx.itemRm.id);

        expect(response.status).toBe(200);
        expect(await deletedAt(fx.itemRm.id)).not.toBeNull();
    });

    test("soft Trash of an item with reserved_qty > 0 and no transfer answers 409 ITEM_HAS_ACTIVE_TRANSFER", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await prisma.$executeRaw`UPDATE item_stock_balances SET reserved_qty = 2 WHERE item_id = ${fx.itemRm.id} AND warehouse_id = ${fx.source.id}`;

        const response = await soft(fx.itemRm.id);

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "ITEM_HAS_ACTIVE_TRANSFER" });
        expect(await deletedAt(fx.itemRm.id)).toBeNull();
    });

    test("soft Trash of an item with stock but no reservation and no transfer is allowed", async () => {
        await seedItemStock(fx.itemRm2, "RM", fx.source.id, 5);

        const response = await soft(fx.itemRm2.id);

        expect(response.status).toBe(200);
    });

    // The transfer line is the only history of the item: balance and movement rows are removed by hand.
    async function trashedWithTransferHistoryOnly(): Promise<string> {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const draft = await draftOf(fx.itemRm.id, 4);
        await transfers.cancel(draft.slug, { reason: "Batal", expected_version: draft.version, idempotency_key: crypto.randomUUID() }, MAKER);
        await prisma.itemStockMovement.deleteMany({ where: { item_id: fx.itemRm.id } });
        await prisma.itemStockBalance.deleteMany({ where: { item_id: fx.itemRm.id } });
        await trashItem(fx.itemRm.id);
        return fx.itemRm.id;
    }

    test("a permanent delete of an item with transfer history answers 409 ITEM_HAS_STOCK and keeps the item and its line", async () => {
        const item = await trashedWithTransferHistoryOnly();

        const response = await permanent(item);

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "ITEM_HAS_STOCK" });
        expect(await prisma.item.count({ where: { id: item } })).toBe(1);
        expect(await prisma.stockTransferItem.count({ where: { item_id: item } })).toBe(1);
    });

    test("Clean Trash skips an item with transfer history, counts it, and does not fail on the Restrict key", async () => {
        const item = await trashedWithTransferHistoryOnly();

        const response = await cleanTrash();

        expect(response.status).toBe(200);
        expect(((await response.json()) as { data: { count: number; skipped: number } }).data).toMatchObject({ skipped: 1 });
        expect(await prisma.item.count({ where: { id: item } })).toBe(1);
    });
});

describe("item stock delete guard: opnames (S7c2, flow.md → Guards 1 to 3)", () => {
    let rmToken = "";
    let warehouseId = "";
    const soft = (id: string) => app.request(`/api/app/item/rm/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${rmToken}` } });
    const deletedAt = async (id: string) => (await prisma.item.findUniqueOrThrow({ where: { id }, select: { deleted_at: true } })).deleted_at;
    const lineOf = (itemId: string, status: "COUNTING" | "COUNTED" | "WAITING_APPROVAL" | "POSTED" | "CANCELLED") =>
        createItemOpnameRow({ warehouseId, pjId: TEST_SUPERADMIN_ID, status, lines: [{ itemId, itemType: "RM", systemQty: 0 }] });

    beforeEach(async () => {
        rmToken = await tokenWith(["item:rm:read", "item:rm:delete"]);
        warehouseId = (await prisma.warehouse.findUniqueOrThrow({ where: { slug: WAREHOUSE }, select: { id: true } })).id;
    });

    test.each(["COUNTING", "COUNTED", "WAITING_APPROVAL"] as const)("soft Trash of an item on a line of a %s ITEM opname answers 409 ITEM_HAS_ACTIVE_OPNAME and keeps the item live", async (status) => {
        const item = await newItem("RM", "idg-o-01", "IDG O 01");
        await lineOf(item, status);

        const response = await soft(item);

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "ITEM_HAS_ACTIVE_OPNAME", message: "Item masih dipakai stock opname yang belum selesai" });
        expect(await deletedAt(item)).toBeNull();
    });

    test("soft Trash on the RM route with an FG id answers 404, not 409 ITEM_HAS_ACTIVE_OPNAME, and keeps the FG item live (be r1 B3-F1, S05)", async () => {
        const fgItem = await newItem("FG", "idg-o-fg", "IDG O FG");
        await createItemOpnameRow({ warehouseId, pjId: TEST_SUPERADMIN_ID, status: "COUNTING", lines: [{ itemId: fgItem, itemType: "FG", systemQty: 0 }] });

        const response = await soft(fgItem);

        expect(response.status).toBe(404);
        expect(await deletedAt(fgItem)).toBeNull();
    });

    test("soft Trash of an RM item that is already in Trash keeps answering 409 CONFLICT, not 404", async () => {
        const item = await newItem("RM", "idg-o-trashed", "IDG O TRASHED");
        await trashItem(item);

        const response = await soft(item);

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "CONFLICT" });
    });

    test.each(["POSTED", "CANCELLED"] as const)("soft Trash is allowed when the only opname line belongs to a %s opname", async (status) => {
        const item = await newItem("RM", "idg-o-02", "IDG O 02");
        await lineOf(item, status);

        expect((await soft(item)).status).toBe(200);
        expect(await deletedAt(item)).not.toBeNull();
    });

    test("a permanent delete of an item with a line in a POSTED opname answers 409 ITEM_HAS_STOCK and keeps the item and its line", async () => {
        const item = await newItem("RM", "idg-o-03", "IDG O 03");
        await lineOf(item, "POSTED");
        await trashItem(item);

        const response = await permanent(item);

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "ITEM_HAS_STOCK" });
        expect(await prisma.item.count({ where: { id: item } })).toBe(1);
        expect(await prisma.stockOpnameItem.count({ where: { item_id: item } })).toBe(1);
    });

    test("Clean Trash skips an item with an opname line, counts it, and deletes the item without one", async () => {
        const withLine = await newItem("RM", "idg-o-04", "IDG O 04");
        const free = await newItem("RM", "idg-o-05", "IDG O 05");
        await lineOf(withLine, "CANCELLED");
        await trashItem(withLine);
        await trashItem(free);

        const response = await cleanTrash();

        expect(response.status).toBe(200);
        expect(((await response.json()) as { data: unknown }).data).toEqual({ count: 1, skipped: 1 });
        expect(await prisma.item.count({ where: { id: withLine } })).toBe(1);
        expect(await prisma.item.count({ where: { id: free } })).toBe(0);
        expect(await prisma.stockOpnameItem.count({ where: { item_id: withLine } })).toBe(1);
    });

    test("the retention job skips an item with an opname line and archives the item without one", async () => {
        const withLine = await newItem("RM", "idg-o-06", "IDG O 06");
        const free = await newItem("RM", "idg-o-07", "IDG O 07");
        await lineOf(withLine, "POSTED");
        await trashItem(withLine);
        await trashItem(free);

        await archiveTrashedItems(new Date(Date.now() + 100 * 86_400_000));

        expect(await prisma.item.count({ where: { id: withLine } })).toBe(1);
        expect(await prisma.item.count({ where: { id: free } })).toBe(0);
        expect(await prisma.stockOpnameItem.count({ where: { item_id: withLine } })).toBe(1);
    });
});

// S7e (BR19, ADR 0027): an outlet return line and a disposal line are item stock history, like a transfer line.
describe("item stock delete guard: outlet return and disposal lines (S7e, BR19)", () => {
    // A receipt or a disposal of one FG item, with one line. The item then goes to Trash with no stock row.
    async function trashedWithOutletReturnLine(sku: string): Promise<string> {
        const warehouseId = await newWarehouse({ slug: `${P}fgw`, name: "IDG FG", types: ["FINISH_GOODS"] });
        const outlet = await prisma.outlet.create({ data: { slug: `${P}out`, code: `${P}out`, name: "IDG Outlet" } });
        const item = await newItem("FG", sku, `IDG ${sku}`);
        const receipt = await prisma.itemStockOutletReturn.create({
            data: {
                slug: `${P}rcp-${sku}`,
                document_number: `IDG-RCP-${sku}`,
                warehouse_id: warehouseId,
                outlet_id: outlet.id,
                occurred_on: new Date("2026-12-01T00:00:00.000Z"),
                reason: "Uji hapus item",
                posting_group_id: randomUUID(),
                idempotency_scope: "item-delete-guard-test",
                idempotency_key: randomUUID(),
                request_hash: "0".repeat(64),
                created_by: ACTOR_EMAIL,
            },
        });
        await prisma.itemStockOutletReturnLine.create({ data: { outlet_return_id: receipt.id, item_id: item, item_type: "FG", qty: 1 } });
        await trashItem(item);
        return item;
    }

    async function trashedWithDisposalLine(sku: string): Promise<string> {
        const warehouseId = await newWarehouse({ slug: `${P}fgw`, name: "IDG FG", types: ["FINISH_GOODS"] });
        const item = await newItem("FG", sku, `IDG ${sku}`);
        const disposal = await prisma.itemStockDisposal.create({
            data: {
                slug: `${P}dsp-${sku}`,
                document_number: `IDG-DSP-${sku}`,
                warehouse_id: warehouseId,
                occurred_on: new Date("2026-12-01T00:00:00.000Z"),
                reason: "Uji hapus item",
                idempotency_scope: "item-delete-guard-test",
                idempotency_key: randomUUID(),
                request_hash: "0".repeat(64),
                created_by: ACTOR_EMAIL,
            },
        });
        await prisma.itemStockDisposalLine.create({ data: { disposal_id: disposal.id, item_id: item, item_type: "FG", qty: 1 } });
        await trashItem(item);
        return item;
    }

    test("a permanent delete of an FG item with an outlet return line answers ITEM_HAS_STOCK and keeps the item", async () => {
        const item = await trashedWithOutletReturnLine("idg-rcp-01");

        await expect(deleteTrashedItem("FG", item)).rejects.toMatchObject({ code: "ITEM_HAS_STOCK" });
        expect(await prisma.item.count({ where: { id: item } })).toBe(1);
    });

    test("a permanent delete of an FG item with a disposal line answers ITEM_HAS_STOCK and keeps the item", async () => {
        const item = await trashedWithDisposalLine("idg-dsp-01");

        await expect(deleteTrashedItem("FG", item)).rejects.toMatchObject({ code: "ITEM_HAS_STOCK" });
        expect(await prisma.item.count({ where: { id: item } })).toBe(1);
    });

    test("Clean Trash of FG keeps an item with a disposal line and counts it as stock history", async () => {
        const item = await trashedWithDisposalLine("idg-dsp-02");

        const result = await cleanItemTrash("FG");

        expect(result.skips.stock).toBeGreaterThanOrEqual(1);
        expect(await prisma.item.count({ where: { id: item } })).toBe(1);
    });
});
