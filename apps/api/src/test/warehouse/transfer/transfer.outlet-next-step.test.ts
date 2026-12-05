import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import { QueryStockTransferSchema, type ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { rawTransfers, transfers } from "../../fixtures/transfer-api.js";
import { MAKER, OTHER, TRF_PREFIX, actorOf, cleanupTransferFixtures, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { newOutlet, type OutletFixture } from "../item-stock/outlet/outlet.fixture.js";
import { cleanupOpnames } from "../stock-opname/fixtures.js";

// The outlet receipt of a Kiriman in transit as a next step (README BR16, BR77, BR85; transfer flow.md → S7f delta). The step has the code
// RECEIVE (the contract has no outlet code) and the label "Terima di outlet". The outlet key takes it, with no Warehouse scope. It is open
// until the first outlet receipt; after that the source Warehouse records the difference with its own RECEIVE step. Real Postgres.

const OUTLET_PREFIX = "ons-";
const W = PERMISSIONS.warehouse;
const O_TRANSFER = PERMISSIONS.outlet.itemStockTransfer;
const O_READ = PERMISSIONS.outlet.itemStockRead;
const STEP_LABEL = "Terima di outlet";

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
const outletStep = async (slug: string, actor = OUTLET_ACTOR) => (await stepsOf(slug, actor)).find((step) => step.label === STEP_LABEL);
const tasksOf = async (actor: typeof OUTLET_ACTOR) =>
    (await transfers.list(QueryStockTransferSchema.parse({ status_group: "my_tasks", take: 500 }), actor)).items.map((row) => row.slug);

describe("the outlet receipt step on the detail", () => {
    test("a Kiriman in transit shows RECEIVE 'Terima di outlet' at the outlet, and the holder of the outlet transfer key can act", async () => {
        const t = await sent(5);

        const step = await outletStep(t.slug);

        expect(step).toEqual({
            code: "RECEIVE", label: STEP_LABEL, peran: "Staf Gudang",
            warehouse: { slug: tp.slug, name: tp.name }, can_act: true, reason: null,
        });
        // The source Warehouse has no difference to record before the first outlet receipt.
        expect((await stepsOf(t.slug)).filter((item) => item.code === "RECEIVE")).toHaveLength(1);
    });

    test("an actor without the outlet transfer key sees the step with NO_PERMISSION: the outlet read key, and a Warehouse receive key", async () => {
        const t = await sent(5);

        expect(await outletStep(t.slug, OUTLET_READER)).toMatchObject({ can_act: false, reason: "NO_PERMISSION" });
        expect(await outletStep(t.slug, SOURCE_USER)).toMatchObject({ can_act: false, reason: "NO_PERMISSION" });
    });

    test("the step does not exist before Send, and not after the first outlet receipt", async () => {
        const ready = await readyToSend(5);
        expect(await outletStep(ready.slug)).toBeUndefined();

        const t = await transfers.send(ready.slug, act(), MAKER);
        await receiveAtOutlet(t, 3);

        expect(await outletStep(t.slug)).toBeUndefined();
        // The remaining 2 is a difference now: the source Warehouse records it with its own RECEIVE step.
        const afterwards = await stepsOf(t.slug, SOURCE_USER);
        expect(afterwards.find((step) => step.code === "RECEIVE")).toMatchObject({ label: "Catat penerimaan", can_act: true, warehouse: { slug: fx.source.slug } });
    });
});

describe("the outlet receipt step in Perlu Tindakan Saya (my_tasks)", () => {
    test("the holder of the outlet transfer key sees the Kiriman, and nobody else does", async () => {
        const t = await sent(5);

        expect(await tasksOf(OUTLET_ACTOR)).toEqual([t.slug]);
        expect(await tasksOf(OUTLET_READER)).toEqual([]);
        expect(await tasksOf(SOURCE_USER)).toEqual([]);
    });

    test("after a partial outlet receipt the task moves from the outlet to the source Warehouse", async () => {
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
