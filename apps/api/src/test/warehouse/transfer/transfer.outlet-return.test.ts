import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { jakartaToday } from "../../../lib/outlet-safety-stock.js";
import { adjust, createCondition } from "../../../modules/application/warehouse/item-stock/outlet/outlet.service.js";
import { ResponseStockTransferSchema, type RequestStockTransferDTO, type ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { rawTransfers, transfers } from "../../fixtures/transfer-api.js";
import { MAKER, TRF_PREFIX, actorOf, cleanupTransferFixtures, itemBalance, newTransferItem, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { newOutlet, postOutletStock, setOutletReserved, type OutletFixture } from "../item-stock/outlet/outlet.fixture.js";
import { PERM, cleanupOpnames, cleanupRbacFixtures, createPerson, startItemOpname, type Person } from "../stock-opname/fixtures.js";

// S7f Retur: a transfer from an outlet to a Warehouse that supplies it (README BR78, BR79, BR82, BR85, BR86; AC149, AC150, AC151, AC152,
// AC160, AC161, AC162; transfer flow.md → S7f delta). The draft reserves RETURN at the outlet; Send goes from DRAFT to IN_TRANSIT with no
// prepare step and no send approval; the destination Warehouse receives with the S7c1 receipt, and the outlet confirms a return of a difference.
// Real Postgres and the item ledger; the route tests use real tokens.

const OUTLET_PREFIX = "ort-";
const PREFIX = "ort";
const BASE = "/api/app/warehouse/transfer";
const W = PERMISSIONS.warehouse;
const O_TRANSFER = PERMISSIONS.outlet.itemStockTransfer;
const O_READ = PERMISSIONS.outlet.itemStockRead;
const FROZEN = { statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" } as const;

const OUTLET_ACTOR = actorOf("bbbbbbbb-0000-0000-0000-0000000013a1", "t13-outlet@test.local", [O_READ, O_TRANSFER]);
const OUTLET_READER = actorOf("bbbbbbbb-0000-0000-0000-0000000013a2", "t13-reader@test.local", [O_READ]);
const DEST_USER = actorOf("bbbbbbbb-0000-0000-0000-0000000013a3", "t13-dest@test.local", [W.read, W.transferReceive]);
const APPROVER = actorOf("bbbbbbbb-0000-0000-0000-0000000013a4", "t13-approver@test.local", [W.read, W.transferApproveReceive, W.transferApproveLoss]);

let fx: TransferFixture;
let transit: { id: string };
let tp: OutletFixture;
let pj: Person;

async function clean() {
    // Outlet rows first: an outlet balance restricts its item, and the supply row restricts the Warehouse.
    const owned = { outlet: { slug: { startsWith: OUTLET_PREFIX } } };
    // The movements of a Retur: at the outlet, and at "Dalam Perjalanan" and the destination (they carry the transfer).
    await prisma.itemStockMovement.deleteMany({ where: { OR: [owned, { stock_transfer: { source_outlet: { slug: { startsWith: OUTLET_PREFIX } } } }] } });
    await prisma.itemStockConditionDocument.deleteMany({ where: owned });
    await prisma.stockTransferEvent.deleteMany({ where: { transfer: { source_outlet: { slug: { startsWith: OUTLET_PREFIX } } } } });
    await prisma.stockTransferResolution.deleteMany({ where: { transfer: { source_outlet: { slug: { startsWith: OUTLET_PREFIX } } } } });
    await prisma.stockTransferReceiptItem.deleteMany({ where: { receipt: { transfer: { source_outlet: { slug: { startsWith: OUTLET_PREFIX } } } } } });
    await prisma.stockTransferReceipt.deleteMany({ where: { transfer: { source_outlet: { slug: { startsWith: OUTLET_PREFIX } } } } });
    await prisma.stockTransferItem.deleteMany({ where: { transfer: { source_outlet: { slug: { startsWith: OUTLET_PREFIX } } } } });
    await prisma.stockTransfer.deleteMany({ where: { source_outlet: { slug: { startsWith: OUTLET_PREFIX } } } });
    await prisma.itemStockBalance.deleteMany({ where: owned });
    await prisma.outletWarehouse.deleteMany({ where: owned });
    await cleanupOpnames(TRF_PREFIX);
    await cleanupTransferFixtures();
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: OUTLET_PREFIX } } });
    await resetTransferPolicy();
}

beforeEach(async () => {
    await cleanupRbacFixtures(PREFIX);
    await clean();
    transit = await ensureSystemWarehouse();
    fx = await seedTransferFixture();
    tp = await newOutlet(OUTLET_PREFIX, "tp");
    // fx.destination supplies OTL-TP; fx.source does not (AC152).
    await prisma.outletWarehouse.create({ data: { outlet_id: tp.id, warehouse_id: fx.destination.id, priority: 1 } });
    pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write]);
    await postOutletStock(tp.id, [{ itemId: fx.itemFg.id, condition: "RETURN", delta: 4 }, { itemId: fx.itemFg.id, condition: "GOOD", delta: 5 }]);
});
afterEach(async () => {
    await clean();
    await cleanupRbacFixtures(PREFIX);
});

const key = () => crypto.randomUUID();
const act = (over: { expected_version?: number; reason?: string } = {}) => ({ idempotency_key: key(), ...over });
const returBody = (qty: number, over: Partial<RequestStockTransferDTO> = {}): RequestStockTransferDTO => ({
    entity_type: "FG", source_outlet_slug: tp.slug, destination_warehouse_slug: fx.destination.slug,
    items: [{ item_id: fx.itemFg.id, qty, stock_condition: "RETURN" }], idempotency_key: key(), ...over,
});
const retur = (qty: number, over: Partial<RequestStockTransferDTO> = {}) => transfers.create(returBody(qty, over), OUTLET_ACTOR);
const lineId = (t: ResponseStockTransferDTO) => (t.items ?? [])[0]!.id;
const outletBalance = async (condition: "GOOD" | "RETURN" = "RETURN") => {
    const row = await prisma.itemStockBalance.findFirst({ where: { item_id: fx.itemFg.id, outlet_id: tp.id, stock_condition: condition } });
    return { qty: Number(row?.qty ?? 0), reserved: Number(row?.reserved_qty ?? 0) };
};
const destination = (condition: "GOOD" | "RETURN" = "RETURN") => itemBalance(fx.itemFg.id, fx.destination.id, condition);
const inTransit = () => itemBalance(fx.itemFg.id, transit.id, "RETURN");
const statusOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug } })).status;
const returCount = () => prisma.stockTransfer.count({ where: { source_outlet: { slug: { startsWith: OUTLET_PREFIX } } } });
const sentRetur = async (qty: number): Promise<ResponseStockTransferDTO> => {
    const draft = await retur(qty);
    return transfers.send(draft.slug, act(), OUTLET_ACTOR);
};
const receive = (t: ResponseStockTransferDTO, qty: number, actor = DEST_USER) =>
    transfers.saveReceipt(t.slug, { items: [{ line_id: lineId(t), qty }], expected_version: t.version, idempotency_key: key() }, actor);
const resolution = (t: ResponseStockTransferDTO, kind: "RETURN" | "LOSS", qty: number, actor = DEST_USER) =>
    transfers.recordResolution(t.slug, { line_id: lineId(t), kind, qty, reason: "Selisih hitung", expected_version: t.version, idempotency_key: key() }, actor);

describe("AC149: a Retur draft reserves RETURN at the outlet (BR78)", () => {
    test("OTL-TP holds RETURN 4: a draft of 3 gives Dipesan 3 and Sisa 1, and a second draft of 2 is refused whole", async () => {
        const t = await retur(3);

        expect(ResponseStockTransferSchema.safeParse(t).success).toBe(true);
        expect(t).toMatchObject({ status: "DRAFT", entity_type: "FG", stock_domain: "ITEM" });
        expect(t.source).toEqual({ kind: "OUTLET", slug: tp.slug, name: tp.name });
        expect(t.destination).toEqual({ kind: "WAREHOUSE", slug: fx.destination.slug, name: expect.any(String) });
        expect(await outletBalance()).toEqual({ qty: 4, reserved: 3 });
        const row = await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: t.slug } });
        expect(row).toMatchObject({ source_outlet_id: tp.id, source_warehouse_id: null, destination_warehouse_id: fx.destination.id, destination_outlet_id: null });

        await expect(retur(2)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await outletBalance()).toEqual({ qty: 4, reserved: 3 });
        expect(await returCount()).toBe(1);
        await retur(1);
        expect(await outletBalance()).toEqual({ qty: 4, reserved: 4 });
    });

    test("an identical replay returns the first response and reserves once (T08)", async () => {
        const body = returBody(3);
        const first = await transfers.create(body, OUTLET_ACTOR);

        const again = await transfers.create(body, OUTLET_ACTOR);

        expect(again).toMatchObject({ slug: first.slug, replayed: true });
        expect(await outletBalance()).toEqual({ qty: 4, reserved: 3 });
        expect(await returCount()).toBe(1);
    });

    test("an edit lowers and raises the reservation within Sisa, and a raise above Sisa is refused whole", async () => {
        const t = await retur(3);

        const lower = await transfers.edit(t.slug, { ...returBody(1), expected_version: t.version }, OUTLET_ACTOR);
        expect(await outletBalance()).toEqual({ qty: 4, reserved: 1 });
        expect(lower.items?.[0]).toMatchObject({ requested_qty: 1, reserved_qty: 1, stock_condition: "RETURN" });

        await expect(transfers.edit(t.slug, { ...returBody(5), expected_version: lower.version }, OUTLET_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await outletBalance()).toEqual({ qty: 4, reserved: 1 });

        const raised = await transfers.edit(t.slug, { ...returBody(4), expected_version: lower.version }, OUTLET_ACTOR);
        expect(raised.items?.[0]).toMatchObject({ requested_qty: 4, reserved_qty: 4 });
        expect(await outletBalance()).toEqual({ qty: 4, reserved: 4 });
    });

    test("an edit that changes the kind of the transfer is refused and keeps the draft", async () => {
        const t = await retur(3);

        await expect(transfers.edit(t.slug, {
            entity_type: "FG", source_warehouse_slug: fx.destination.slug, destination_outlet_slug: tp.slug,
            items: [{ item_id: fx.itemFg.id, qty: 1 }], expected_version: t.version, idempotency_key: key(),
        }, OUTLET_ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });

        expect(await outletBalance()).toEqual({ qty: 4, reserved: 3 });
    });

    test("Kurangi reservasi lowers Dipesan and keeps the request", async () => {
        const t = await retur(3);

        const reduced = await transfers.reduceReservation(t.slug, {
            lines: [{ line_id: lineId(t), reserved_qty: 2 }], reason: "Satu rusak", expected_version: t.version, idempotency_key: key(),
        }, OUTLET_ACTOR);

        expect(reduced.items?.[0]).toMatchObject({ requested_qty: 3, reserved_qty: 2 });
        expect(await outletBalance()).toEqual({ qty: 4, reserved: 2 });
    });

    test("Cancel releases the reservation and posts nothing", async () => {
        const t = await retur(3);

        const cancelled = await transfers.cancel(t.slug, act({ reason: "Salah kirim" }), OUTLET_ACTOR);

        expect(cancelled.status).toBe("CANCELLED");
        expect(await outletBalance()).toEqual({ qty: 4, reserved: 0 });
        expect(await inTransit()).toEqual({ qty: 0, reserved: 0 });
    });

    test("the Warehouse steps do not apply to a Retur: submit and prepare answer 409", async () => {
        const t = await retur(3);

        await expect(transfers.submit(t.slug, act(), OUTLET_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        await expect(transfers.prepare(t.slug, { items: [{ line_id: lineId(t), prepared_qty: 3 }], idempotency_key: key() }, OUTLET_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });

        expect(await statusOf(t.slug)).toBe("DRAFT");
    });

    test("the outlet in Trash and an unknown outlet are refused", async () => {
        await prisma.outlet.update({ where: { id: tp.id }, data: { deleted_at: new Date() } });

        await expect(retur(1)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });
        await expect(retur(1, { source_outlet_slug: "ort-tidak-ada" })).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });

        expect(await returCount()).toBe(0);
    });
});

describe("Send of a Retur: DRAFT to IN_TRANSIT with no prepare and no send approval (BR78)", () => {
    test("Send posts the reserved quantity from the outlet to Dalam Perjalanan and consumes the reservation", async () => {
        const dispatched = await sentRetur(3);

        expect(dispatched).toMatchObject({ status: "IN_TRANSIT" });
        expect(dispatched.items?.[0]).toMatchObject({ requested_qty: 3, reserved_qty: 0, prepared_qty: 3, sent_qty: 3 });
        expect(dispatched.sent_by).toMatchObject({ email: OUTLET_ACTOR.email });
        expect(dispatched.send_posting_group_id).not.toBeNull();
        expect(await outletBalance()).toEqual({ qty: 1, reserved: 0 });
        expect(await inTransit()).toEqual({ qty: 3, reserved: 0 });
        expect(await outletBalance("GOOD")).toEqual({ qty: 5, reserved: 0 });
        const movements = await prisma.itemStockMovement.findMany({ where: { outlet_id: tp.id, stock_transfer_id: { not: null } } });
        expect(movements).toHaveLength(1);
    });

    test("Send after Kurangi reservasi sends only the reserved quantity", async () => {
        const t = await retur(3);
        const reduced = await transfers.reduceReservation(t.slug, {
            lines: [{ line_id: lineId(t), reserved_qty: 2 }], reason: "Satu rusak", expected_version: t.version, idempotency_key: key(),
        }, OUTLET_ACTOR);

        const dispatched = await transfers.send(reduced.slug, act(), OUTLET_ACTOR);

        expect(dispatched.items?.[0]).toMatchObject({ requested_qty: 3, sent_qty: 2 });
        expect(await outletBalance()).toEqual({ qty: 2, reserved: 0 });
        expect(await inTransit()).toEqual({ qty: 2, reserved: 0 });
    });

    test("an identical Send replays, a second Send answers 409, and a stale version answers 409", async () => {
        const t = await retur(3);
        const body = act({ expected_version: t.version });
        await rawTransfers.send(t.slug, body, OUTLET_ACTOR);

        const again = await rawTransfers.send(t.slug, body, OUTLET_ACTOR);

        expect(again.replayed).toBe(true);
        expect(await inTransit()).toEqual({ qty: 3, reserved: 0 });
        await expect(transfers.send(t.slug, act(), OUTLET_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        const fresh = await retur(1);
        await expect(rawTransfers.send(fresh.slug, act({ expected_version: fresh.version + 1 }), OUTLET_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
    });

    test("the supply route is read again at Send, after the locks, and the draft stays", async () => {
        const t = await retur(3);
        await prisma.outletWarehouse.deleteMany({ where: { outlet_id: tp.id } });

        await expect(transfers.send(t.slug, act(), OUTLET_ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_ROUTE_INVALID" });

        expect(await statusOf(t.slug)).toBe("DRAFT");
        expect(await outletBalance()).toEqual({ qty: 4, reserved: 3 });
        expect(await inTransit()).toEqual({ qty: 0, reserved: 0 });
    });

    test("an outlet that went to Trash refuses Send and nothing moves", async () => {
        const t = await retur(3);
        await prisma.outlet.update({ where: { id: tp.id }, data: { deleted_at: new Date() } });

        await expect(transfers.send(t.slug, act(), OUTLET_ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });

        expect(await statusOf(t.slug)).toBe("DRAFT");
        expect(await inTransit()).toEqual({ qty: 0, reserved: 0 });
    });

    test("a draft with Dipesan 0 on every line cannot be sent", async () => {
        const t = await retur(3);
        const reduced = await transfers.reduceReservation(t.slug, {
            lines: [{ line_id: lineId(t), reserved_qty: 0 }], reason: "Tidak jadi", expected_version: t.version, idempotency_key: key(),
        }, OUTLET_ACTOR);

        await expect(transfers.send(reduced.slug, act(), OUTLET_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_NOTHING_RESERVED" });

        expect(await statusOf(t.slug)).toBe("DRAFT");
    });

    test("S05: Send needs the outlet key: a Warehouse key holder without it answers 403, a destination user too", async () => {
        const t = await retur(3);
        const sender = actorOf("bbbbbbbb-0000-0000-0000-0000000013a5", "t13-sender@test.local", [W.read, W.transferSend, W.transferWrite]);

        await expect(transfers.send(t.slug, act(), sender)).rejects.toMatchObject({ statusCode: 403 });
        await expect(transfers.send(t.slug, act(), MAKER)).rejects.toMatchObject({ statusCode: 403 });
        await expect(transfers.cancel(t.slug, act({ reason: "Uji" }), sender)).rejects.toMatchObject({ statusCode: 403 });

        expect(await statusOf(t.slug)).toBe("DRAFT");
        expect(await outletBalance()).toEqual({ qty: 4, reserved: 3 });
    });
});

describe("AC150: the Warehouse receives, the outlet confirms a return of a difference (BR78)", () => {
    test("send 3, gfg-sby receives 2 and returns 1 to the outlet: Warehouse RETURN 2, outlet RETURN 2, Dipesan 0", async () => {
        const dispatched = await sentRetur(3);

        // The receive approval switch is on (resetTransferPolicy): the receipt waits for its approval.
        const checked = await receive(dispatched, 2);
        expect(checked.receipts?.[0]).toMatchObject({ status: "PENDING_APPROVAL" });
        expect(await destination()).toEqual({ qty: 0, reserved: 0 });
        const approved = await transfers.approveReceipt(checked.slug, checked.receipts![0]!.id, act(), APPROVER);
        expect(approved).toMatchObject({ status: "IN_TRANSIT" });
        expect(await destination()).toEqual({ qty: 2, reserved: 0 });
        const recorded = await resolution(approved, "RETURN", 1);

        const done = await transfers.confirmReturn(recorded.slug, recorded.resolutions![0]!.id, act(), OUTLET_ACTOR);

        expect(done.status).toBe("COMPLETED");
        expect(await destination()).toEqual({ qty: 2, reserved: 0 });
        expect(await outletBalance()).toEqual({ qty: 2, reserved: 0 });
        expect(await inTransit()).toEqual({ qty: 0, reserved: 0 });
    });

    test("the Warehouse receives all 3: Warehouse RETURN 3, outlet RETURN 1, and the transfer completes", async () => {
        const dispatched = await sentRetur(3);
        const checked = await receive(dispatched, 3);

        const done = await transfers.approveReceipt(checked.slug, checked.receipts![0]!.id, act(), APPROVER);

        expect(done.status).toBe("COMPLETED");
        expect(await destination()).toEqual({ qty: 3, reserved: 0 });
        expect(await outletBalance()).toEqual({ qty: 1, reserved: 0 });
        expect(await inTransit()).toEqual({ qty: 0, reserved: 0 });
    });

    test("a difference recorded as a loss is approved with the Warehouse key and leaves the outlet as sent", async () => {
        const dispatched = await sentRetur(3);
        const approved = await transfers.approveReceipt((await receive(dispatched, 2)).slug, (await rawReceiptId(dispatched)), act(), APPROVER);
        const recorded = await resolution(approved, "LOSS", 1);

        const done = await transfers.approveLoss(recorded.slug, recorded.resolutions![0]!.id, act(), APPROVER);

        expect(done.status).toBe("COMPLETED");
        expect(await outletBalance()).toEqual({ qty: 1, reserved: 0 });
        expect(await destination()).toEqual({ qty: 2, reserved: 0 });
        expect(await inTransit()).toEqual({ qty: 0, reserved: 0 });
    });

    test("AB35: GOOD moved to RETURN, then a Retur that the Warehouse receives short: the difference is a loss that needs approval, and RETURN is never Tersedia", async () => {
        // OTL-TP holds GOOD 5 and RETURN 4. The move of 2 (reason, log row) gives GOOD 3 and RETURN 6.
        const moved = await createCondition({
            item_id: fx.itemFg.id, outlet_slug: tp.slug, occurred_on: jakartaToday(new Date()), qty: 2, reason: "Kemasan penyok", idempotency_key: key(),
        }, { id: TEST_STAFF_ID, email: "t13-ab35@test.local" });
        expect(moved.document).toMatchObject({ status: "POSTED" });
        expect(await outletBalance("GOOD")).toEqual({ qty: 3, reserved: 0 });
        expect(await outletBalance()).toEqual({ qty: 6, reserved: 0 });

        const dispatched = await sentRetur(6);
        // The Retur reserves and sends RETURN only: GOOD never moves.
        expect(await outletBalance("GOOD")).toEqual({ qty: 3, reserved: 0 });
        const approved = await transfers.approveReceipt((await receive(dispatched, 4)).slug, await rawReceiptId(dispatched), act(), APPROVER);
        expect(await destination("GOOD")).toEqual({ qty: 0, reserved: 0 });

        // The Warehouse counted 4 of 6: the difference of 2 is recorded as a loss, and nothing leaves "Dalam Perjalanan" before the approval.
        const recorded = await resolution(approved, "LOSS", 2);
        expect(recorded.resolutions![0]).toMatchObject({ kind: "LOSS", status: "PENDING", qty: 2 });
        expect(await inTransit()).toEqual({ qty: 2, reserved: 0 });
        expect(recorded.status).toBe("IN_TRANSIT");

        const done = await transfers.approveLoss(recorded.slug, recorded.resolutions![0]!.id, act(), APPROVER);

        expect(done.status).toBe("COMPLETED");
        expect(await inTransit()).toEqual({ qty: 0, reserved: 0 });
        expect(await destination()).toEqual({ qty: 4, reserved: 0 });
        expect(await destination("GOOD")).toEqual({ qty: 0, reserved: 0 });
        expect(await outletBalance()).toEqual({ qty: 0, reserved: 0 });
        expect(await outletBalance("GOOD")).toEqual({ qty: 3, reserved: 0 });
    });

    test("S05: the outlet key confirms the return; a Warehouse key without it and the outlet key on a Warehouse step answer 403", async () => {
        const dispatched = await sentRetur(3);
        const approved = await transfers.approveReceipt((await receive(dispatched, 2)).slug, await rawReceiptId(dispatched), act(), APPROVER);
        const recorded = await resolution(approved, "RETURN", 1);
        const resolutionId = recorded.resolutions![0]!.id;
        const confirmer = actorOf("bbbbbbbb-0000-0000-0000-0000000013a6", "t13-confirmer@test.local", [W.read, W.transferSend]);

        await expect(transfers.confirmReturn(recorded.slug, resolutionId, act(), confirmer)).rejects.toMatchObject({ statusCode: 403 });
        await expect(transfers.confirmReturn(recorded.slug, resolutionId, act(), MAKER)).rejects.toMatchObject({ statusCode: 403 });
        await expect(receive(recorded, 1, OUTLET_ACTOR)).rejects.toMatchObject({ statusCode: 403 });
        await expect(resolution(recorded, "LOSS", 0, OUTLET_ACTOR)).rejects.toMatchObject({ statusCode: 403 });

        expect(await outletBalance()).toEqual({ qty: 1, reserved: 0 });
    });

    test("a return is posted back to an outlet that is live; an outlet in Trash refuses the confirmation", async () => {
        const dispatched = await sentRetur(3);
        const approved = await transfers.approveReceipt((await receive(dispatched, 2)).slug, await rawReceiptId(dispatched), act(), APPROVER);
        const recorded = await resolution(approved, "RETURN", 1);
        await prisma.outlet.update({ where: { id: tp.id }, data: { deleted_at: new Date() } });

        await expect(transfers.confirmReturn(recorded.slug, recorded.resolutions![0]!.id, act(), OUTLET_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });

        expect(await inTransit()).toEqual({ qty: 1, reserved: 0 });
    });
});

describe("AC151: a Retur carries RETURN lines only (BR78)", () => {
    test("OTL-TP holds GOOD 5: a Retur with a GOOD line, a REJECT line, or an RM item is refused", async () => {
        await expect(retur(2, { items: [{ item_id: fx.itemFg.id, qty: 2, stock_condition: "GOOD" }] }))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });
        await expect(retur(2, { items: [{ item_id: fx.itemFg.id, qty: 2 }] })).rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });
        await expect(retur(2, { items: [{ item_id: fx.itemFg.id, qty: 2, stock_condition: "REJECT" }] }))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });
        await expect(retur(2, { entity_type: "RM", items: [{ item_id: fx.itemRm.id, qty: 2, stock_condition: "RETURN" }] }))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });

        expect(await returCount()).toBe(0);
        expect(await outletBalance("GOOD")).toEqual({ qty: 5, reserved: 0 });
    });
});

describe("AC152: no other transfer touches an outlet (BR79)", () => {
    test("an outlet to an outlet draft is refused", async () => {
        const other = await newOutlet(OUTLET_PREFIX, "gc");

        await expect(retur(2, { destination_warehouse_slug: undefined, destination_outlet_slug: other.slug }))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_ROUTE_INVALID" });

        expect(await returCount()).toBe(0);
        expect(await outletBalance()).toEqual({ qty: 4, reserved: 0 });
    });

    test("a Warehouse that does not supply the outlet is refused, at create and at edit", async () => {
        await expect(retur(2, { destination_warehouse_slug: fx.source.slug })).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_ROUTE_INVALID" });
        expect(await returCount()).toBe(0);

        const t = await retur(2);
        await expect(transfers.edit(t.slug, { ...returBody(2, { destination_warehouse_slug: fx.source.slug }), expected_version: t.version }, OUTLET_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_ROUTE_INVALID" });
        expect(await outletBalance()).toEqual({ qty: 4, reserved: 2 });
    });
});

describe("AC162: the opname freeze of the destination blocks the receipt of a Retur, not the outlet (BR86)", () => {
    test("an active opname at the destination refuses the receipt and no balance changes; Send and an outlet adjust still pass", async () => {
        const t = await retur(3);
        await startItemOpname(fx.destination.id, pj);

        const dispatched = await transfers.send(t.slug, act(), OUTLET_ACTOR);
        await expect(receive(dispatched, 3)).rejects.toMatchObject(FROZEN);

        expect(await destination()).toEqual({ qty: 0, reserved: 0 });
        expect(await inTransit()).toEqual({ qty: 3, reserved: 0 });
        expect(await statusOf(t.slug)).toBe("IN_TRANSIT");
        const posted = await adjust({ item_id: fx.itemFg.id, outlet_slug: tp.slug, qty: 2, reason: "Koreksi saat opname", idempotency_key: key() }, { id: TEST_STAFF_ID, email: "t13-adjust@test.local" });
        expect(posted.data).toBeDefined();
        expect(await outletBalance("GOOD")).toEqual({ qty: 7, reserved: 0 });
    });

    test("the destination scope is the S7c1 rule: a user without the scope of the destination Warehouse gets 404", async () => {
        const dispatched = await sentRetur(3);
        const away = actorOf("bbbbbbbb-0000-0000-0000-0000000013a7", "t13-away@test.local", [W.transferReceive, `warehouse:read:${fx.source.slug}`]);

        await expect(receive(dispatched, 3, away)).rejects.toMatchObject({ statusCode: 404 });

        expect(await inTransit()).toEqual({ qty: 3, reserved: 0 });
    });
});

describe("list and detail for an outlet-only actor, and the filters (api.md → Changed endpoints)", () => {
    async function plainTransfer() {
        await seedItemStock(fx.itemFg, "FG", fx.fgWarehouses.source.id, 5);
        return transfers.create({
            entity_type: "FG", source_warehouse_slug: fx.fgWarehouses.source.slug, destination_warehouse_slug: fx.fgWarehouses.destination.slug,
            items: [{ item_id: fx.itemFg.id, qty: 1 }], idempotency_key: key(),
        }, MAKER);
    }
    async function kiriman() {
        const tq = await newOutlet(OUTLET_PREFIX, "tq");
        await prisma.outletWarehouse.create({ data: { outlet_id: tq.id, warehouse_id: fx.source.id, priority: 1 } });
        await seedItemStock(fx.itemFg, "FG", fx.source.id, 5);
        return transfers.create({
            entity_type: "FG", source_warehouse_slug: fx.source.slug, destination_outlet_slug: tq.slug,
            items: [{ item_id: fx.itemFg.id, qty: 1 }], idempotency_key: key(),
        }, MAKER);
    }
    const listAll = (actor: typeof MAKER, over: Record<string, unknown> = {}) =>
        transfers.list({ page: 1, take: 50, sortBy: "created_at", sortOrder: "desc", ...over } as Parameters<typeof transfers.list>[0], actor);

    test("an actor with only the outlet key sees the transfers with an outlet end and gets 404 for any other", async () => {
        const returDoc = await retur(2);
        const ship = await kiriman();
        const plain = await plainTransfer();

        const list = await listAll(OUTLET_READER);

        expect(list.items.map((row) => row.slug).sort()).toEqual([returDoc.slug, ship.slug].sort());
        expect(list.total).toBe(2);
        expect((await transfers.detail(returDoc.slug, OUTLET_READER)).slug).toBe(returDoc.slug);
        expect((await transfers.detail(ship.slug, OUTLET_READER)).slug).toBe(ship.slug);
        await expect(transfers.detail(plain.slug, OUTLET_READER)).rejects.toMatchObject({ statusCode: 404 });
        // A Warehouse actor with the all scope still sees every transfer.
        expect((await listAll(MAKER)).total).toBe(3);
    });

    test("the query filters by the outlet slug and by the direction", async () => {
        const returDoc = await retur(2);
        const ship = await kiriman();
        await plainTransfer();

        const byOutlet = await listAll(MAKER, { outlet: tp.slug });
        const returns = await listAll(MAKER, { direction: "RETURN" });
        const shipments = await listAll(MAKER, { direction: "SHIPMENT" });

        expect(byOutlet.items.map((row) => row.slug)).toEqual([returDoc.slug]);
        expect(returns.items.map((row) => row.slug)).toEqual([returDoc.slug]);
        expect(shipments.items.map((row) => row.slug)).toEqual([ship.slug]);
    });

    test("the outlet side of a Retur has no next step and no task: S7f adds no outlet next step (BR16, flow.md → My tasks)", async () => {
        const t = await retur(3);

        // At DRAFT the outlet side would send; there is no outlet role, so no step shows for the outlet actor or for a Warehouse user.
        expect((await transfers.detail(t.slug, OUTLET_ACTOR)).next_steps).toEqual([]);
        expect((await transfers.detail(t.slug, DEST_USER)).next_steps).toEqual([]);
        expect((await listAll(OUTLET_ACTOR, { status_group: "my_tasks" })).items).toEqual([]);
        expect((await listAll(DEST_USER, { status_group: "my_tasks" })).items).toEqual([]);

        const dispatched = await transfers.send(t.slug, act(), OUTLET_ACTOR);
        const approved = await transfers.approveReceipt((await receive(dispatched, 2)).slug, await rawReceiptId(dispatched), act(), APPROVER);
        const recorded = await resolution(approved, "RETURN", 1);
        for (const actor of [OUTLET_ACTOR, DEST_USER]) {
            expect((await transfers.detail(recorded.slug, actor)).next_steps?.map((step) => step.code) ?? []).not.toContain("CONFIRM_RETURN");
        }
        expect((await listAll(OUTLET_ACTOR, { status_group: "my_tasks" })).items).toEqual([]);
    });
});

describe("outlet-warehouse-options and outlet-item-options (api.md → Changed endpoints)", () => {
    test("outlet-warehouse-options lists the live STANDARD Warehouses that supply the outlet", async () => {
        const archived = await prisma.warehouse.create({ data: { slug: `${TRF_PREFIX}arc-${Date.now()}`, name: "TRF-T arsip", type: ["FINISH_GOODS"], deleted_at: new Date() }, select: { id: true } });
        await prisma.outletWarehouse.create({ data: { outlet_id: tp.id, warehouse_id: archived.id, priority: 2 } });

        const options = await rawTransfers.outletWarehouseOptions({ outlet_slug: tp.slug }, OUTLET_ACTOR);

        expect(options).toEqual([{ slug: fx.destination.slug, name: expect.any(String), type: expect.any(Array) }]);
        expect(await rawTransfers.outletWarehouseOptions({ outlet_slug: "ort-tidak-ada" }, OUTLET_ACTOR)).toEqual([]);
    });

    test("outlet-item-options lists FG items with RETURN Sisa above 0 only", async () => {
        const full = await newTransferItem("FG", `${TRF_PREFIX}ifg-full-${Date.now()}`);
        const goodOnly = await newTransferItem("FG", `${TRF_PREFIX}ifg-good-${Date.now()}`);
        await postOutletStock(tp.id, [{ itemId: full.id, condition: "RETURN", delta: 2 }, { itemId: goodOnly.id, condition: "GOOD", delta: 6 }]);
        await setOutletReserved(full.id, tp.id, 2);
        await setOutletReserved(fx.itemFg.id, tp.id, 3);

        const options = await rawTransfers.outletItemOptions({ source_outlet_slug: tp.slug, take: 25 }, OUTLET_ACTOR);

        expect(options).toEqual([{ item_id: fx.itemFg.id, sku: fx.itemFg.sku, name: expect.any(String), qty: 4, reserved_qty: 3, available_qty: 1 }]);
        const found = await rawTransfers.outletItemOptions({ source_outlet_slug: tp.slug, search: fx.itemFg.sku, take: 25 }, OUTLET_ACTOR);
        expect(found).toHaveLength(1);
        await expect(rawTransfers.outletItemOptions({ source_outlet_slug: "ort-tidak-ada", take: 25 }, OUTLET_ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    });
});

// ─── Routes (AC160, AC161) ───────────────────────────────────────────────────────────────────────────────────────
const tokenWith = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
const call = (method: string, path: string, token: string | null, body?: unknown) =>
    app.request(`${BASE}${path === "/" ? "" : path}`, {
        method,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
const json = async (res: Response) => (await res.json()) as { data?: ResponseStockTransferDTO & Record<string, unknown>; code?: string };
const rawReceiptId = async (t: ResponseStockTransferDTO): Promise<string> =>
    (await prisma.stockTransferReceipt.findFirstOrThrow({ where: { transfer: { slug: t.slug }, status: "PENDING_APPROVAL" } })).id;

describe("AC160 and AC161: the Retur routes need the outlet key, the Warehouse side needs the Warehouse key and scope (BR85)", () => {
    test("create: 201 with the outlet key and one activity log row, 200 on replay, 403 with a Warehouse key only or a read key, 401 without a token", async () => {
        const outletToken = await tokenWith([O_READ, O_TRANSFER]);
        const body = returBody(3);

        const created = await call("POST", "/", outletToken, body);

        expect(created.status).toBe(201);
        const data = (await json(created)).data!;
        expect(data.source).toMatchObject({ kind: "OUTLET", slug: tp.slug });
        expect(await prisma.loggingActivity.count({ where: { activity: "CREATE", description: { contains: data.document_number } } })).toBe(1);
        const replay = await call("POST", "/", outletToken, body);
        expect(replay.status).toBe(200);
        expect((await json(replay)).data?.replayed).toBe(true);
        expect(await prisma.loggingActivity.count({ where: { activity: "CREATE", description: { contains: data.document_number } } })).toBe(1);
        expect((await call("POST", "/", await tokenWith([W.read, W.transferWrite]), returBody(1))).status).toBe(403);
        expect((await call("POST", "/", await tokenWith([O_READ]), returBody(1))).status).toBe(403);
        expect((await call("POST", "/", null, returBody(1))).status).toBe(401);
        expect(await returCount()).toBe(1);
        expect(await outletBalance()).toEqual({ qty: 4, reserved: 3 });
    });

    test("edit, Kurangi reservasi, send, and cancel: 200 with the outlet key and a log row each, 403 with the read key only", async () => {
        const outletToken = await tokenWith([O_READ, O_TRANSFER]);
        const readToken = await tokenWith([O_READ]);
        const t = await retur(3);
        const base = { expected_version: t.version, idempotency_key: key() };

        const refused = await Promise.all([
            call("PUT", `/${t.slug}`, readToken, { ...returBody(2), expected_version: t.version }),
            call("POST", `/${t.slug}/cancel`, readToken, { ...base, reason: "Uji" }),
            call("POST", `/${t.slug}/reservation-reductions`, readToken, { ...base, reason: "Uji", lines: [{ line_id: lineId(t), reserved_qty: 1 }] }),
            call("POST", `/${t.slug}/send`, readToken, base),
        ]);
        expect(refused.map((res) => res.status)).toEqual([403, 403, 403, 403]);

        const edited = await call("PUT", `/${t.slug}`, outletToken, { ...returBody(2), expected_version: t.version });
        expect(edited.status).toBe(200);
        // The edit replaced the line: the reduction names the new line id.
        const editedData = (await json(edited)).data!;
        const reduced = await call("POST", `/${t.slug}/reservation-reductions`, outletToken, {
            expected_version: editedData.version, idempotency_key: key(), reason: "Satu rusak", lines: [{ line_id: lineId(editedData), reserved_qty: 1 }],
        });
        expect(reduced.status).toBe(200);
        const reducedData = (await json(reduced)).data!;
        const sent = await call("POST", `/${t.slug}/send`, outletToken, { expected_version: reducedData.version, idempotency_key: key() });
        expect(sent.status).toBe(200);
        expect((await json(sent)).data).toMatchObject({ status: "IN_TRANSIT" });
        expect(await inTransit()).toEqual({ qty: 1, reserved: 0 });
        // Edit, reduce, and send each write one UPDATE row.
        expect(await prisma.loggingActivity.count({ where: { activity: "UPDATE", description: { contains: t.document_number } } })).toBe(3);
        const gone = await retur(1);
        const cancelled = await call("POST", `/${gone.slug}/cancel`, outletToken, { expected_version: gone.version, idempotency_key: key(), reason: "Salah" });
        expect(cancelled.status).toBe(200);
        expect((await json(cancelled)).data?.status).toBe("CANCELLED");
    });

    test("a Warehouse user without the scope of the destination cannot receive a Retur: 404 like S7c1; with the scope it can", async () => {
        const dispatched = await sentRetur(3);
        const body = { items: [{ line_id: lineId(dispatched), qty: 3 }], expected_version: dispatched.version, idempotency_key: key() };

        const outside = await call("POST", `/${dispatched.slug}/receipts`, await tokenWith([W.transferReceive, `warehouse:read:${fx.source.slug}`]), body);
        const outletKey = await call("POST", `/${dispatched.slug}/receipts`, await tokenWith([O_TRANSFER, W.read]), body);
        const inside = await call("POST", `/${dispatched.slug}/receipts`, await tokenWith([W.transferReceive, `warehouse:read:${fx.destination.slug}`]), body);

        expect(outside.status).toBe(404);
        expect(outletKey.status).toBe(403);
        expect(inside.status).toBe(201);
        expect(await inTransit()).toEqual({ qty: 3, reserved: 0 });
    });

    test("confirm of a return: the outlet key passes, a Warehouse key without the outlet key answers 403", async () => {
        const dispatched = await sentRetur(3);
        const approved = await transfers.approveReceipt((await receive(dispatched, 2)).slug, await rawReceiptId(dispatched), act(), APPROVER);
        const recorded = await resolution(approved, "RETURN", 1);
        const path = `/${recorded.slug}/resolutions/${recorded.resolutions![0]!.id}/confirm`;
        const body = { expected_version: recorded.version, idempotency_key: key() };

        expect((await call("POST", path, await tokenWith([W.read, W.transferSend]), body)).status).toBe(403);
        expect((await call("POST", path, null, body)).status).toBe(401);
        const ok = await call("POST", path, await tokenWith([O_READ, O_TRANSFER]), body);

        expect(ok.status).toBe(200);
        expect((await json(ok)).data?.status).toBe("COMPLETED");
        expect(await outletBalance()).toEqual({ qty: 2, reserved: 0 });
    });

    test("GET list and detail: the outlet read key alone opens them for outlet transfers, 404 for another, 403 without any key, 401 without a token", async () => {
        const t = await retur(2);
        await seedItemStock(fx.itemFg, "FG", fx.fgWarehouses.source.id, 5);
        const plain = await transfers.create({
            entity_type: "FG", source_warehouse_slug: fx.fgWarehouses.source.slug, destination_warehouse_slug: fx.fgWarehouses.destination.slug,
            items: [{ item_id: fx.itemFg.id, qty: 1 }], idempotency_key: key(),
        }, MAKER);
        const reader = await tokenWith([O_READ]);

        const list = await call("GET", "/", reader);
        const detail = await call("GET", `/${t.slug}`, reader);
        const other = await call("GET", `/${plain.slug}`, reader);

        expect(list.status).toBe(200);
        const listed = (await list.json()) as { data: { items: Array<{ slug: string }> } };
        expect(listed.data.items.map((row) => row.slug)).toEqual([t.slug]);
        expect(detail.status).toBe(200);
        expect(other.status).toBe(404);
        expect((await call("GET", "/", await tokenWith([W.read]))).status).toBe(403);
        expect((await call("GET", `/${t.slug}`, await tokenWith([W.read]))).status).toBe(403);
        expect((await call("GET", "/", null)).status).toBe(401);
        expect((await call("GET", `/${t.slug}`, await tokenWith([W.transferPrepare, W.read]))).status).toBe(200);
    });

    test("the option routes: 200 with the outlet key, 403 with the read key, 401 without a token", async () => {
        const token = await tokenWith([O_READ, O_TRANSFER]);

        const warehouses = await call("GET", `/outlet-warehouse-options?outlet_slug=${tp.slug}`, token);
        const items = await call("GET", `/outlet-item-options?source_outlet_slug=${tp.slug}`, token);

        expect(warehouses.status).toBe(200);
        expect(((await warehouses.json()) as { data: Array<{ slug: string }> }).data.map((row) => row.slug)).toEqual([fx.destination.slug]);
        expect(items.status).toBe(200);
        expect(((await items.json()) as { data: Array<{ item_id: string; available_qty: number }> }).data).toMatchObject([{ item_id: fx.itemFg.id, available_qty: 4 }]);
        expect((await call("GET", `/outlet-warehouse-options?outlet_slug=${tp.slug}`, await tokenWith([O_READ]))).status).toBe(403);
        expect((await call("GET", `/outlet-item-options?source_outlet_slug=${tp.slug}`, await tokenWith([O_READ]))).status).toBe(403);
        expect((await call("GET", `/outlet-item-options?source_outlet_slug=${tp.slug}`, null)).status).toBe(401);
        expect((await call("GET", "/outlet-item-options", token)).status).toBe(422);
    });
});
