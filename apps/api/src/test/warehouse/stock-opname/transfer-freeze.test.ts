import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as countService from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import * as decisionService from "../../../modules/application/warehouse/stock-opname/decision/decision.service.js";
import { transfers } from "../../fixtures/transfer-api.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { actorOf, cleanupTransferFixtures, newLegacyTransfer, seedFgStock, seedTransferFixture, TRF_PREFIX, type TransferFixture } from "../../fixtures/transfer.js";
import { PERM, actorOf as opnameActorOf, cleanupOpnames, cleanupRbacFixtures, createPerson, createPlanRow, type Person } from "./fixtures.js";

// BR9, AB3 (stock opname) against the warehouse transfer (BR32, Lock order): every transfer step that posts takes the
// Warehouse share lock (lockWarehouses → lockStockWarehouse), then postStockEntries runs the freeze guard.
// The transfers are LEGACY documents written by the fixture: the freeze guard of the old ledger stays until S7c2 (A30, BR49).
const PREFIX = "sotf";
const maker = actorOf("dddddddd-0000-0000-0000-0000000000b1", "sotf-maker@test.local");
const preparer = actorOf("dddddddd-0000-0000-0000-0000000000b2", "sotf-prep@test.local");
const approver = actorOf("dddddddd-0000-0000-0000-0000000000b3", "sotf-approver@test.local");
const receiver = actorOf("dddddddd-0000-0000-0000-0000000000b4", "sotf-receiver@test.local");
const all = { all: true } as const;
const NOV20 = new Date("2026-11-20T03:00:00.000Z");

let fx: TransferFixture;
let transit: { id: string };
let pj: Person;

async function clean() {
    await cleanupOpnames(TRF_PREFIX);
    await cleanupTransferFixtures();
    await resetTransferPolicy();
}

beforeEach(async () => {
    await cleanupRbacFixtures(PREFIX);
    await clean();
    transit = await ensureSystemWarehouse();
    fx = await seedTransferFixture();
    pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write]);
});
afterEach(async () => {
    await clean();
    await cleanupRbacFixtures(PREFIX);
});

const key = () => crypto.randomUUID();
const act = (expected_version: number) => ({ expected_version, idempotency_key: key() });

/** Moves an FG transfer to READY_TO_SEND: no step up to here posts stock. */
async function readyToSend(qty: number) {
    const draft = await newLegacyTransfer({
        entity_type: "FG", source: fx.fgWarehouses.source, destination: fx.fgWarehouses.destination, actor: maker, lines: [{ item_id: fx.fg.id, qty }],
    });
    const packing = await transfers.submit(draft.slug, act(1), maker);
    const prepared = await transfers.prepare(packing.slug, { items: [{ line_id: packing.items![0]!.id, prepared_qty: qty }], idempotency_key: key() }, preparer);
    const pending = await transfers.requestSend(packing.slug, act(prepared.version), preparer);
    return transfers.approveSend(packing.slug, act(pending.version), approver);
}

async function startOpname(warehouseId: string) {
    const row = await createPlanRow({ warehouseId, pjId: pj.id });
    await countService.start(row.slug, opnameActorOf(pj), all, NOV20);
    return row;
}

const cancelOpname = (slug: string) => decisionService.cancel(slug, { reason: "Uji freeze transfer" }, opnameActorOf(pj), all);
const fgQty = async (locationId: string) => (await prisma.fGStock.aggregate({ where: { fg_id: fx.fg.id, location_id: locationId }, _sum: { qty: true } }))._sum.qty ?? 0;
const movements = (locationId: string) => prisma.stockMovement.count({ where: { entity_id: fx.fg.id, location_id: locationId } });

describe("transfer steps against a counting opname (BR9, AB3)", () => {
    test("the send that posts OUT of the counting Warehouse answers 409 and moves no balance; it succeeds after the cancel", async () => {
        await seedFgStock(fx.fg.id, fx.fgWarehouses.source.id, 50);
        const ready = await readyToSend(12);
        const opname = await startOpname(fx.fgWarehouses.source.id);

        await expect(transfers.send(ready.slug, act(ready.version), approver))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN", message: expect.stringContaining(opname.document_number) });
        expect(await fgQty(fx.fgWarehouses.source.id)).toBe(50);
        expect(await fgQty(transit.id)).toBe(0);
        expect(await movements(transit.id)).toBe(0);
        expect(await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: ready.slug }, select: { status: true } })).toMatchObject({ status: "READY_TO_SEND" });

        await cancelOpname(opname.slug);
        const sent = await transfers.send(ready.slug, act(ready.version), approver);

        expect(sent.status).toBe("IN_TRANSIT");
        expect(await fgQty(fx.fgWarehouses.source.id)).toBe(38);
        expect(await fgQty(transit.id)).toBe(12);
    });

    test("the receipt approval that posts INTO the counting Warehouse answers 409 and moves no balance; it succeeds after the cancel", async () => {
        await seedFgStock(fx.fg.id, fx.fgWarehouses.source.id, 50);
        const ready = await readyToSend(12);
        const sent = await transfers.send(ready.slug, act(ready.version), approver);
        const line = sent.items![0]!.id;
        const saved = await transfers.saveReceipt(sent.slug, { items: [{ line_id: line, qty: 12 }], expected_version: sent.version, idempotency_key: key() }, receiver);
        const pending = await prisma.stockTransferReceipt.findFirstOrThrow({ where: { transfer: { slug: sent.slug }, status: "PENDING_APPROVAL" } });
        const opname = await startOpname(fx.fgWarehouses.destination.id);

        await expect(transfers.approveReceipt(sent.slug, pending.id, act(saved.version), approver))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN", message: expect.stringContaining(opname.document_number) });
        expect(await fgQty(fx.fgWarehouses.destination.id)).toBe(0);
        expect(await fgQty(transit.id)).toBe(12);
        expect(await prisma.stockTransferReceipt.findUniqueOrThrow({ where: { id: pending.id }, select: { status: true } })).toMatchObject({ status: "PENDING_APPROVAL" });

        await cancelOpname(opname.slug);
        const done = await transfers.approveReceipt(sent.slug, pending.id, act(saved.version), approver);

        expect(done.receipts?.[0]).toMatchObject({ status: "ACCEPTED" });
        expect(await fgQty(fx.fgWarehouses.destination.id)).toBe(12);
        expect(await fgQty(transit.id)).toBe(0);
    });

    test("an opname at an unrelated Warehouse does not stop the send", async () => {
        await seedFgStock(fx.fg.id, fx.fgWarehouses.source.id, 50);
        const ready = await readyToSend(12);
        await startOpname(fx.fgWarehouses.destination.id);

        const sent = await transfers.send(ready.slug, act(ready.version), approver);

        expect(sent.status).toBe("IN_TRANSIT");
        expect(await fgQty(fx.fgWarehouses.source.id)).toBe(38);
    });
});
