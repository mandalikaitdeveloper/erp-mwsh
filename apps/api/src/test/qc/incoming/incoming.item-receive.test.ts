import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
    QC_INCOMING_RECEIVE_PAYLOAD_FIELD,
    ResponseQCIncomingSchema,
    type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { itemBalance } from "../../fixtures/transfer.js";
import { seedOrderedPo } from "../../purchase/receipt/receipt.fixtures.js";
import { cleanupTracking, seedItemTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupShipping } from "../../purchase/tracking/tracking.shipping.fixture.js";
import { addFgLine, cleanupQcItemFixture, clearMainWarehouse, seedMainWarehouses, shipItemPo, type MainWarehouses } from "../qc-item.fixture.js";
import { seedOldRowIncoming } from "../qc-old-row.fixture.js";
import { cleanupQcIncoming, fakeS3Storage, jakartaDate } from "./incoming.fixture.js";

// S4-2b T10, ported (back-merge T6f): `Terima Fisik` of an item incoming posts HOLD at the QC Warehouse Q in the item ledger (AC6), one posting group per row
// (BR14, BR32), in the item unit (BR9, BR15), at the posting time (BR31). The receive correction posts the opposite entry.
// Every case goes through the route (L558). AC13, AC35 (detail part), AC38, AC39, AC40, AC41, AC47 (second clause), BR3, BR15,
// and the held-lock race of the receive against an item row lock (L381, N10).
// bun test --serial src/test/qc/incoming/incoming.item-receive.test.ts
const BASE = "/api/app/qc/incoming";
const ROLL_LINE = { unit: "ROLL", ratio: 500, item_unit: "PCS" };

fakeS3Storage();

let token = "";
let warehouses: MainWarehouses;
beforeAll(async () => {
    const perms = getAllPermissions().map((permission) => permission.key);
    token = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", is_system: true, email: "superadmin@test.local", perms });
});

/** `cleanupTracking` removes the item stock rows after the receipts that link them (Restrict), then the tracking fixtures. */
const cleanupAll = async () => {
    // The QC rows of every PO go first (an old-row incoming of the BR3 case is not in the tracking registry).
    await cleanupQcIncoming();
    await cleanupTracking();
    await cleanupShipping();
    await cleanupQcItemFixture();
    await ensureQcWarehouse();
};
beforeEach(async () => {
    await cleanupAll();
    warehouses = await seedMainWarehouses();
});
afterEach(cleanupAll);

type Body = { success: boolean; code?: string; message?: string; data?: ResponseQCIncomingDTO & Record<string, unknown>; details?: Array<{ path: Array<string | number>; message: string }> };
const json = async (response: Response): Promise<Body> => (await response.json()) as Body;

type Row = { po_item_slug: string; received_qty: number; supplier_batch?: string; destination_warehouse_slug?: string };
type Scenario = Awaited<ReturnType<typeof seed>>;

/** An item PO of SHR-10 (RM, ROLL × 500 = PCS) and, with `fg`, KTP-GOR (FG, PCS), shipped to W1: the incoming waits at Q. */
const seed = async (input: { rollQty?: number; shipRoll?: number; fg?: number } = {}) => {
    const po = await seedItemTrackingPo({ quantities: [input.rollQty ?? 3], lines: [ROLL_LINE] });
    const fgLine = input.fg === undefined ? null : await addFgLine(po, input.fg);
    const items = [
        { po_item_slug: po.po_item_slugs[0]!, quantity: input.shipRoll ?? input.rollQty ?? 3 },
        ...(fgLine ? [{ po_item_slug: fgLine.po_item_slug, quantity: input.fg! }] : []),
    ];
    const { incoming } = await shipItemPo(po, { destination: warehouses.w1.slug, items });
    return { po, fgLine, incoming, shrId: po.item_ids[0]!, ktpId: fgLine?.item_id ?? null };
};

const versionsOf = async (s: Scenario) => ({
    incoming: (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: s.incoming.id }, select: { version: true } })).version,
    po: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: s.po.po_id }, select: { version: true } })).version,
});

const receiveRoute = async (s: Scenario, rows: Row[], extra: { received_on?: string; delivery_note_date?: string; key?: string } = {}) => {
    const { incoming, po } = await versionsOf(s);
    const payload = {
        expected_version: incoming, expected_po_version: po, idempotency_key: extra.key ?? crypto.randomUUID(),
        received_on: extra.received_on ?? jakartaDate(), delivery_note_number: "SJ-ITEM-1", delivery_note_date: extra.delivery_note_date ?? jakartaDate(), items: rows,
    };
    const form = new FormData();
    form.set(QC_INCOMING_RECEIVE_PAYLOAD_FIELD, JSON.stringify(payload));
    const response = await app.request(`${BASE}/${s.incoming.slug}/receive`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
    return { response, body: await json(response) };
};

const correctRoute = async (s: Scenario, lotSlug: string) => {
    const { incoming, po } = await versionsOf(s);
    const response = await app.request(`${BASE}/${s.incoming.slug}/corrections`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({
            expected_version: incoming, expected_po_version: po, idempotency_key: crypto.randomUUID(),
            correction_kind: "RECEIVE", source_event_slug: lotSlug, reason: "Salah terima",
        }),
    });
    return { response, body: await json(response) };
};

const detailRoute = async (slug: string) => {
    const response = await app.request(`${BASE}/${slug}`, { headers: { Authorization: `Bearer ${token}` } });
    return { response, body: await json(response) };
};

const movementsOf = (itemId: string) => prisma.itemStockMovement.findMany({ where: { item_id: itemId }, orderBy: { id: "asc" } });
const nothingPosted = async (s: Scenario) => {
    expect(await prisma.itemStockMovement.count({ where: { item_id: { in: [s.shrId, ...(s.ktpId ? [s.ktpId] : [])] } } })).toBe(0);
    expect(await prisma.purchaseReceipt.count({ where: { po_id: s.po.po_id } })).toBe(0);
    expect(await prisma.qCLot.count({ where: { incoming_id: s.incoming.id } })).toBe(0);
    expect((await prisma.qCIncoming.findUniqueOrThrow({ where: { id: s.incoming.id }, select: { status: true } })).status).toBe("AWAITING_RECEIPT");
};

describe("AC13, AC6: Terima Fisik posts HOLD of the item at Q in the item unit", () => {
    test("3 ROLL of SHR-10 → HOLD at Q +1,500 PCS, W1 unchanged, one movement linked on the receipt item", async () => {
        const s = await seed();

        const { response, body } = await receiveRoute(s, [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }]);

        expect(response.status).toBe(201);
        expect(ResponseQCIncomingSchema.safeParse(body.data).success).toBe(true);
        expect(await itemBalance(s.shrId, warehouses.qc.id, "HOLD")).toMatchObject({ qty: 1500 });
        expect((await itemBalance(s.shrId, warehouses.qc.id, "GOOD")).qty).toBe(0);
        expect((await itemBalance(s.shrId, warehouses.w1.id, "GOOD")).qty).toBe(0);
        const movements = await movementsOf(s.shrId);
        expect(movements).toHaveLength(1);
        expect(movements[0]).toMatchObject({ warehouse_id: warehouses.qc.id, stock_condition: "HOLD", item_type: "RM" });
        expect(Number(movements[0]!.qty)).toBe(1500);
        const receiptItem = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { po_id: s.po.po_id, type: "RECEIPT" } });
        expect(receiptItem.item_stock_movement_id).toBe(movements[0]!.id);
        expect(receiptItem.stock_movement_id).toBeNull();
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming_id: s.incoming.id } });
        expect(lot).toMatchObject({ item_id: s.shrId, rm_id: null, destination_warehouse_id: warehouses.w1.id });
        expect(Number(lot.received_qty)).toBe(3);
        expect(Number(lot.hold_qty)).toBe(3);
    });
});

describe("AC39 and BR32: one movement and one posting group per row", () => {
    test("two rows of one item (3 ROLL and 0.4 ROLL) → two movements +1,500 and +200", async () => {
        const s = await seed({ rollQty: 4, shipRoll: 3.4 });
        const slug = s.po.po_item_slugs[0]!;

        const { response } = await receiveRoute(s, [{ po_item_slug: slug, received_qty: 3, supplier_batch: "X" }, { po_item_slug: slug, received_qty: 0.4, supplier_batch: "Y" }]);

        expect(response.status).toBe(201);
        const movements = await movementsOf(s.shrId);
        expect(movements.map((row) => Number(row.qty))).toEqual([1500, 200]);
        expect(new Set(movements.map((row) => row.posting_group_id)).size).toBe(2);
        expect((await itemBalance(s.shrId, warehouses.qc.id, "HOLD")).qty).toBe(1700);
        const links = (await prisma.purchaseReceiptItem.findMany({ where: { po_id: s.po.po_id }, select: { item_stock_movement_id: true } })).map((row) => row.item_stock_movement_id);
        expect(links.sort()).toEqual(movements.map((row) => row.id).sort());
    });

    test("two supplier batches (2 ROLL and 1 ROLL) → two movements +1,000 and +500", async () => {
        const s = await seed();
        const slug = s.po.po_item_slugs[0]!;

        const { response } = await receiveRoute(s, [{ po_item_slug: slug, received_qty: 2, supplier_batch: "A" }, { po_item_slug: slug, received_qty: 1, supplier_batch: "B" }]);

        expect(response.status).toBe(201);
        expect((await movementsOf(s.shrId)).map((row) => Number(row.qty))).toEqual([1000, 500]);
        expect(await prisma.qCLot.count({ where: { incoming_id: s.incoming.id } })).toBe(2);
    });
});

describe("AC38 and BR31: Tanggal Terima is kept, the movement is at the request time", () => {
    test("a past date stays on the receipt and the incoming; the movement time is now", async () => {
        const s = await seed();
        const day = jakartaDate(-2);
        await prisma.purchaseTrackingShipment.updateMany({ where: { po_id: s.po.po_id }, data: { shipped_on: new Date(`${jakartaDate(-4)}T00:00:00.000Z`) } });

        const { response } = await receiveRoute(s, [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }], { received_on: day, delivery_note_date: jakartaDate(-3) });

        expect(response.status).toBe(201);
        const receipt = await prisma.purchaseReceipt.findFirstOrThrow({ where: { po_id: s.po.po_id, type: "RECEIPT" } });
        expect(receipt.receipt_date.toISOString().slice(0, 10)).toBe(day);
        expect((await prisma.qCIncoming.findUniqueOrThrow({ where: { id: s.incoming.id } })).received_on?.toISOString().slice(0, 10)).toBe(day);
        const [movement] = await movementsOf(s.shrId);
        expect(Date.now() - movement!.created_at.getTime()).toBeLessThan(60_000);
    });

    test("a future date answers 400 STOCK_DATE_INVALID and nothing posts", async () => {
        const s = await seed();

        const { response, body } = await receiveRoute(s, [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }], { received_on: jakartaDate(1) });

        expect(response.status).toBe(400);
        expect(body.code).toBe("STOCK_DATE_INVALID");
        await nothingPosted(s);
    });
});

describe("AC40 and BR36: an FG item posts at Q and keeps the lot destination", () => {
    test("KTP-GOR 100 PCS → FG item stock at Q +100, lot destination W1", async () => {
        const s = await seed({ fg: 100 });

        const { response } = await receiveRoute(s, [{ po_item_slug: s.fgLine!.po_item_slug, received_qty: 100 }]);

        expect(response.status).toBe(201);
        expect(await itemBalance(s.ktpId!, warehouses.qc.id, "HOLD")).toMatchObject({ qty: 100 });
        expect((await itemBalance(s.ktpId!, warehouses.w1.id, "GOOD")).qty).toBe(0);
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming_id: s.incoming.id } });
        expect(lot).toMatchObject({ item_id: s.ktpId, item_type: "FG", destination_warehouse_id: warehouses.w1.id });
    });
});

describe("AC41 and BR13: a destination change takes the main holder of an allowed type", () => {
    test("a change to F1 passes for the FG item and stores F1 on the lot and the row", async () => {
        const s = await seed({ fg: 100 });

        const { response } = await receiveRoute(s, [{ po_item_slug: s.fgLine!.po_item_slug, received_qty: 100, destination_warehouse_slug: warehouses.f1.slug }]);

        expect(response.status).toBe(201);
        expect((await prisma.qCLot.findFirstOrThrow({ where: { incoming_id: s.incoming.id } })).destination_warehouse_id).toBe(warehouses.f1.id);
        const row = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming_id: s.incoming.id, item_id: s.ktpId } });
        expect(row).toMatchObject({ destination_warehouse_id: warehouses.f1.id, destination_kind: "FG" });
        expect(await itemBalance(s.ktpId!, warehouses.qc.id, "HOLD")).toMatchObject({ qty: 100 });
    });

    test.each([
        ["an RM item to the main FG Warehouse F1", "shr", "f1"],
        ["an RM item to a Warehouse that is not main (W2)", "shr", "w2"],
        ["an FG item to a Warehouse that is not main (F2)", "ktp", "f2"],
    ] as const)("%s answers 422 QC_DESTINATION_NOT_ALLOWED and nothing posts", async (_label, which, target) => {
        const s = await seed({ fg: 100 });
        const slug = which === "shr" ? s.po.po_item_slugs[0]! : s.fgLine!.po_item_slug;

        const { response, body } = await receiveRoute(s, [{ po_item_slug: slug, received_qty: which === "shr" ? 3 : 100, destination_warehouse_slug: warehouses[target].slug }]);

        expect(response.status).toBe(422);
        expect(body.code).toBe("QC_DESTINATION_NOT_ALLOWED");
        expect(body.details?.[0]?.path).toEqual(["items", 0, "destination_warehouse_slug"]);
        await nothingPosted(s);
    });

    test("no main FG Warehouse and no change: the receive passes at Q", async () => {
        const s = await seed({ fg: 100 });
        await clearMainWarehouse("FINISH_GOODS");

        const { response } = await receiveRoute(s, [{ po_item_slug: s.fgLine!.po_item_slug, received_qty: 100 }]);

        expect(response.status).toBe(201);
        expect(await itemBalance(s.ktpId!, warehouses.qc.id, "HOLD")).toMatchObject({ qty: 100 });
    });

    test("a change to F1 without a holder answers 422, never 409 WAREHOUSE_MAIN_NOT_SET", async () => {
        const s = await seed({ fg: 100 });
        await clearMainWarehouse("FINISH_GOODS");

        const { response, body } = await receiveRoute(s, [{ po_item_slug: s.fgLine!.po_item_slug, received_qty: 100, destination_warehouse_slug: warehouses.f1.slug }]);

        expect(response.status).toBe(422);
        expect(body.code).toBe("QC_DESTINATION_NOT_ALLOWED");
        await nothingPosted(s);
    });

    test("a row without a change keeps its stored destination after the main mark moved (BR44)", async () => {
        const s = await seed();
        await prisma.warehouse.updateMany({ where: { id: warehouses.w1.id }, data: { main_kind: null } });
        await prisma.warehouse.update({ where: { id: warehouses.w2.id }, data: { main_kind: "RAW_MATERIAL" } });

        const { response } = await receiveRoute(s, [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }]);

        expect(response.status).toBe(201);
        expect((await prisma.qCLot.findFirstOrThrow({ where: { incoming_id: s.incoming.id } })).destination_warehouse_id).toBe(warehouses.w1.id);
        await prisma.warehouse.update({ where: { id: warehouses.w2.id }, data: { main_kind: null } });
    });
});

describe("AC47 second clause: Q in Trash", () => {
    test("Terima Fisik is refused with 400 STOCK_LOCATION_INVALID and nothing posts", async () => {
        const s = await seed();
        await prisma.warehouse.update({ where: { id: warehouses.qc.id }, data: { deleted_at: new Date() } });

        const { response, body } = await receiveRoute(s, [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }]);

        expect(response.status).toBe(400);
        expect(body.code).toBe("STOCK_LOCATION_INVALID");
        await nothingPosted(s);
    });
});

describe("BR15 on the receive", () => {
    test("an FG quantity of 10.5 PCS answers 422 QC_ITEM_UNIT_QTY_INVALID and nothing posts", async () => {
        const s = await seed({ fg: 100 });

        const { response, body } = await receiveRoute(s, [{ po_item_slug: s.fgLine!.po_item_slug, received_qty: 10.5 }]);

        expect(response.status).toBe(422);
        expect(body.code).toBe("QC_ITEM_UNIT_QTY_INVALID");
        await nothingPosted(s);
    });
});

describe("Receive correction", () => {
    test("posts the opposite entry in its own posting group and links the reversal receipt item", async () => {
        const s = await seed();
        const received = await receiveRoute(s, [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }]);
        const lotSlug = received.body.data!.items![0]!.lots[0]!.slug;

        const { response } = await correctRoute(s, lotSlug);

        expect(response.status).toBe(201);
        expect((await itemBalance(s.shrId, warehouses.qc.id, "HOLD")).qty).toBe(0);
        const movements = await movementsOf(s.shrId);
        // `qty` is the absolute quantity of a movement; the signed change is after minus before.
        expect(movements.map((row) => Number(row.qty_after) - Number(row.qty_before))).toEqual([1500, -1500]);
        expect(new Set(movements.map((row) => row.posting_group_id)).size).toBe(2);
        const reversal = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { po_id: s.po.po_id, type: "REVERSAL" } });
        expect(reversal.item_stock_movement_id).toBe(movements[1]!.id);
        const correction = await prisma.qCIncomingCorrection.findFirstOrThrow({ where: { incoming_id: s.incoming.id } });
        expect(correction.posting_group_id).toBe(movements[1]!.posting_group_id);
    });
});

describe("AC35 detail part and BR3", () => {
    test("the lot row carries the item identity and no RM or FG field", async () => {
        const s = await seed();
        await receiveRoute(s, [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }]);

        const { response, body } = await detailRoute(s.incoming.slug);

        expect(response.status).toBe(200);
        const item = body.data!.items![0]! as Record<string, unknown> & { lots: Array<Record<string, unknown>> };
        const lot = item.lots[0]!;
        // R1 and the main shape: the incoming item row carries the item identity; a lot row of the detail reads it from its item row.
        expect(item.item).toMatchObject({ sku: expect.any(String), type: "RM" });
        expect(item.unit).toMatchObject({ name: "ROLL" });
        expect(item.item_unit_ratio).toEqual({ n: "500", d: "1" });
        expect(item.item_unit).toMatchObject({ name: "PCS" });
        expect(item.item_unit_qty).toBe(1500);
        for (const row of [item, lot]) {
            for (const key of ["rm", "rm_code", "uom", "paired_fg", "fg"]) expect(key in row).toBe(false);
        }
        const { sku } = await prisma.item.findUniqueOrThrow({ where: { id: s.shrId }, select: { sku: true } });
        expect(item.item).toMatchObject({ id: s.shrId, sku });
    });

    test("an old-row incoming is absent from the list and its detail answers 404", async () => {
        const old = await seedOrderedPo({ version: 1, ordered_quantities: [10] });
        const row = await seedOldRowIncoming(old);
        const s = await seed();

        const list = await app.request(`${BASE}?take=100`, { headers: { Authorization: `Bearer ${token}` } });
        const listed = ((await json(list)).data as unknown as { items: Array<{ slug: string }> }).items.map((entry) => entry.slug);
        const { response } = await detailRoute(row.incoming_slug);

        expect(list.status).toBe(200);
        expect(listed).toContain(s.incoming.slug);
        expect(listed).not.toContain(row.incoming_slug);
        expect(response.status).toBe(404);
    });
});

describe("Held-lock race (L381, N10, BR30)", () => {
    test("Terima Fisik waits on the item row lock of an item Trash move and posts after it", async () => {
        const s = await seed();
        const hold = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM items WHERE id = ${s.shrId} FOR UPDATE`; });
        let settled = false;
        const racing = receiveRoute(s, [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }]).then((result) => { settled = true; return result; });

        await waitForLockWaiters(1);
        await Bun.sleep(50);
        expect(settled).toBe(false);
        expect(await prisma.itemStockMovement.count({ where: { item_id: s.shrId } })).toBe(0);
        await hold.release();
        const { response } = await racing;

        expect(response.status).toBe(201);
        expect((await itemBalance(s.shrId, warehouses.qc.id, "HOLD")).qty).toBe(1500);
    });
});
