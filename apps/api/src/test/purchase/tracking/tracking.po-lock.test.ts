import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { withSupplierShareHeld } from "../../forecast/recommendation/recommendation.po-lock-probe.js";
import { holdPurchaseOrderLock, lockWaiters, waitUntil } from "../../qc/incoming/incoming.coverage.fixture.js";
import { TRACKING_WRITER, cleanupTracking, seedItemTrackingPo, type ItemTrackingPoFixture } from "./tracking.fixture.js";
import { cleanupShipping, createShipmentDoc, updateShipmentDoc } from "./tracking.shipping.fixture.js";

// T32 (be-core), the writer audit of the revise (flow.md → Writers of the data that revise reads, S3-F7, N16): every writer function of
// `tracking.service.ts` runs through `executeCommand`, which takes the PO row lock (Purchase `lockPurchaseOrder`, supplier row first) before
// it writes. A second connection holds the PO row `FOR UPDATE`; the writer starts, waits, and does not write until the release.
// The clock stands at 2026-01-02 (Asia/Jakarta), as in the other tracking write suites.
beforeEach(() => setSystemTime(new Date("2026-01-02T05:00:00.000Z")));
afterEach(() => setSystemTime());
beforeEach(cleanupTracking);
afterEach(async () => {
    await prisma.purchaseTrackingProductionBatch.deleteMany();
    await prisma.purchaseTrackingPoRemark.deleteMany();
    await cleanupTracking();
    await cleanupShipping();
});

const WRITER = TRACKING_WRITER;
const key = (): string => crypto.randomUUID();
const production = (over: Record<string, unknown> = {}) => ({ idempotency_key: key(), expected_revision: 0, stage: "IN_PRODUCTION" as const, ...over });

/** Holds the PO row, starts the writer, proves that it waits (and writes nothing), then releases and settles it. */
async function expectWaitsOnPoRow<T>(po: Pick<ItemTrackingPoFixture, "po_id">, writer: () => Promise<T>, writes: () => Promise<number>): Promise<T> {
    const before = await writes();
    const hold = await holdPurchaseOrderLock(po.po_id);
    const base = await lockWaiters();
    let settled = false;
    const running = writer().then((value) => { settled = true; return value; }, (error: unknown) => { settled = true; throw error; });
    running.catch(() => undefined);
    await waitUntil(async () => (await lockWaiters()) >= base + 1);
    expect(settled).toBe(false);
    expect(await writes()).toBe(before);
    await hold.release();
    return running;
}

const journalRows = (poId: string) => (): Promise<number> => prisma.purchaseTrackingChange.count({ where: { po_id: poId } });

describe("every tracking writer takes the PO row lock before it writes", () => {
    test("setRemark waits on the PO row and then writes one journal row", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });

        const result = await expectWaitsOnPoRow(
            po,
            () => trackingService.setRemark(po.po_slug, { idempotency_key: key(), expected_version: 0, remark: "Supplier minta DP 30%" }, WRITER),
            journalRows(po.po_id),
        );

        expect(result.remark).toMatchObject({ text: "Supplier minta DP 30%", version: 1 });
        expect(await journalRows(po.po_id)()).toBe(1);
    });

    test("setProduction waits on the PO row and then writes one journal row", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });

        const result = await expectWaitsOnPoRow(po, () => trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, production(), WRITER), journalRows(po.po_id));

        expect(result.replayed).toBe(false);
        expect(await journalRows(po.po_id)()).toBe(1);
    });

    test("createBatch, setBatch, and deleteBatch each wait on the PO row and then write one journal row", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const [poSlug, itemSlug] = [po.po_slug, po.po_item_slugs[0]!];

        const created = await expectWaitsOnPoRow(po, () => trackingService.createBatch(poSlug, itemSlug, { idempotency_key: key(), quantity: 600 }, WRITER), journalRows(po.po_id));
        const updated = await expectWaitsOnPoRow(
            po,
            () => trackingService.setBatch(poSlug, itemSlug, created.batch.slug, { idempotency_key: key(), expected_revision: created.batch.revision, quantity: 500 }, WRITER),
            journalRows(po.po_id),
        );
        await expectWaitsOnPoRow(
            po,
            () => trackingService.deleteBatch(poSlug, itemSlug, created.batch.slug, { idempotency_key: key(), expected_revision: updated.batch.revision }, WRITER),
            journalRows(po.po_id),
        );

        expect(await journalRows(po.po_id)()).toBe(3);
        expect(await prisma.purchaseTrackingProductionBatch.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("createShipment and updateShipment wait on the PO row and then write", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const body = { idempotency_key: key(), transport_method: "SEA" as const, items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 40 }] };

        const created = await expectWaitsOnPoRow(po, () => createShipmentDoc(po.po_slug, body, WRITER), journalRows(po.po_id));
        const updated = await expectWaitsOnPoRow(
            po,
            () => updateShipmentDoc(po.po_slug, created.shipment.slug, { idempotency_key: key(), expected_revision: created.shipment.revision, reference: "AWB-LOCK" }, WRITER),
            journalRows(po.po_id),
        );

        expect(updated.shipment.reference).toBe("AWB-LOCK");
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(1);
    });

    test("the lock order: a tracking writer waits on the supplier row and holds no PO row (N16, SB1)", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const { supplier_id: supplierId } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { supplier_id: true } });

        const run = await withSupplierShareHeld(
            { supplierId, poId: po.po_id },
            () => trackingService.setRemark(po.po_slug, { idempotency_key: key(), expected_version: 0, remark: "Urutan kunci" }, WRITER),
        );

        expect(run.probe).toEqual({ ok: true });
        expect(run.settled).toMatchObject({ ok: true });
    });
});
