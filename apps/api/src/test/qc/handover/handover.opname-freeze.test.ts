import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as handoverService from "../../../modules/application/qc/handover/handover.service.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { balanceOf, cleanupQcIncoming, jakartaDate, jakartaPeriod, LOCAL_PURCHASE_KEYS, staffActor } from "../incoming/incoming.fixture.js";
import { lotState, seedCountedLot, type CountedLot } from "../qc-flow.fixture.js";
import { createPlanRow } from "../../warehouse/stock-opname/fixtures.js";

// AC12, AC13 (BR9): a QC handover receive posts into the destination Warehouse, so a stock opname there freezes it.
async function cleanup() {
    await prisma.stockOpnameDecision.deleteMany();
    await prisma.stockOpnameItem.deleteMany();
    await prisma.stockOpname.deleteMany();
    await cleanupQcIncoming();
}

beforeEach(cleanup);
afterEach(async () => {
    setSystemTime();
    await cleanup();
});

const KEYS = [
    PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite, PERMISSIONS.qc.handoverSubmit, PERMISSIONS.qc.handoverApproveQc,
    PERMISSIONS.qc.handoverApproveRm, PERMISSIONS.qc.handoverReceive, PERMISSIONS.qc.handoverReverse, ...LOCAL_PURCHASE_KEYS,
];
const maker = staffActor(KEYS, "44444444-0000-0000-0000-000000000001", "of-maker@test.local");
const qcHead = staffActor(KEYS, "44444444-0000-0000-0000-000000000002", "of-qc-head@test.local");
const rmHead = staffActor(KEYS, "44444444-0000-0000-0000-000000000003", "of-rm-head@test.local");
const rmClerk = staffActor(KEYS, "44444444-0000-0000-0000-000000000004", "of-rm-clerk@test.local");

type Handover = Awaited<ReturnType<typeof handoverService.create>>["handover"];

const approvedHandover = async (lot: CountedLot, qty: number): Promise<Handover> => {
    const draft = (await handoverService.create({
        source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: lot.ctx.destination.slug, occurred_on: jakartaDate(),
        idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty }],
    }, maker)).handover;
    const pending = (await handoverService.submit(draft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID() }, maker)).handover;
    const qc = (await handoverService.approveQc(draft.slug, { expected_version: pending.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, qcHead)).handover;
    return (await handoverService.approveRm(draft.slug, { expected_version: qc.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, rmHead)).handover;
};
const receiveInput = (handover: Handover) => ({
    expected_version: handover.version, expected_revision: handover.revision, idempotency_key: crypto.randomUUID(), surrendered_by_user_slug: TEST_STAFF_ID,
});

describe("Handover receive into a Warehouse with a stock opname", () => {
    test("answers 409 STOCK_WAREHOUSE_FROZEN with the opname number and changes nothing (AC12), then receives after the opname is posted (AC13)", async () => {
        const lot = await seedCountedLot({ qty: 20, good: 20 });
        const approved = await approvedHandover(lot, 15);
        const opname = await createPlanRow({ warehouseId: lot.ctx.destination.id, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });
        const rmId = lot.ctx.po.rm_ids[0]!;
        const period = jakartaPeriod();
        const lotBefore = await lotState(lot.lotSlug);

        await expect(handoverService.receive(approved.slug, receiveInput(approved), rmClerk)).rejects.toMatchObject({
            statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN", message: expect.stringContaining(opname.document_number),
        });
        expect(await balanceOf(rmId, lot.ctx.destination.id, "GOOD", period)).toBeNull();
        expect(await balanceOf(rmId, lot.ctx.qcWarehouse.id, "GOOD", period)).toBe(20);
        expect(await lotState(lot.lotSlug)).toEqual(lotBefore);
        expect(await prisma.qCHandover.findUniqueOrThrow({ where: { slug: approved.slug }, select: { status: true } })).toMatchObject({ status: "APPROVED" });

        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "POSTED" } });
        const { handover } = await handoverService.receive(approved.slug, receiveInput(approved), rmClerk);

        expect(handover.status).toBe("RECEIVED");
        expect(await balanceOf(rmId, lot.ctx.destination.id, "GOOD", period)).toBe(15);
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 5, allocated: 0, handed: 15 });
    });
});
