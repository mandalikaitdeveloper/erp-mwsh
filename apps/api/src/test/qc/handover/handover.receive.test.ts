import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import { loadOperationalRmStock } from "../../../modules/application/forecast/internal/forecast.stock.shared.js";
import { loadSupplierCoverage } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import * as handoverService from "../../../modules/application/qc/handover/handover.service.js";
import * as warehouseService from "../../../modules/application/warehouse/warehouse.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { balanceOf, cleanupQcIncoming, jakartaDate, jakartaPeriod, LOCAL_PURCHASE_KEYS, staffActor } from "../incoming/incoming.fixture.js";
import { lotState, seedCountedLot, type CountedLot } from "../qc-flow.fixture.js";

beforeEach(cleanupQcIncoming);
afterEach(async () => {
    setSystemTime();
    await cleanupQcIncoming();
});

const KEYS = [
    PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite, PERMISSIONS.qc.handoverSubmit, PERMISSIONS.qc.handoverApproveQc,
    PERMISSIONS.qc.handoverApproveRm, PERMISSIONS.qc.handoverReceive, PERMISSIONS.qc.handoverReverse, ...LOCAL_PURCHASE_KEYS,
];
const maker = staffActor(KEYS, "33333333-0000-0000-0000-000000000001", "maker@test.local");
const qcHead = staffActor(KEYS, "33333333-0000-0000-0000-000000000002", "qc-head@test.local");
const rmHead = staffActor(KEYS, "33333333-0000-0000-0000-000000000003", "rm-head@test.local");
const rmClerk = staffActor(KEYS, "33333333-0000-0000-0000-000000000004", "rm-clerk@test.local");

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
const receiveInput = (handover: Handover, overrides: Partial<{ key: string; revision: number; surrenderedBy: string; items: Array<{ lot_slug: string; expected_lot_version: number; qty: number }> }> = {}) => ({
    expected_version: handover.version,
    expected_revision: overrides.revision ?? handover.revision,
    idempotency_key: overrides.key ?? crypto.randomUUID(),
    surrendered_by_user_slug: overrides.surrenderedBy ?? TEST_STAFF_ID,
    ...(overrides.items && { items: overrides.items }),
});
const snapshot = async (lot: CountedLot, slug: string) => ({
    qcGood: await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.qcWarehouse.id, "GOOD", jakartaPeriod()),
    rmGood: await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.destination.id, "GOOD", jakartaPeriod()),
    lot: await lotState(lot.lotSlug),
    handover: await prisma.qCHandover.findUniqueOrThrow({ where: { slug }, select: { status: true, version: true, received_at: true, reversed_at: true } }),
    audits: await prisma.qCAuditEvent.count({ where: { handover: { slug } } }),
    movements: await prisma.stockMovement.count({ where: { entity_id: lot.ctx.po.rm_ids[0]! } }),
});

describe("Handover receive into RM stock (QC-18, QC-19, QC-22, QC-25)", () => {
    test("receive before approval is refused", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const draft = (await handoverService.create({
            source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: lot.ctx.destination.slug, occurred_on: jakartaDate(),
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty: 10 }],
        }, maker)).handover;
        await expect(handoverService.receive(draft.slug, receiveInput(draft), rmClerk)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });

    test("receive posts both sides once, consumes the allocation, and keeps the supplier coverage", async () => {
        const lot = await seedCountedLot({ qty: 20, good: 20 });
        const approved = await approvedHandover(lot, 15);
        const input = receiveInput(approved);
        const { handover, replayed } = await handoverService.receive(approved.slug, input, rmClerk);
        expect(replayed).toBe(false);
        expect(handover).toMatchObject({ status: "RECEIVED", version: approved.version + 1 });
        expect(handover.received_by).toMatchObject({ id: rmClerk.id, email: "rm-clerk@test.local" });
        expect(handover.surrendered_by).toMatchObject({ id: TEST_STAFF_ID, name: "staff@test.local" });
        expect(handover.received_at).not.toBeNull();
        const period = jakartaPeriod();
        expect(await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.qcWarehouse.id, "GOOD", period)).toBe(5);
        expect(await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.destination.id, "GOOD", period)).toBe(15);
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 5, allocated: 0, handed: 15, accepted: 20 });
        const movements = await prisma.stockMovement.findMany({ where: { posting_group_id: handover.receive_posting_group_id! } });
        expect(movements.map((movement) => [movement.location_id, movement.type, Number(movement.qty)]).sort()).toEqual([
            [lot.ctx.destination.id, "IN", 15], [lot.ctx.qcWarehouse.id, "OUT", 15],
        ].sort());
        // GOOD at the RM warehouse is operational stock; QC custody was not (QC-25).
        const operational = await loadOperationalRmStock(prisma, [lot.ctx.po.rm_ids[0]!], period.getUTCMonth() + 1, period.getUTCFullYear());
        expect(operational.get(lot.ctx.po.rm_ids[0]!)).toBe(15);
        const [coverage] = await loadSupplierCoverage(prisma, [lot.ctx.po.po_id]);
        expect(coverage?.supplier_received_qty.toNumber()).toBe(20);

        const retry = await handoverService.receive(approved.slug, input, rmClerk);
        expect(retry.replayed).toBe(true);
        expect(await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.destination.id, "GOOD", period)).toBe(15);
        await expect(handoverService.receive(approved.slug, receiveInput(handover), rmClerk)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });

    test("a physical quantity that differs from the document, a wrong revision, or an inactive surrenderer changes nothing", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const approved = await approvedHandover(lot, 10);
        const before = await snapshot(lot, approved.slug);
        await expect(handoverService.receive(approved.slug, receiveInput(approved, {
            items: [{ lot_slug: lot.lotSlug, expected_lot_version: before.lot.version, qty: 9 }],
        }), rmClerk)).rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH", statusCode: 400 });
        await expect(handoverService.receive(approved.slug, receiveInput(approved, { revision: 2 }), rmClerk)).rejects.toMatchObject({ code: "STALE_VERSION" });
        await expect(handoverService.receive(approved.slug, receiveInput(approved, { surrenderedBy: crypto.randomUUID() }), rmClerk)).rejects.toMatchObject({ statusCode: 400 });
        expect(await snapshot(lot, approved.slug)).toEqual(before);
        // Matching physical items are accepted.
        const { handover } = await handoverService.receive(approved.slug, receiveInput(approved, {
            items: [{ lot_slug: lot.lotSlug, expected_lot_version: before.lot.version, qty: 10 }],
        }), rmClerk);
        expect(handover.status).toBe("RECEIVED");
    });

    test("(QC-21) a QC-side ledger failure rolls back both sides with a fixed server clock", async () => {
        setSystemTime(new Date("2026-10-05T03:00:00.000Z"));
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const approved = await approvedHandover(lot, 10);
        // Drift: the QC GOOD ledger row drops to 4 while the lot still holds 10.
        await prisma.rMStock.update({
            where: { rm_stock_period_unique: { rm_id: lot.ctx.po.rm_ids[0]!, location_id: lot.ctx.qcWarehouse.id, stock_condition: "GOOD", period_month: new Date("2026-10-01T00:00:00.000Z") } },
            data: { qty: 4 },
        });
        const before = await snapshot(lot, approved.slug);
        await expect(handoverService.receive(approved.slug, receiveInput(approved), rmClerk)).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        expect(await snapshot(lot, approved.slug)).toEqual(before);
        expect(before.rmGood).toBeNull();
        expect(before.lot.allocated).toBe(10);
    });
});

describe("Handover reverse (Q11 Langkah 4)", () => {
    test("reverse returns GOOD to the QC lot once, needs the physical return confirmation, and keeps the PO closed", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const approved = await approvedHandover(lot, 10);
        const received = (await handoverService.receive(approved.slug, receiveInput(approved), rmClerk)).handover;
        await expect(handoverService.reverse(received.slug, { expected_version: received.version, idempotency_key: crypto.randomUUID(), reason: "Salah kirim" } as never, rmHead))
            .rejects.toMatchObject({ statusCode: 400 });
        const { handover } = await handoverService.reverse(received.slug, {
            expected_version: received.version, idempotency_key: crypto.randomUUID(), reason: "Salah kirim", physical_return_confirmed: true,
        }, rmHead);
        expect(handover).toMatchObject({ status: "REVERSED", reverse_reason: "Salah kirim" });
        expect(handover.reversed_by).toMatchObject({ id: rmHead.id, email: "rm-head@test.local" });
        expect(handover.reverse_posting_group_id).not.toBeNull();
        const period = jakartaPeriod();
        expect(await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.qcWarehouse.id, "GOOD", period)).toBe(10);
        expect(await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.destination.id, "GOOD", period)).toBe(0);
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 10, handed: 0, allocated: 0 });
        const [coverage] = await loadSupplierCoverage(prisma, [lot.ctx.po.po_id]);
        expect(coverage?.open_qty.toNumber()).toBe(0);
        // REVERSED is terminal.
        await expect(handoverService.reverse(received.slug, { expected_version: handover.version, idempotency_key: crypto.randomUUID(), reason: "Lagi", physical_return_confirmed: true }, rmHead))
            .rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        await expect(handoverService.revise(received.slug, { expected_version: handover.version, idempotency_key: crypto.randomUUID(), notes: "x" }, maker))
            .rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });

    test("(QC-21) a reverse refused by the RM-side ledger guard changes neither side, the allocation, the status, nor the audit", async () => {
        setSystemTime(new Date("2026-10-05T03:00:00.000Z"));
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const approved = await approvedHandover(lot, 10);
        const received = (await handoverService.receive(approved.slug, receiveInput(approved), rmClerk)).handover;
        // The RM warehouse already used 7 of the received GOOD before the reverse.
        await prisma.rMStock.update({
            where: { rm_stock_period_unique: { rm_id: lot.ctx.po.rm_ids[0]!, location_id: lot.ctx.destination.id, stock_condition: "GOOD", period_month: new Date("2026-10-01T00:00:00.000Z") } },
            data: { qty: 3 },
        });
        const before = await snapshot(lot, received.slug);
        await expect(handoverService.reverse(received.slug, {
            expected_version: received.version, idempotency_key: crypto.randomUUID(), reason: "Retur", physical_return_confirmed: true,
        }, rmHead)).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT", statusCode: 400 });
        const after = await snapshot(lot, received.slug);
        expect(after).toEqual(before);
        expect(after.handover.status).toBe("RECEIVED");
        expect(after.qcGood).toBe(0);
    });

    test("(Q12R CR-4) a reverse into an archived QC warehouse is refused with 409 and changes nothing", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const approved = await approvedHandover(lot, 10);
        const received = (await handoverService.receive(approved.slug, receiveInput(approved), rmClerk)).handover;
        // The archive guard allows it: the QC lot has no balance and the handover is RECEIVED.
        await warehouseService.softDelete(lot.ctx.qcWarehouse.slug, "admin@test.local", { all: true });
        const before = await snapshot(lot, received.slug);
        await expect(handoverService.reverse(received.slug, {
            expected_version: received.version, idempotency_key: crypto.randomUUID(), reason: "Retur", physical_return_confirmed: true,
        }, rmHead)).rejects.toMatchObject({ code: "WAREHOUSE_ARCHIVED", statusCode: 409 });
        expect(await snapshot(lot, received.slug)).toEqual(before);
    });
});
