import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { adjust } from "../../../../modules/application/warehouse/stock/outlet/outlet.service.js";
import { postStockDocument } from "../../../../modules/integration/stock-document/stock-document.service.js";
import {
    FIXED_NOW, ISD, cleanupStockDocumentFixture, cleanupStockDocumentRows, createStockDocumentFixture, goodQty, stockDocument, stockLine,
    type IsdFixture,
} from "../../../integration/stock-document/stock-document.fixture.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { newItem } from "../stock.fixture.js";
import { postOutletStock } from "./outlet.fixture.js";

// Isolation of outlet item stock from the integration stock documents (README BR87, BR21, AC163; AB36 side). An integration
// client posts only the old `fg_stocks` rows of an outlet. S7f outlet item stock stays in its own tables, and an outlet adjust
// leaves the old rows alone. Each side is read from its own tables, so a write that crosses over fails the test.

const ITEM_PREFIX = "iis-";
const ACTOR = { id: TEST_STAFF_ID, email: "outlet-isolation@test.local" };
const [FG1] = ISD.fg;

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

describe("AC163: an integration stock document changes only the old fg_stocks row", () => {
    test("a sale of 1 posts the old fg_stocks row and leaves GOOD 5 and RETURN 2 of the item stock at the outlet", async () => {
        const before = await itemStockOfOutlet();
        expect(before.balances).toEqual([
            { item_id: itemId, stock_condition: "GOOD", qty: 5, reserved_qty: 0 },
            { item_id: itemId, stock_condition: "RETURN", qty: 2, reserved_qty: 0 },
        ]);

        const result = await postStockDocument(fx.client, stockDocument({ lines: [stockLine(FG1, -1)] }));

        expect(result.status).toBe("applied");
        expect(await goodQty(fx.fgIds.get(FG1)!, fx.outletId, "2026-11")).toBe(-1);
        expect(await itemStockOfOutlet()).toEqual(before);
    });

    test("a document with several lines and a positive line changes no item stock row at any outlet", async () => {
        const total = () => prisma.itemStockBalance.count({ where: { outlet_id: { not: null } } });
        const countBefore = await total();
        const before = await itemStockOfOutlet();

        await postStockDocument(fx.client, stockDocument({ kind: "adjust", lines: [stockLine(FG1, 3), stockLine(ISD.fg[1], -2)] }));

        expect(await total()).toBe(countBefore);
        expect(await itemStockOfOutlet()).toEqual(before);
    });
});

describe("BR21, BR87: an outlet adjust leaves the old outlet stock alone", () => {
    // S11 (BR16): the fixture outlet is set on a client, so the ERP adjust is refused there. The adjust runs at a free outlet that has
    // the same item stock; T13 reworks this file for the item ledger of the document.
    test("an item stock adjust at a free outlet writes no old fg_stocks row and no old stock movement", async () => {
        const free = await prisma.outlet.create({ data: { slug: "isd-outlet-free", code: "ISD-OUT-F", name: "ISD Outlet Free" } });
        await postOutletStock(free.id, [{ itemId, delta: 5 }]);
        const oldRows = () => prisma.fGStock.count({ where: { location_id: free.id } });
        const oldMovements = () => prisma.stockMovement.count({ where: { location_id: free.id } });
        const rowsBefore = await oldRows();
        const movementsBefore = await oldMovements();

        const { data } = await adjust(
            { item_id: itemId, outlet_slug: "isd-outlet-free", qty: -2, reason: "Penjualan uji", idempotency_key: randomUUID() },
            ACTOR,
        );

        expect(data.movement).toMatchObject({ qty: 2, movement_type: "OUT" });
        expect(await oldRows()).toBe(rowsBefore);
        expect(await oldMovements()).toBe(movementsBefore);
        expect(await goodQty(fx.fgIds.get(FG1)!, free.id, "2026-11")).toBeNull();
    });

    test("S11 BR16: the same adjust at the outlet of the client answers 409", async () => {
        await expect(
            adjust({ item_id: itemId, outlet_slug: "isd-outlet", qty: -2, reason: "Penjualan uji", idempotency_key: randomUUID() }, ACTOR),
        ).rejects.toMatchObject({ statusCode: 409, code: "STOCK_LOCATION_INTEGRATION_MANAGED" });
    });
});
