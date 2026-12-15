import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadSupplierCoverage, loadSupplierCoverageForItems } from "../../../lib/purchase-coverage/coverage.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { QueryQCIncomingSchema } from "../../../modules/application/qc/incoming/incoming.schema.js";
import { seedItemTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { countAllLots, receiveAtQc, seedItemQcContext, shipToQc } from "../qc-item.fixture.js";
import { cleanupDirectScenario } from "./incoming.direct.fixture.js";
import {
    jakartaDate,
    LOCAL_PURCHASE_KEYS,
    QC_INCOMING_KEYS,
    staffActor,
    SYSTEM_ACTOR,
} from "./incoming.fixture.js";

// S4-2b T13: the incoming service on item rows. The incoming exists only through the shipment save (BR28), made by `shipToQc`.
// Retired cases (L234), all of the LEGACY `incomingService.create` and `update` (the routes answer 409 ARRIVAL_VIA_TRACKING,
// `incoming.routes.test.ts`, and T20 removes the services): the concurrent allocation race (QC-14, QC-22), the stale PO version,
// wrong warehouse, foreign PO item and destination mismatch refusals, the PO state refusal, the fully cancelled line, the create
// idempotency and the retry after a cancel, the edit that recalculates the allocation, and the category retry (SEC-QC-02). The
// shipment save owns those rules now: its allocation, state, and idempotency cases are in `purchase/tracking` (T8, T9).
beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

const activeAllocation = async (poId: string): Promise<number> => {
    const rows = await loadSupplierCoverage(prisma, [poId]);
    return rows.reduce((sum, row) => sum + row.active_incoming_qty.toNumber(), 0);
};

describe("QC Incoming from the shipment save (QC-01)", () => {
    test("creates one PO/SJ arrival at Q with an allocation and no stock or receipt", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const incoming = await shipToQc(ctx, 60);

        expect(incoming.status).toBe("AWAITING_RECEIPT");
        expect(incoming.version).toBe(1);
        expect(incoming.incoming_number).toMatch(/^QCI-\d{6}-\d{5}$/);
        expect(incoming.qc_warehouse.slug).toBe(ctx.qcWarehouse.slug);
        // BR13: the main Warehouse is the target of the later `Penyerahan` (T16); the incoming itself holds no destination.
        expect(incoming.destination_warehouse).toBeFalsy();
        expect(incoming.receipt).toBeNull();
        expect(incoming.items?.[0]).toMatchObject({ sj_qty: 60, allocated_qty: 60, received_qty: 0, lots: [] });
        expect(incoming.summary).toMatchObject({ sj_qty: 60, received_qty: 0, hold_qty: 0, supplier_open_qty: 100, lot_count: 0 });
        // The shipment save adds the Surat Jalan file of the arrival (shipment-arrival BR2) to the creation event.
        expect(incoming.timeline?.map((event) => event.event_type).sort()).toEqual(["ATTACHMENT_ADDED", "INCOMING_CREATED"]);

        // No stock, movement, receipt, or PO change (QC-01).
        expect(await prisma.itemStockBalance.count({ where: { item_id: ctx.po.item_ids[0]! } })).toBe(0);
        expect(await prisma.itemStockMovement.count({ where: { item_id: ctx.po.item_ids[0]! } })).toBe(0);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id } });
        expect(po.status).toBe("ORDERED");
        const [coverage] = await loadSupplierCoverage(prisma, [ctx.po.po_id]);
        expect(coverage?.supplier_received_qty.toNumber()).toBe(0);
        expect(coverage?.active_incoming_qty.toNumber()).toBe(60);
    });

    test("one SJ number can be used by Incoming documents of different POs", async () => {
        // Each context makes its own Warehouse the main RM Warehouse (BR13), so each shipment is saved before the next context.
        const sj = `SJ-SHARED-${crypto.randomUUID().slice(0, 4)}`;
        const first = await seedItemQcContext({ ordered: [10] });
        const a = await shipToQc(first, 10, { sj_number: sj });
        const second = await seedItemQcContext({ ordered: [20] });
        const b = await shipToQc(second, 20, { sj_number: sj });
        expect(a.sj_number).toBe(sj);
        expect(b.sj_number).toBe(sj);
        expect(a.po.slug).not.toBe(b.po.slug);
    });

});

// Retired (L234): "QC Incoming cancel before receive" (cancel releases the allocation once, a second cancel QC_STATE_INVALID) proved the
// cancel of an incoming that the LEGACY create made. An incoming of a shipment is cancelled only from PO Tracking: the QC cancel
// answers 409 INCOMING_FROM_SHIPMENT (shipment-arrival BR8, BR10), proved in `incoming.shipment-guard.test.ts`; the allocation
// release at a shipment change is proved in `purchase/tracking`.

describe("QC Incoming Purchase category access (QC-24)", () => {
    test("list and detail need the category read key", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const localOnly = staffActor([...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS]);

        const incoming = await shipToQc(ctx, 100);
        const list = await incomingService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" }, localOnly);
        expect(list.items.map((item) => item.slug)).not.toContain(incoming.slug);
        await expect(incomingService.detail(incoming.slug, localOnly)).rejects.toMatchObject({ statusCode: 403 });

        const importReader = staffActor([...QC_INCOMING_KEYS, "purchase:po:import:read"]);
        const visible = await incomingService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc", po_slug: ctx.po.po_slug }, importReader);
        expect(visible.items.map((item) => item.slug)).toEqual([incoming.slug]);
        expect((await incomingService.detail(incoming.slug, importReader)).slug).toBe(incoming.slug);
        await expect(incomingService.detail("qci-unknown", SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_DOCUMENT_NOT_FOUND", statusCode: 404 });
    });

    test("list filters by status and prefix search on the Incoming, SJ, or PO number", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const incoming = await shipToQc(ctx, 10, { sj_number: "SJ-FIND-1" });
        const bySj = await incomingService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc", search: "SJ-FIND" }, SYSTEM_ACTOR);
        expect(bySj.items.map((item) => item.slug)).toEqual([incoming.slug]);
        const byNumber = await incomingService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc", search: incoming.incoming_number }, SYSTEM_ACTOR);
        expect(byNumber.items.map((item) => item.slug)).toEqual([incoming.slug]);
        // The PO number finds the Incoming of that PO too (QA 2026-12-14: the list search ignored it).
        const poNumber = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ctx.po.po_slug }, select: { po_number: true } })).po_number;
        const byPo = await incomingService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc", search: poNumber ?? undefined }, SYSTEM_ACTOR);
        expect(byPo.items.map((item) => item.slug)).toEqual([incoming.slug]);
        const cancelledOnly = await incomingService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc", status: "CANCELLED" }, SYSTEM_ACTOR);
        expect(cancelledOnly.items).toHaveLength(0);
        expect(bySj.items[0]?.items).toBeUndefined();
    });
});

describe("QC Incoming PO quantity", () => {
    test("an arrival does not change the PO open quantity or status (BR8, AC14)", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        await shipToQc(ctx, 60);
        const [coverage] = await loadSupplierCoverage(prisma, [ctx.po.po_id]);
        expect({ open: coverage?.open_qty.toNumber(), active: coverage?.active_incoming_qty.toNumber() }).toEqual({ open: 100, active: 60 });
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id } });
        expect(po).toMatchObject({ status: "ORDERED", version: 1 });
    });
});

describe("QC Incoming list rows (ADR 0026 §3: the list read stays equal to the detail read)", () => {
    test("summary and coverage of a seeded page match the exact quantities and the detail, across statuses", async () => {
        // A: AWAITING_RECEIPT on a two-item PO (allocation only, no lot).
        const ctxA = await seedItemQcContext({ ordered: [100, 50] });
        const awaiting = await shipToQc(ctxA, [60, 30]);
        // B: received, counted, and decided (GOOD 25, REJECT 5, HOLD 10 stays in QUALITY_CHECK).
        const ctxB = await seedItemQcContext({ ordered: [40] });
        const shippedB = await shipToQc(ctxB, 40);
        await receiveAtQc(ctxB, shippedB.slug, [{ qty: 40 }]);
        const countedB = await countAllLots(shippedB.slug);
        const lotB = countedB.items![0]!.lots[0]!;
        const counted = (await incomingService.recordDecisions(shippedB.slug, {
            expected_version: countedB.version, idempotency_key: crypto.randomUUID(),
            decision_items: [{ lot_slug: lotB.slug, expected_lot_version: lotB.version, good_qty: 25, reject_qty: 5, reason: "Reject fixture" }],
        }, SYSTEM_ACTOR)).incoming;
        // C: received, then the RECEIVE correction cancels the document and drops its lot from the summary.
        const ctxC = await seedItemQcContext({ ordered: [100] });
        const created = await shipToQc(ctxC, 20);
        const received = await receiveAtQc(ctxC, created.slug, [{ qty: 20 }]);
        const cancelled = (await incomingService.correct(received.slug, {
            expected_version: received.version, expected_po_version: received.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "RECEIVE", source_event_slug: received.items![0]!.lots[0]!.slug, reason: "Salah PO",
        }, SYSTEM_ACTOR)).incoming;
        expect([awaiting.status, counted.status, cancelled.status]).toEqual(["AWAITING_RECEIPT", "QUALITY_CHECK", "CANCELLED"]);

        const list = await incomingService.list(QueryQCIncomingSchema.parse({ take: 500 }), SYSTEM_ACTOR);
        expect(list.total).toBe(3);
        expect(list.take).toBe(500);
        const row = (slug: string) => list.items.find((item) => item.slug === slug)!;
        expect(row(awaiting.slug).summary).toMatchObject({ sj_qty: 90, received_qty: 0, lot_count: 0, counted_lot_count: 0, supplier_open_qty: 150 });
        expect(row(counted.slug).summary).toMatchObject({
            sj_qty: 40, received_qty: 40, accepted_qty: 40, good_qty: 25, hold_qty: 10, reject_qty: 5, lot_count: 1, counted_lot_count: 1, supplier_open_qty: 0,
        });
        expect(row(cancelled.slug).summary).toMatchObject({ sj_qty: 20, received_qty: 0, hold_qty: 0, lot_count: 0, supplier_open_qty: 100 });
        for (const item of list.items) {
            // The list row is the detail without the detail-only fields.
            const { items, timeline, attachments, penyerahan, ...rest } = await incomingService.detail(item.slug, SYSTEM_ACTOR);
            expect(items).toBeDefined();
            // S4-2b T17: `penyerahan[]` is detail-only too (the list row stays light).
            expect(Array.isArray(penyerahan)).toBe(true);
            expect(item).toEqual(rest);
            expect(item).not.toHaveProperty("items");
        }
    });
});

describe("loadSupplierCoverageForItems binds the item ids as one array (L132)", () => {
    test("returns one row per PO item across POs, ignores unknown ids, and answers [] for no ids", async () => {
        const poA = await seedItemTrackingPo({ quantities: [100, 50] });
        const poB = await seedItemTrackingPo({ quantities: [40] });
        const ids = [...poA.po_item_ids, ...poB.po_item_ids];

        const rows = await loadSupplierCoverageForItems(prisma, [...ids, "00000000-0000-4000-8000-000000000000"]);

        expect(new Set(rows.map((row) => row.po_item_id))).toEqual(new Set(ids));
        expect(rows.map((row) => row.open_qty.toNumber()).sort((a, b) => a - b)).toEqual([40, 50, 100]);
        expect(rows.every((row) => row.active_incoming_qty.toNumber() === 0)).toBe(true);
        expect(await loadSupplierCoverageForItems(prisma, [])).toEqual([]);
        // A page-sized id list is one bind parameter, not one per id.
        const many = Array.from({ length: 1500 }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`);
        expect((await loadSupplierCoverageForItems(prisma, [...many, ...ids])).length).toBe(3);
    });
});
