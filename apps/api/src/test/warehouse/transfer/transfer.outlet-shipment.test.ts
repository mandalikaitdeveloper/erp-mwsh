import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { adjust, card } from "../../../modules/application/warehouse/item-stock/outlet/outlet.service.js";
import { ResponseStockTransferSchema, type RequestStockTransferDTO, type ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { rawTransfers, transfers } from "../../fixtures/transfer-api.js";
import { MAKER, OTHER, TRF_PREFIX, actorOf, cleanupTransferFixtures, itemBalance, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { newOutlet, postOutletStock, type OutletFixture } from "../item-stock/outlet/outlet.fixture.js";
import { PERM, cleanupOpnames, cleanupRbacFixtures, createPerson, startItemOpname, type Person } from "../stock-opname/fixtures.js";

// S7f Kiriman: a transfer from a Warehouse to an outlet (README BR77, BR79, BR85, BR86; AC146, AC147, AC148, AC161, AC162;
// transfer flow.md → S7f delta). The Warehouse side keeps every S7c1 step. The outlet receives in one step with no approval,
// and the source Warehouse records the difference. Real Postgres and the item ledger; the route tests use real tokens.

const OUTLET_PREFIX = "osh-";
const PREFIX = "osh";
const BASE = "/api/app/warehouse/transfer";
const W = PERMISSIONS.warehouse;
const O_TRANSFER = PERMISSIONS.outlet.itemStockTransfer;
const FROZEN = { statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" } as const;

const OUTLET_ACTOR = actorOf("bbbbbbbb-0000-0000-0000-0000000012a1", "t12-outlet@test.local", [O_TRANSFER]);
const APPROVER = actorOf("bbbbbbbb-0000-0000-0000-0000000012a2", "t12-approver@test.local");
const SOURCE_USER = actorOf("bbbbbbbb-0000-0000-0000-0000000012a3", "t12-source@test.local", [W.read, W.transferReceive, W.transferSend]);

let fx: TransferFixture;
let transit: { id: string };
let tp: OutletFixture;
let pj: Person;

async function clean() {
    // Outlet rows first: an outlet balance restricts its item, and the supply row restricts the Warehouse.
    const owned = { outlet: { slug: { startsWith: OUTLET_PREFIX } } };
    await prisma.itemStockMovement.deleteMany({ where: owned });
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
    await prisma.outletWarehouse.create({ data: { outlet_id: tp.id, warehouse_id: fx.source.id, priority: 1 } });
    pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write]);
    await seedItemStock(fx.itemFg, "FG", fx.source.id, 20);
});
afterEach(async () => {
    await clean();
    await cleanupRbacFixtures(PREFIX);
});

const key = () => crypto.randomUUID();
const act = (over: { expected_version?: number; reason?: string } = {}) => ({ idempotency_key: key(), ...over });
const draftBody = (qty: number, over: Partial<RequestStockTransferDTO> = {}): RequestStockTransferDTO => ({
    entity_type: "FG", source_warehouse_slug: fx.source.slug, destination_outlet_slug: tp.slug,
    items: [{ item_id: fx.itemFg.id, qty }], idempotency_key: key(), ...over,
});
const draft = (qty: number, over: Partial<RequestStockTransferDTO> = {}) => transfers.create(draftBody(qty, over), MAKER);
const lineId = (t: ResponseStockTransferDTO) => (t.items ?? [])[0]!.id;
const source = () => itemBalance(fx.itemFg.id, fx.source.id);
const inTransit = () => itemBalance(fx.itemFg.id, transit.id);
const outletQty = async (condition: "GOOD" | "RETURN" = "GOOD") =>
    Number((await prisma.itemStockBalance.findFirst({ where: { item_id: fx.itemFg.id, outlet_id: tp.id, stock_condition: condition } }))?.qty ?? 0);
const statusOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug } })).status;
const transferCount = () => prisma.stockTransfer.count({ where: { source_warehouse: { slug: { startsWith: TRF_PREFIX } } } });

/** A Kiriman at READY_TO_SEND with `qty` prepared, through the send approval (the switch is on). */
async function ready(qty: number): Promise<ResponseStockTransferDTO> {
    const packing = await transfers.submit((await draft(qty)).slug, act(), MAKER);
    const prepared = await transfers.prepare(packing.slug, { items: [{ line_id: lineId(packing), prepared_qty: qty }], idempotency_key: key() }, MAKER);
    const pending = await transfers.requestSend(prepared.slug, act(), MAKER);
    return transfers.approveSend(pending.slug, act(), OTHER);
}
const sent = async (qty: number): Promise<ResponseStockTransferDTO> => { const t = await ready(qty); return transfers.send(t.slug, act(), MAKER); };
const receiveAtOutlet = (t: ResponseStockTransferDTO, qty: number, actor = OUTLET_ACTOR) =>
    rawTransfers.outletReceipt(t.slug, { expected_version: t.version, lines: [{ item_id: fx.itemFg.id, received_qty: qty }], idempotency_key: key() }, actor);

describe("AC146: a Kiriman draft reserves GOOD at the source Warehouse (BR77)", () => {
    test("gfg-sby supplies OTL-TP and holds GOOD 20: a draft of 10 gives Dipesan 10 and Tersedia 10", async () => {
        const t = await draft(10);

        expect(ResponseStockTransferSchema.safeParse(t).success).toBe(true);
        expect(t).toMatchObject({ status: "DRAFT", entity_type: "FG", stock_domain: "ITEM" });
        expect(t.source).toEqual({ kind: "WAREHOUSE", slug: fx.source.slug, name: expect.any(String) });
        expect(t.destination).toEqual({ kind: "OUTLET", slug: tp.slug, name: tp.name });
        expect(await source()).toEqual({ qty: 20, reserved: 10 });
        const row = await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: t.slug } });
        expect(row).toMatchObject({ source_warehouse_id: fx.source.id, destination_warehouse_id: null, destination_outlet_id: tp.id, source_outlet_id: null });
    });

    test("an identical replay returns the first response and reserves once (T08)", async () => {
        const body = draftBody(10);
        const first = await transfers.create(body, MAKER);

        const again = await transfers.create(body, MAKER);

        expect(again).toMatchObject({ slug: first.slug, replayed: true });
        expect(await source()).toEqual({ qty: 20, reserved: 10 });
        expect(await transferCount()).toBe(1);
    });

    test("the detail and the list answer for the outlet end, and the list filters by the Warehouse end", async () => {
        const t = await draft(4);

        const detail = await transfers.detail(t.slug, MAKER);
        const list = await transfers.list({ page: 1, take: 20, sortBy: "created_at", sortOrder: "desc", source_warehouse: fx.source.slug }, MAKER);

        expect(detail.destination).toEqual({ kind: "OUTLET", slug: tp.slug, name: tp.name });
        expect(detail.frozen_sides).toEqual([]);
        const row = list.items.find((item) => item.slug === t.slug);
        expect(row).toMatchObject({ source: { kind: "WAREHOUSE", slug: fx.source.slug }, destination: { kind: "OUTLET", slug: tp.slug } });
    });

    test("an edit changes the quantity and the destination between an outlet and a Warehouse, and the reservation follows", async () => {
        const t = await draft(10);

        const edited = await transfers.edit(t.slug, {
            ...draftBody(6), expected_version: t.version, destination_outlet_slug: undefined, destination_warehouse_slug: fx.destination.slug,
        }, MAKER);

        expect(edited.destination).toMatchObject({ kind: "WAREHOUSE", slug: fx.destination.slug });
        expect(await source()).toEqual({ qty: 20, reserved: 6 });
        const back = await transfers.edit(t.slug, { ...draftBody(8), expected_version: edited.version }, MAKER);
        expect(back.destination).toMatchObject({ kind: "OUTLET", slug: tp.slug });
        expect(await source()).toEqual({ qty: 20, reserved: 8 });
        const row = await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: t.slug } });
        expect(row).toMatchObject({ destination_warehouse_id: null, destination_outlet_id: tp.id });
    });

    test("Cancel releases the reservation and posts nothing", async () => {
        const t = await draft(10);

        const cancelled = await transfers.cancel(t.slug, act({ reason: "Salah outlet" }), MAKER);

        expect(cancelled.status).toBe("CANCELLED");
        expect(await source()).toEqual({ qty: 20, reserved: 0 });
        expect(await outletQty()).toBe(0);
    });

    test("the destination options list the outlets that the source supplies with route OUTLET", async () => {
        const other = await newOutlet(OUTLET_PREFIX, "other");
        const trashed = await newOutlet(OUTLET_PREFIX, "trashed", { trashed: true });
        await prisma.outletWarehouse.create({ data: { outlet_id: trashed.id, warehouse_id: fx.source.id, priority: 2 } });
        void other;

        const options = await transfers.warehouseOptions({ purpose: "destination", source_warehouse: fx.source.slug }, MAKER);

        expect(options).toContainEqual({ slug: tp.slug, name: tp.name, type: [], route: "OUTLET" });
        expect(options).toContainEqual(expect.objectContaining({ slug: fx.destination.slug, route: "SUPPLY" }));
        expect(options.map((row) => row.slug)).not.toContain(other.slug);
        expect(options.map((row) => row.slug)).not.toContain(trashed.slug);
    });
});

describe("AC147: the outlet receives in one step, the source Warehouse records the difference (BR77)", () => {
    test("send 10, the outlet receives 9, the source records a loss of 1 that is approved: GOOD 10, outlet 9, transit 0", async () => {
        const dispatched = await sent(10);
        expect(await source()).toEqual({ qty: 10, reserved: 0 });
        expect(await inTransit()).toEqual({ qty: 10, reserved: 0 });

        // The receive approval switch is on (resetTransferPolicy): the outlet receipt still needs no approval.
        const received = await receiveAtOutlet(dispatched, 9);
        expect(received).toMatchObject({ status: "IN_TRANSIT" });
        expect(received.receipts).toHaveLength(1);
        expect(received.receipts?.[0]).toMatchObject({ status: "ACCEPTED", approval_required: false, items: [{ line_id: lineId(dispatched), qty: 9 }] });
        expect(received.items?.[0]).toMatchObject({ sent_qty: 10, received_qty: 9, free_qty: 1 });
        expect(await outletQty()).toBe(9);
        expect(await inTransit()).toEqual({ qty: 1, reserved: 0 });

        const recorded = await transfers.recordResolution(received.slug, {
            line_id: lineId(received), kind: "LOSS", qty: 1, reason: "Botol pecah", expected_version: received.version, idempotency_key: key(),
        }, SOURCE_USER);
        const loss = recorded.resolutions![0]!;
        const done = await transfers.approveLoss(recorded.slug, loss.id, act(), APPROVER);

        expect(done.status).toBe("COMPLETED");
        expect(await source()).toEqual({ qty: 10, reserved: 0 });
        expect(await outletQty()).toBe(9);
        expect(await inTransit()).toEqual({ qty: 0, reserved: 0 });
        const result = await card(fx.itemFg.id, { stock_condition: "GOOD", period_month: currentPeriodMonth(), period_month_to: currentPeriodMonth(), page: 1, take: 25, outlet: tp.slug });
        expect(result.items).toHaveLength(1);
        expect(result.items[0]).toMatchObject({ in_qty: 9, out_qty: 0, balance_qty: 9 });
        const movement = await prisma.itemStockMovement.findFirstOrThrow({ where: { outlet_id: tp.id } });
        expect(movement.stock_transfer_id).not.toBeNull();
    });

    test("the outlet receives 6, the source records a return of 4 and confirms it: the source gets 4 back", async () => {
        const dispatched = await sent(10);
        const received = await receiveAtOutlet(dispatched, 6);
        const recorded = await transfers.recordResolution(received.slug, {
            line_id: lineId(received), kind: "RETURN", qty: 4, reason: "Salah kirim", expected_version: received.version, idempotency_key: key(),
        }, SOURCE_USER);

        const done = await transfers.confirmReturn(recorded.slug, recorded.resolutions![0]!.id, act(), SOURCE_USER);

        expect(done.status).toBe("COMPLETED");
        expect(await source()).toEqual({ qty: 14, reserved: 0 });
        expect(await outletQty()).toBe(6);
        expect(await inTransit()).toEqual({ qty: 0, reserved: 0 });
    });

    test("the outlet receives in two steps and the second step closes the transfer", async () => {
        const dispatched = await sent(10);
        const first = await receiveAtOutlet(dispatched, 4);
        expect(first.status).toBe("IN_TRANSIT");

        const second = await receiveAtOutlet(first, 6);

        expect(second.status).toBe("COMPLETED");
        expect(second.receipts).toHaveLength(2);
        expect(await outletQty()).toBe(10);
        expect(await inTransit()).toEqual({ qty: 0, reserved: 0 });
    });

    test("an identical replay returns the first result and posts once; the same key with another quantity is a 409 (T08)", async () => {
        const dispatched = await sent(10);
        const body = { expected_version: dispatched.version, lines: [{ item_id: fx.itemFg.id, received_qty: 9 }], idempotency_key: key() };
        await rawTransfers.outletReceipt(dispatched.slug, body, OUTLET_ACTOR);

        const again = await rawTransfers.outletReceipt(dispatched.slug, body, OUTLET_ACTOR);

        expect(again.replayed).toBe(true);
        expect(await outletQty()).toBe(9);
        await expect(rawTransfers.outletReceipt(dispatched.slug, { ...body, lines: [{ item_id: fx.itemFg.id, received_qty: 8 }] }, OUTLET_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("the outlet receipt refuses a stale version, a quantity above the free difference, an unknown item, and a wrong status", async () => {
        const t = await ready(10);
        await expect(receiveAtOutlet(t, 5)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        const dispatched = await transfers.send(t.slug, act(), MAKER);

        await expect(rawTransfers.outletReceipt(dispatched.slug, { expected_version: dispatched.version - 1, lines: [{ item_id: fx.itemFg.id, received_qty: 5 }], idempotency_key: key() }, OUTLET_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        await expect(receiveAtOutlet(dispatched, 11)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        await expect(rawTransfers.outletReceipt(dispatched.slug, { expected_version: dispatched.version, lines: [{ item_id: crypto.randomUUID(), received_qty: 5 }], idempotency_key: key() }, OUTLET_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        expect(await outletQty()).toBe(0);
        expect(await inTransit()).toEqual({ qty: 10, reserved: 0 });
    });

    test("an outlet that went to Trash refuses the receipt and nothing moves", async () => {
        const dispatched = await sent(10);
        await prisma.outlet.update({ where: { id: tp.id }, data: { deleted_at: new Date() } });

        await expect(receiveAtOutlet(dispatched, 10)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });

        expect(await inTransit()).toEqual({ qty: 10, reserved: 0 });
        expect(await statusOf(dispatched.slug)).toBe("IN_TRANSIT");
    });

    test("the Warehouse receipt steps do not apply to a Kiriman to an outlet", async () => {
        const dispatched = await sent(10);

        await expect(transfers.saveReceipt(dispatched.slug, { items: [{ line_id: lineId(dispatched), qty: 10 }], expected_version: dispatched.version, idempotency_key: key() }, SOURCE_USER))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        expect(await inTransit()).toEqual({ qty: 10, reserved: 0 });
    });

    test("S05: the outlet step needs the outlet key, and a Warehouse to Warehouse transfer has no outlet step", async () => {
        const dispatched = await sent(10);

        await expect(receiveAtOutlet(dispatched, 10, SOURCE_USER)).rejects.toMatchObject({ statusCode: 403 });
        await expect(receiveAtOutlet(dispatched, 10, OTHER)).rejects.toMatchObject({ statusCode: 403 });
        await seedItemStock(fx.itemFg, "FG", fx.fgWarehouses.source.id, 5);
        const plain = await transfers.create({
            entity_type: "FG", source_warehouse_slug: fx.fgWarehouses.source.slug, destination_warehouse_slug: fx.fgWarehouses.destination.slug,
            items: [{ item_id: fx.itemFg.id, qty: 1 }], idempotency_key: key(),
        }, MAKER);
        const unknown = { expected_version: 1, lines: [{ item_id: fx.itemFg.id, received_qty: 1 }], idempotency_key: key() };

        await expect(rawTransfers.outletReceipt(plain.slug, unknown, OUTLET_ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(rawTransfers.outletReceipt("trf-tidak-ada", unknown, OUTLET_ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        expect(await outletQty()).toBe(0);
    });

    test("the difference of a Kiriman needs the Warehouse scope of the source", async () => {
        const dispatched = await sent(10);
        const received = await receiveAtOutlet(dispatched, 9);
        const away = actorOf("bbbbbbbb-0000-0000-0000-0000000012a4", "t12-away@test.local", [W.transferReceive, `warehouse:read:${fx.destination.slug}`]);

        await expect(transfers.recordResolution(received.slug, {
            line_id: lineId(received), kind: "LOSS", qty: 1, reason: "Botol pecah", expected_version: received.version, idempotency_key: key(),
        }, away)).rejects.toMatchObject({ statusCode: 404 });
    });
});

// F1 (security review, S13, D12, AB35, BR77): the source Warehouse records the difference of a Kiriman only after the outlet receipt. A
// Kiriman that never arrives has one path: the outlet records a receipt of 0, then the source records the whole difference as a loss.
describe("AB35 F1: a Kiriman difference is recorded after the first outlet receipt (BR77)", () => {
    const record = (t: ResponseStockTransferDTO, kind: "LOSS" | "RETURN", qty: number, actor = SOURCE_USER) =>
        transfers.recordResolution(t.slug, { line_id: lineId(t), kind, qty, reason: "Tidak sampai", expected_version: t.version, idempotency_key: key() }, actor);

    test("the source Warehouse records a LOSS or a RETURN before any outlet receipt: 409, no resolution row, nothing posts", async () => {
        const dispatched = await sent(10);

        await expect(record(dispatched, "LOSS", 10)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        await expect(record(dispatched, "RETURN", 10)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });

        expect(await prisma.stockTransferResolution.count({ where: { transfer_id: (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: dispatched.slug } })).id } })).toBe(0);
        expect(await inTransit()).toEqual({ qty: 10, reserved: 0 });
        expect(await statusOf(dispatched.slug)).toBe("IN_TRANSIT");
        // After one outlet receipt the same call passes.
        const received = await receiveAtOutlet(dispatched, 1);
        const recorded = await record(received, "LOSS", 9);
        expect(recorded.resolutions).toHaveLength(1);
    });

    test("a Kiriman that never arrives: the outlet receipt of 0, then a loss of 10 approved leaves transit 0, outlet 0, source unchanged", async () => {
        const dispatched = await sent(10);

        const zero = await receiveAtOutlet(dispatched, 0);

        expect(ResponseStockTransferSchema.safeParse(zero).success).toBe(true);
        expect(zero.status).toBe("IN_TRANSIT");
        expect(zero.receipts).toHaveLength(1);
        expect(zero.receipts?.[0]).toMatchObject({ status: "ACCEPTED", approval_required: false, items: [] });
        expect(zero.items?.[0]).toMatchObject({ sent_qty: 10, received_qty: 0, free_qty: 10 });
        expect(await outletQty()).toBe(0);
        expect(await inTransit()).toEqual({ qty: 10, reserved: 0 });

        const recorded = await record(zero, "LOSS", 10);
        const done = await transfers.approveLoss(recorded.slug, recorded.resolutions![0]!.id, act(), APPROVER);

        expect(done.status).toBe("COMPLETED");
        expect(await inTransit()).toEqual({ qty: 0, reserved: 0 });
        expect(await outletQty()).toBe(0);
        expect(await source()).toEqual({ qty: 10, reserved: 0 });
    });

    test("a receipt of 0 is the first receipt only: after one receipt, an all-zero receipt answers 400", async () => {
        const dispatched = await sent(10);
        const first = await receiveAtOutlet(dispatched, 4);

        await expect(receiveAtOutlet(first, 0)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });

        expect(await outletQty()).toBe(4);
    });

    test("a receipt of 0 replays once: the second call returns the first result and writes one receipt row", async () => {
        const dispatched = await sent(10);
        const body = { expected_version: dispatched.version, lines: [{ item_id: fx.itemFg.id, received_qty: 0 }], idempotency_key: key() };
        await rawTransfers.outletReceipt(dispatched.slug, body, OUTLET_ACTOR);

        const again = await rawTransfers.outletReceipt(dispatched.slug, body, OUTLET_ACTOR);

        expect(again.replayed).toBe(true);
        expect(await prisma.stockTransferReceipt.count({ where: { transfer: { slug: dispatched.slug } } })).toBe(1);
    });
});

// F2 (security review, S05, API1): the Warehouse visibility check runs before the step state, so an out-of-scope actor never learns that a
// slug is a Kiriman.
describe("F2: a Warehouse receipt step on a Kiriman answers the scope reply before the state reply (S05)", () => {
    test("an actor scoped to another Warehouse gets 404 on the receipt save and the receipt approve; the source scope gets 409", async () => {
        const dispatched = await sent(10);
        const away = actorOf("bbbbbbbb-0000-0000-0000-0000000012a5", "t12-away2@test.local", [W.transferReceive, W.transferApproveReceive, `warehouse:read:${fx.destination.slug}`]);
        const home = actorOf("bbbbbbbb-0000-0000-0000-0000000012a6", "t12-home@test.local", [W.transferReceive, W.transferApproveReceive, `warehouse:read:${fx.source.slug}`]);
        const save = (actor: typeof away) => transfers.saveReceipt(dispatched.slug, { items: [{ line_id: lineId(dispatched), qty: 10 }], expected_version: dispatched.version, idempotency_key: key() }, actor);
        const approve = (actor: typeof away) => rawTransfers.approveReceipt(dispatched.slug, crypto.randomUUID(), { expected_version: dispatched.version, idempotency_key: key() }, actor);

        await expect(save(away)).rejects.toMatchObject({ statusCode: 404 });
        await expect(approve(away)).rejects.toMatchObject({ statusCode: 404 });
        await expect(save(home)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        await expect(approve(home)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        expect(await inTransit()).toEqual({ qty: 10, reserved: 0 });
    });
});

describe("AC148: no other transfer touches an outlet (BR79)", () => {
    test("AB36: a Kiriman to an outlet that the Warehouse does not supply is refused and nothing is reserved (a new Terima Retur Outlet: outlet-return.create.test.ts AB36)", async () => {
        await prisma.outletWarehouse.deleteMany({ where: { outlet_id: tp.id } });

        await expect(draft(10)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_ROUTE_INVALID" });

        expect(await source()).toEqual({ qty: 20, reserved: 0 });
        expect(await transferCount()).toBe(0);
    });

    test("a line with RETURN or REJECT, and an RM document, are refused", async () => {
        for (const stock_condition of ["RETURN", "REJECT"] as const) {
            await expect(draft(5, { items: [{ item_id: fx.itemFg.id, qty: 5, stock_condition }] }))
                .rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });
        }
        await expect(draft(5, { entity_type: "RM", items: [{ item_id: fx.itemRm.id, qty: 5 }] }))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });

        expect(await transferCount()).toBe(0);
        expect(await source()).toEqual({ qty: 20, reserved: 0 });
    });

    test("an outlet to an outlet transfer, an unknown outlet, and an outlet in Trash are refused", async () => {
        const other = await newOutlet(OUTLET_PREFIX, "other");
        const trashed = await newOutlet(OUTLET_PREFIX, "trashed", { trashed: true });
        await prisma.outletWarehouse.create({ data: { outlet_id: trashed.id, warehouse_id: fx.source.id, priority: 2 } });

        await expect(transfers.create(draftBody(5, { source_warehouse_slug: undefined, source_outlet_slug: other.slug }), MAKER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_ROUTE_INVALID" });
        await expect(draft(5, { destination_outlet_slug: "osh-tidak-ada" })).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        await expect(draft(5, { destination_outlet_slug: trashed.slug })).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });

        expect(await transferCount()).toBe(0);
    });

    test("an edit to an outlet that the source does not supply is refused and keeps the draft", async () => {
        const t = await draft(10);
        const other = await newOutlet(OUTLET_PREFIX, "other");

        await expect(transfers.edit(t.slug, { ...draftBody(10, { destination_outlet_slug: other.slug }), expected_version: t.version }, MAKER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_ROUTE_INVALID" });

        expect(await source()).toEqual({ qty: 20, reserved: 10 });
        expect((await transfers.detail(t.slug, MAKER)).destination).toMatchObject({ slug: tp.slug });
    });

    test("the supply route is read again at Submit and at Send, after the locks", async () => {
        const draftOne = await draft(10);
        await prisma.outletWarehouse.deleteMany({ where: { outlet_id: tp.id } });
        await expect(transfers.submit(draftOne.slug, act(), MAKER)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_ROUTE_INVALID" });
        await transfers.cancel(draftOne.slug, act({ reason: "Uji" }), MAKER);

        await prisma.outletWarehouse.create({ data: { outlet_id: tp.id, warehouse_id: fx.source.id, priority: 1 } });
        const t = await ready(10);
        await prisma.outletWarehouse.deleteMany({ where: { outlet_id: tp.id } });

        await expect(transfers.send(t.slug, act(), MAKER)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_ROUTE_INVALID" });
        expect(await inTransit()).toEqual({ qty: 0, reserved: 0 });
        expect(await statusOf(t.slug)).toBe("READY_TO_SEND");
    });
});

describe("AC162: the opname freeze of the source blocks the Warehouse side of a Kiriman, not the outlet (BR86)", () => {
    test("an active opname at the source refuses Send and no balance changes; an adjust at the outlet still posts", async () => {
        const t = await ready(10);
        await startItemOpname(fx.source.id, pj);

        await expect(transfers.send(t.slug, act(), MAKER)).rejects.toMatchObject(FROZEN);

        expect(await source()).toEqual({ qty: 20, reserved: 10 });
        expect(await inTransit()).toEqual({ qty: 0, reserved: 0 });
        expect(await statusOf(t.slug)).toBe("READY_TO_SEND");
        await postOutletStock(tp.id, [{ itemId: fx.itemFg.id, delta: 3 }]);
        const posted = await adjust({ item_id: fx.itemFg.id, outlet_slug: tp.slug, qty: 2, reason: "Koreksi saat opname", idempotency_key: key() }, { id: TEST_STAFF_ID, email: "t12-adjust@test.local" });
        expect(posted.data).toBeDefined();
        expect(await outletQty()).toBe(5);
    });

    test("an active opname at the source refuses a new Kiriman draft", async () => {
        await startItemOpname(fx.source.id, pj);

        await expect(draft(10)).rejects.toMatchObject(FROZEN);

        expect(await transferCount()).toBe(0);
    });
});

// ─── Routes (AC161): the Warehouse key and scope, the outlet key, and 401 ───────────────────────────────────────────
const tokenWith = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
const call = (method: string, path: string, token: string | null, body?: unknown) =>
    app.request(`${BASE}${path === "/" ? "" : path}`, {
        method,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
const json = async (res: Response) => (await res.json()) as { data?: ResponseStockTransferDTO; code?: string; message?: string };

describe("AC161: the Kiriman routes need the Warehouse key and the scope of the source (BR85)", () => {
    test("a Warehouse user without the scope of the source cannot create a Kiriman; with the scope it can", async () => {
        const outside = await tokenWith([W.transferWrite, `warehouse:read:${fx.destination.slug}`]);
        const inside = await tokenWith([W.transferWrite, `warehouse:read:${fx.source.slug}`]);

        const refused = await call("POST", "/", outside, draftBody(10));
        const created = await call("POST", "/", inside, draftBody(10));

        expect(refused.status).toBe(400);
        expect(created.status).toBe(201);
        expect((await json(created)).data?.destination).toMatchObject({ kind: "OUTLET", slug: tp.slug });
        expect(await transferCount()).toBe(1);
    });

    test("a token without the Warehouse key and without the outlet key answers 403, and no token answers 401", async () => {
        const bare = await tokenWith([W.read]);

        expect((await call("POST", "/", bare, draftBody(10))).status).toBe(403);
        expect((await call("POST", "/", null, draftBody(10))).status).toBe(401);
        expect(await transferCount()).toBe(0);
    });

    test("the outlet key passes the route but never acts on a Warehouse step: create, edit, cancel, reduce, send, and confirm answer 403", async () => {
        const t = await draft(10);
        const outletOnly = await tokenWith([W.read, O_TRANSFER]);
        const body = { expected_version: t.version, idempotency_key: key() };

        const responses = await Promise.all([
            call("POST", "/", outletOnly, draftBody(5)),
            call("PUT", `/${t.slug}`, outletOnly, { ...draftBody(5), expected_version: t.version }),
            call("POST", `/${t.slug}/cancel`, outletOnly, { ...body, reason: "Uji" }),
            call("POST", `/${t.slug}/reservation-reductions`, outletOnly, { ...body, reason: "Uji", lines: [{ line_id: lineId(t), reserved_qty: 5 }] }),
            call("POST", `/${t.slug}/send`, outletOnly, body),
            call("POST", `/${t.slug}/resolutions/${crypto.randomUUID()}/confirm`, outletOnly, body),
        ]);

        expect(responses.map((res) => res.status)).toEqual([403, 403, 403, 403, 403, 403]);
        expect(await statusOf(t.slug)).toBe("DRAFT");
        expect(await source()).toEqual({ qty: 20, reserved: 10 });
        expect(await transferCount()).toBe(1);
    });

    test("a Warehouse key without the scope of the source answers 404 on a Kiriman step, like a missing slug", async () => {
        const t = await draft(10);
        const outside = await tokenWith([W.transferWrite, `warehouse:read:${fx.destination.slug}`]);

        const res = await call("POST", `/${t.slug}/cancel`, outside, { expected_version: t.version, idempotency_key: key(), reason: "Uji" });

        expect(res.status).toBe(404);
        expect(await statusOf(t.slug)).toBe("DRAFT");
    });

    test("the outlet receipt route: 201 with the outlet key (200 on replay), 403 with a Warehouse key, 401 without a token, 422 for a bad body", async () => {
        const dispatched = await sent(10);
        const path = `/${dispatched.slug}/outlet-receipt`;
        const body = { expected_version: dispatched.version, lines: [{ item_id: fx.itemFg.id, received_qty: 9 }], idempotency_key: key() };
        const warehouseKeys = await tokenWith([W.read, W.transferReceive, W.transferApproveReceive]);

        expect((await call("POST", path, warehouseKeys, body)).status).toBe(403);
        expect((await call("POST", path, null, body)).status).toBe(401);
        expect((await call("POST", path, await tokenWith([O_TRANSFER]), { ...body, lines: [] })).status).toBe(422);
        const ok = await call("POST", path, await tokenWith([O_TRANSFER]), body);

        expect(ok.status).toBe(201);
        expect((await json(ok)).data).toMatchObject({ status: "IN_TRANSIT" });
        expect(await outletQty()).toBe(9);
        const log = await prisma.loggingActivity.count({ where: { activity: "CREATE", description: { contains: dispatched.document_number } } });
        expect(log).toBe(1);
        const replay = await call("POST", path, await tokenWith([O_TRANSFER]), body);
        expect(replay.status).toBe(200);
        expect((await json(replay)).data?.replayed).toBe(true);
        expect(await prisma.loggingActivity.count({ where: { activity: "CREATE", description: { contains: dispatched.document_number } } })).toBe(1);
    });
});
