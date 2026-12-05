import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import { QueryStockTransferSchema, type ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { rawTransfers, transfers } from "../../fixtures/transfer-api.js";
import { MAKER, OTHER, TRF_PREFIX, actorOf, cleanupTransferFixtures, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { newOutlet, type OutletFixture } from "../item-stock/outlet/outlet.fixture.js";
import { cleanupOpnames } from "../stock-opname/fixtures.js";

// A Kiriman to an outlet has no next step for the outlet side (README BR16, BR77; item-stock flow.md → S7f delta → My tasks, ARC 2026-12-06).
// The shared next-step roles have no outlet role, and the task link opens the Gudang page, which an outlet-only user cannot open. The source
// Warehouse keeps its S7c1 steps: after the first outlet receipt it records the difference with RECEIVE "Catat penerimaan". Real Postgres.

const OUTLET_PREFIX = "ons-";
const W = PERMISSIONS.warehouse;
const O_TRANSFER = PERMISSIONS.outlet.itemStockTransfer;
const O_READ = PERMISSIONS.outlet.itemStockRead;

const OUTLET_ACTOR = actorOf("bbbbbbbb-0000-0000-0000-0000000014b1", "t14-ons-outlet@test.local", [O_READ, O_TRANSFER]);
const OUTLET_READER = actorOf("bbbbbbbb-0000-0000-0000-0000000014b2", "t14-ons-reader@test.local", [O_READ]);
const SOURCE_USER = actorOf("bbbbbbbb-0000-0000-0000-0000000014b3", "t14-ons-source@test.local", [W.read, W.transferReceive, W.transferSend]);

let fx: TransferFixture;
let tp: OutletFixture;

async function clean() {
    const ofOutlet = { destination_outlet: { slug: { startsWith: OUTLET_PREFIX } } };
    const owned = { outlet: { slug: { startsWith: OUTLET_PREFIX } } };
    await prisma.itemStockMovement.deleteMany({ where: { OR: [owned, { stock_transfer: ofOutlet }] } });
    await prisma.stockTransferEvent.deleteMany({ where: { transfer: ofOutlet } });
    await prisma.stockTransferResolution.deleteMany({ where: { transfer: ofOutlet } });
    await prisma.stockTransferReceiptItem.deleteMany({ where: { receipt: { transfer: ofOutlet } } });
    await prisma.stockTransferReceipt.deleteMany({ where: { transfer: ofOutlet } });
    await prisma.stockTransferItem.deleteMany({ where: { transfer: ofOutlet } });
    await prisma.stockTransfer.deleteMany({ where: ofOutlet });
    await prisma.itemStockBalance.deleteMany({ where: owned });
    await prisma.outletWarehouse.deleteMany({ where: owned });
    await cleanupOpnames(TRF_PREFIX);
    await cleanupTransferFixtures();
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: OUTLET_PREFIX } } });
    await resetTransferPolicy();
}

beforeEach(async () => {
    await clean();
    await ensureSystemWarehouse();
    fx = await seedTransferFixture();
    tp = await newOutlet(OUTLET_PREFIX, "tp");
    await prisma.outletWarehouse.create({ data: { outlet_id: tp.id, warehouse_id: fx.source.id, priority: 1 } });
    await seedItemStock(fx.itemFg, "FG", fx.source.id, 20);
});
afterEach(clean);

const key = () => crypto.randomUUID();
const act = () => ({ idempotency_key: key() });
const lineId = (t: ResponseStockTransferDTO) => (t.items ?? [])[0]!.id;

/** A Kiriman of `qty` at READY_TO_SEND (send approval on), then sent: IN_TRANSIT. */
async function readyToSend(qty: number): Promise<ResponseStockTransferDTO> {
    const created = await transfers.create({
        entity_type: "FG", source_warehouse_slug: fx.source.slug, destination_outlet_slug: tp.slug,
        items: [{ item_id: fx.itemFg.id, qty }], idempotency_key: key(),
    }, MAKER);
    const packing = await transfers.submit(created.slug, act(), MAKER);
    const prepared = await transfers.prepare(packing.slug, { items: [{ line_id: lineId(packing), prepared_qty: qty }], idempotency_key: key() }, MAKER);
    const pending = await transfers.requestSend(prepared.slug, act(), MAKER);
    return transfers.approveSend(pending.slug, act(), OTHER);
}
const sent = async (qty: number) => transfers.send((await readyToSend(qty)).slug, act(), MAKER);
const receiveAtOutlet = async (t: ResponseStockTransferDTO, qty: number) => {
    const current = await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: t.slug }, select: { version: true } });
    return rawTransfers.outletReceipt(t.slug, { expected_version: current.version, lines: [{ item_id: fx.itemFg.id, received_qty: qty }], idempotency_key: key() }, OUTLET_ACTOR);
};

const stepsOf = async (slug: string, actor = OUTLET_ACTOR) => (await transfers.detail(slug, actor)).next_steps ?? [];
const tasksOf = async (actor: typeof OUTLET_ACTOR) =>
    (await transfers.list(QueryStockTransferSchema.parse({ status_group: "my_tasks", take: 500 }), actor)).items.map((row) => row.slug);

describe("a Kiriman to an outlet on the detail has no outlet step", () => {
    test("a Kiriman in transit has no next step for an outlet-only actor, and none for the source Warehouse before the first outlet receipt", async () => {
        const t = await sent(5);

        expect(await stepsOf(t.slug, OUTLET_ACTOR)).toEqual([]);
        expect(await stepsOf(t.slug, OUTLET_READER)).toEqual([]);
        expect(await stepsOf(t.slug, SOURCE_USER)).toEqual([]);
    });

    test("after the first outlet receipt the outlet side still has no step, and the source Warehouse records the difference as in S7c1", async () => {
        const t = await sent(5);

        await receiveAtOutlet(t, 3);

        // The only step is the source Warehouse's RECEIVE; an outlet-only actor sees it and cannot take it.
        expect(await stepsOf(t.slug, OUTLET_ACTOR)).toMatchObject([
            { code: "RECEIVE", label: "Catat penerimaan", can_act: false, reason: "NO_PERMISSION", warehouse: { slug: fx.source.slug } },
        ]);
        expect(await stepsOf(t.slug, SOURCE_USER)).toMatchObject([{
            code: "RECEIVE", label: "Catat penerimaan", peran: "Staf Gudang",
            warehouse: { slug: fx.source.slug }, can_act: true, reason: null,
        }]);
    });

    test("a Kiriman before Send shows only the S7c1 step SEND, which the outlet actor cannot take", async () => {
        const ready = await readyToSend(5);

        expect(await stepsOf(ready.slug, OUTLET_ACTOR)).toMatchObject([{ code: "SEND", can_act: false, reason: "NO_PERMISSION" }]);
        expect(await stepsOf(ready.slug, SOURCE_USER)).toMatchObject([{ code: "SEND", can_act: true, reason: null }]);
    });
});

describe("a Kiriman to an outlet in Perlu Tindakan Saya (my_tasks)", () => {
    test("a Kiriman in transit is no task for an outlet-only actor, and none for the source Warehouse before the first outlet receipt", async () => {
        await sent(5);

        expect(await tasksOf(OUTLET_ACTOR)).toEqual([]);
        expect(await tasksOf(OUTLET_READER)).toEqual([]);
        expect(await tasksOf(SOURCE_USER)).toEqual([]);
    });

    test("after a partial outlet receipt the task is the source Warehouse's only", async () => {
        const t = await sent(5);

        await receiveAtOutlet(t, 3);

        expect(await tasksOf(OUTLET_ACTOR)).toEqual([]);
        expect(await tasksOf(SOURCE_USER)).toEqual([t.slug]);
    });

    test("a Kiriman before Send is no outlet task", async () => {
        await readyToSend(5);

        expect(await tasksOf(OUTLET_ACTOR)).toEqual([]);
    });
});
