import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { adjust } from "../../../../modules/application/warehouse/stock/outlet/outlet.service.js";
import { postStockDocument } from "../../../../modules/integration/stock-document/stock-document.service.js";
import {
    FIXED_NOW, ISD, cleanupStockDocumentFixture, cleanupStockDocumentRows, createStockDocumentFixture, stockDocument, stockLine,
    type IsdFixture,
} from "../../../integration/stock-document/stock-document.fixture.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { newItem } from "../stock.fixture.js";
import { postOutletStock } from "./outlet.fixture.js";

// Isolation of the old stock from the outlet item stock (README BR87, BR21, AC163; AB36 side), after S11 (BR18, plan N3). An integration
// stock document now posts to the item ledger at the outlet, so it changes the item rows of its keys and writes no old `fg_stocks` or
// `stock_movements` row. An ERP outlet adjust (at an outlet without a client) leaves the old rows alone. Each side is read from its own
// tables, so a write that crosses over fails the test.

const ITEM_PREFIX = "iis-";
const ACTOR = { id: TEST_STAFF_ID, email: "outlet-isolation@test.local" };

let fx: IsdFixture;
let itemId: string;

// Outlet item stock rows first (Restrict FKs, L290): the fixture cleanup deletes the outlet itself.
async function cleanItemStock(): Promise<void> {
    const owned = { OR: [{ item: { sku: { startsWith: ITEM_PREFIX } } }, { outlet: { slug: { startsWith: "isd-" } } }] };
    await prisma.itemStockMovement.deleteMany({ where: owned });
    await prisma.itemStockBalance.deleteMany({ where: owned });
    await prisma.item.deleteMany({ where: { sku: { startsWith: ITEM_PREFIX } } });
}

beforeAll(async () => {
    await cleanItemStock();
    await cleanupStockDocumentFixture();
    fx = await createStockDocumentFixture();
});

beforeEach(async () => {
    setSystemTime(FIXED_NOW);
    await cleanupStockDocumentRows();
    await cleanItemStock();
    itemId = await newItem("FG", `${ITEM_PREFIX}gor-30`, "IIS GOR 30");
    // OTL-TP of AC163: the outlet already holds item stock before the document posts.
    await postOutletStock(fx.outletId, [{ itemId, delta: 5 }, { itemId, condition: "RETURN", delta: 2 }]);
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    setSystemTime();
    await cleanupStockDocumentRows();
    await cleanItemStock();
    await cleanupStockDocumentFixture();
});

// The item stock of the outlet as one comparable value: every balance row and the number of movements.
async function itemStockOfOutlet() {
    const balances = await prisma.itemStockBalance.findMany({
        where: { outlet_id: fx.outletId },
        orderBy: [{ item_id: "asc" }, { stock_condition: "asc" }],
        select: { item_id: true, stock_condition: true, qty: true, reserved_qty: true },
    });
    const movements = await prisma.itemStockMovement.count({ where: { outlet_id: fx.outletId } });
    return { balances: balances.map((row) => ({ ...row, qty: Number(row.qty), reserved_qty: Number(row.reserved_qty) })), movements };
}

const oldRows = (locationId: string) => prisma.fGStock.count({ where: { location_id: locationId } });
const oldMovements = (locationId: string) => prisma.stockMovement.count({ where: { location_id: locationId } });

describe("S11 (BR18, AC163): an integration stock document changes the item ledger row and no old row", () => {
    test("a sale of 1 posts GOOD 5 → 4 in the item ledger, leaves RETURN 2, and writes no old fg_stocks or stock_movements row", async () => {
        const before = await itemStockOfOutlet();
        expect(before.balances).toEqual([
            { item_id: itemId, stock_condition: "GOOD", qty: 5, reserved_qty: 0 },
            { item_id: itemId, stock_condition: "RETURN", qty: 2, reserved_qty: 0 },
        ]);
        const line = stockLine(`${ITEM_PREFIX}gor-30`, -1);

        const result = await postStockDocument(fx.client, stockDocument({ lines: [line] }));

        expect(result.status).toBe("applied");
        const after = await itemStockOfOutlet();
        expect(after.balances).toEqual([
            { item_id: itemId, stock_condition: "GOOD", qty: 4, reserved_qty: 0 },
            { item_id: itemId, stock_condition: "RETURN", qty: 2, reserved_qty: 0 },
        ]);
        expect(after.movements).toBe(before.movements + 1);
        const movement = await prisma.itemStockMovement.findFirstOrThrow({ where: { idempotency_key: line.movement_id.toLowerCase() } });
        expect(movement).toMatchObject({ item_id: itemId, outlet_id: fx.outletId, stock_condition: "GOOD", movement_type: "OUT", actor: `integration:${fx.client.code}` });
        expect(Number(movement.qty_before)).toBe(5);
        expect(await oldRows(fx.outletId)).toBe(0);
        expect(await oldMovements(fx.outletId)).toBe(0);
    });

    test("a refund line posts RETURN 2 → 3 and a document with a zero line changes no other item row at any outlet", async () => {
        const total = () => prisma.itemStockBalance.count({ where: { outlet_id: { not: null } } });
        const countBefore = await total();

        await postStockDocument(fx.client, stockDocument({
            kind: "refund", lines: [stockLine(`${ITEM_PREFIX}gor-30`, 1), stockLine(`${ITEM_PREFIX}gor-30`, 0)],
        }));

        expect(await total()).toBe(countBefore);
        const after = await itemStockOfOutlet();
        expect(after.balances.map((row) => [row.stock_condition, row.qty])).toEqual([["GOOD", 5], ["RETURN", 3]]);
        expect(await oldRows(fx.outletId)).toBe(0);
    });
});

describe("BR21, BR87: an outlet adjust leaves the old outlet stock alone", () => {
    // S11 (BR16): the fixture outlet is set on a client, so the ERP adjust is refused there. The adjust runs at a free outlet that has
    // the same item stock.
    test("an item stock adjust at a free outlet writes no old fg_stocks row and no old stock movement", async () => {
        const free = await prisma.outlet.create({ data: { slug: "isd-outlet-free", code: "ISD-OUT-F", name: "ISD Outlet Free" } });
        await postOutletStock(free.id, [{ itemId, delta: 5 }]);
        const rowsBefore = await oldRows(free.id);
        const movementsBefore = await oldMovements(free.id);

        const { data } = await adjust(
            { item_id: itemId, outlet_slug: "isd-outlet-free", qty: -2, reason: "Penjualan uji", idempotency_key: randomUUID() },
            ACTOR,
        );

        expect(data.movement).toMatchObject({ qty: 2, movement_type: "OUT" });
        expect(await oldRows(free.id)).toBe(rowsBefore);
        expect(await oldMovements(free.id)).toBe(movementsBefore);
    });

    test("S11 BR16: the same adjust at the outlet of the client answers 409", async () => {
        await expect(
            adjust({ item_id: itemId, outlet_slug: "isd-outlet", qty: -2, reason: "Penjualan uji", idempotency_key: randomUUID() }, ACTOR),
        ).rejects.toMatchObject({ statusCode: 409, code: "STOCK_LOCATION_INTEGRATION_MANAGED" });
        expect((await itemStockOfOutlet()).balances[0]!.qty).toBe(5);
    });
});
