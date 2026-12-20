import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadSupplierCoverage, loadSupplierCoverageForItems } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { QueryQCIncomingSchema } from "../../../modules/application/qc/incoming/incoming.schema.js";
import { seedCountedLot } from "../qc-flow.fixture.js";
import { attachReceiveDocuments } from "../qc.fixture.js";
import { seedOrderedPo } from "../../purchase/receipt/receipt.fixtures.js";
import {
    cleanupQcIncoming,
    createInput,
    jakartaDate,
    LOCAL_PURCHASE_KEYS,
    QC_INCOMING_KEYS,
    seedQcContext,
    seedQcWarehouse,
    staffActor,
    SYSTEM_ACTOR,
} from "./incoming.fixture.js";

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const activeAllocation = async (poId: string): Promise<number> => {
    const rows = await loadSupplierCoverage(prisma, [poId]);
    return rows.reduce((sum, row) => sum + row.active_incoming_qty.toNumber(), 0);
};

describe("QC Incoming create (QC-01)", () => {
    test("creates one PO/SJ arrival with an allocation and no stock or receipt", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming, replayed } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 60 }] }), SYSTEM_ACTOR);

        expect(replayed).toBe(false);
        expect(incoming.status).toBe("AWAITING_RECEIPT");
        expect(incoming.version).toBe(1);
        expect(incoming.incoming_number).toMatch(/^QCI-\d{6}-\d{5}$/);
        expect(incoming.qc_warehouse.slug).toBe(ctx.qcWarehouse.slug);
        // The PO destination stays the RM warehouse.
        expect(incoming.destination_warehouse?.slug).toBe(ctx.destination.slug);
        expect(incoming.receipt).toBeNull();
        expect(incoming.items?.[0]).toMatchObject({ sj_qty: 60, allocated_qty: 60, received_qty: 0, lots: [] });
        expect(incoming.summary).toMatchObject({ sj_qty: 60, received_qty: 0, hold_qty: 0, supplier_open_qty: 100, lot_count: 0 });
        expect(incoming.timeline?.map((event) => event.event_type)).toEqual(["INCOMING_CREATED"]);

        // No stock, movement, receipt, or PO change (QC-01).
        expect(await prisma.rMStock.count({ where: { rm_id: ctx.po.rm_ids[0]! } })).toBe(0);
        expect(await prisma.stockMovement.count({ where: { entity_id: ctx.po.rm_ids[0]! } })).toBe(0);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id } });
        expect(po.status).toBe("ORDERED");
        expect(po.version).toBe(1);
        const [coverage] = await loadSupplierCoverage(prisma, [ctx.po.po_id]);
        expect(coverage?.supplier_received_qty.toNumber()).toBe(0);
        expect(coverage?.active_incoming_qty.toNumber()).toBe(60);
    });

    test("one SJ number can be used by Incoming documents of different POs", async () => {
        const first = await seedQcContext({ ordered: [10] });
        const second = await seedQcContext({ ordered: [20] });
        const sj = `SJ-SHARED-${crypto.randomUUID().slice(0, 4)}`;
        const a = await incomingService.create(createInput(first, { sj_number: sj, items: [{ po_item_slug: first.po.po_item_slugs[0]!, sj_qty: 10 }] }), SYSTEM_ACTOR);
        const b = await incomingService.create(createInput(second, { sj_number: sj, items: [{ po_item_slug: second.po.po_item_slugs[0]!, sj_qty: 20 }] }), SYSTEM_ACTOR);
        expect(a.incoming.sj_number).toBe(sj);
        expect(b.incoming.sj_number).toBe(sj);
        expect(a.incoming.po.slug).not.toBe(b.incoming.po.slug);
    });

    test("concurrent arrivals never allocate the same remaining quantity twice (QC-14, QC-22)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const item = ctx.po.po_item_slugs[0]!;
        const results = await Promise.allSettled([
            incomingService.create(createInput(ctx, { items: [{ po_item_slug: item, sj_qty: 70 }] }), SYSTEM_ACTOR),
            incomingService.create(createInput(ctx, { items: [{ po_item_slug: item, sj_qty: 70 }] }), SYSTEM_ACTOR),
        ]);
        expect(results.every((result) => result.status === "fulfilled")).toBe(true);
        const allocations = await prisma.qCIncomingItem.findMany({ where: { po_id: ctx.po.po_id }, select: { allocated_qty: true } });
        expect(allocations.map((row) => Number(row.allocated_qty)).sort((a, b) => a - b)).toEqual([30, 70]);
        expect(await activeAllocation(ctx.po.po_id)).toBe(100);

        await expect(incomingService.create(createInput(ctx, { items: [{ po_item_slug: item, sj_qty: 5 }] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH", statusCode: 400 });
    });

    test("stale PO version, wrong warehouse, foreign PO item, and destination mismatch are rejected", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        await expect(incomingService.create(createInput(ctx, { expected_po_version: 2 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
        // The PO destination is a STANDARD warehouse, not a QC warehouse.
        await expect(incomingService.create(createInput(ctx, { qc_warehouse_slug: ctx.destination.slug }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "WAREHOUSE_STOCK_ROLE_INVALID", statusCode: 400 });
        const otherQc = await seedQcWarehouse();
        await expect(incomingService.create(createInput(ctx, { destination_warehouse_slug: otherQc.slug }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_DESTINATION_MISMATCH", statusCode: 400 });
        const foreign = await seedOrderedPo({ version: 1, ordered_quantities: [5] });
        await expect(incomingService.create(createInput(ctx, { items: [{ po_item_slug: foreign.po_item_slugs[0]!, sj_qty: 5 }] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_DOCUMENT_NOT_FOUND", statusCode: 404 });
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
    });

    test("a PO outside ORDERED or PARTIALLY_RECEIVED cannot receive an arrival", async () => {
        const ctx = await seedQcContext({ ordered: [10] });
        await prisma.purchaseOrder.update({ where: { id: ctx.po.po_id }, data: { status: "RECEIVED" } });
        await expect(incomingService.create(createInput(ctx), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_STATE_INVALID", statusCode: 400 });
    });

    // Replaces the legacy direct-receipt test for spec §7.6 rule 4 (#179).
    test("a fully cancelled PO line has no remaining quantity to allocate", async () => {
        const ctx = await seedQcContext({ ordered: [20, 10] });
        await prisma.purchaseOrderItem.update({ where: { id: ctx.po.po_item_ids[0]! }, data: { cancelled_qty: 20 } });
        await expect(incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 4 }] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH", statusCode: 400 });
        expect(await activeAllocation(ctx.po.po_id)).toBe(0);
    });

    test("an identical retry returns the first arrival; the same key with another payload is a conflict", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const input = createInput(ctx);
        const first = await incomingService.create(input, SYSTEM_ACTOR);
        const retry = await incomingService.create(input, SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.incoming.slug).toBe(first.incoming.slug);
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
        await expect(incomingService.create({ ...input, sj_number: "SJ-OTHER" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
    });

    test("a retry after a cancel returns the first result, not the current aggregate (F4)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const input = createInput(ctx);
        const first = await incomingService.create(input, SYSTEM_ACTOR);
        await incomingService.cancel(first.incoming.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Batal" }, SYSTEM_ACTOR);
        const retry = await incomingService.create(input, SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.incoming).toEqual(first.incoming);
        expect(retry.incoming).toMatchObject({ status: "AWAITING_RECEIPT", version: 1 });
    });
});

describe("QC Incoming edit and cancel before receive", () => {
    test("edit recalculates the allocation and increments the version", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await incomingService.create(createInput(ctx), SYSTEM_ACTOR);
        const { incoming: edited } = await incomingService.update(incoming.slug, {
            expected_version: 1,
            idempotency_key: crypto.randomUUID(),
            sj_number: "SJ-EDITED",
            items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 80 }],
        }, SYSTEM_ACTOR);
        expect(edited.version).toBe(2);
        expect(edited.sj_number).toBe("SJ-EDITED");
        expect(edited.items?.[0]?.allocated_qty).toBe(80);
        expect(await activeAllocation(ctx.po.po_id)).toBe(80);
        await expect(incomingService.update(incoming.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), notes: "lama" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION" });
    });

    test("cancel releases the allocation once and blocks later edits", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await incomingService.create(createInput(ctx), SYSTEM_ACTOR);
        const { incoming: cancelled } = await incomingService.cancel(incoming.slug, {
            expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Supplier batal kirim",
        }, SYSTEM_ACTOR);
        expect(cancelled.status).toBe("CANCELLED");
        expect(cancelled.cancel_reason).toBe("Supplier batal kirim");
        expect(cancelled.items?.[0]?.allocated_qty).toBe(0);
        expect(await activeAllocation(ctx.po.po_id)).toBe(0);
        await expect(incomingService.cancel(incoming.slug, { expected_version: 2, idempotency_key: crypto.randomUUID(), reason: "lagi" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        await expect(incomingService.update(incoming.slug, { expected_version: 2, idempotency_key: crypto.randomUUID(), notes: "x" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        // The released quantity is available for a new arrival.
        const next = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }] }), SYSTEM_ACTOR);
        expect(next.incoming.items?.[0]?.allocated_qty).toBe(100);
    });
});

describe("QC Incoming Purchase category access (QC-24)", () => {
    test("a retry after the actor lost the category key is refused, not replayed (SEC-QC-02)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const local = staffActor([...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS]);
        const input = createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 60 }] });
        const first = await incomingService.create(input, local);
        // Same actor id (same idempotency scope) without the Purchase category key.
        await expect(incomingService.create(input, staffActor(QC_INCOMING_KEYS))).rejects.toMatchObject({ statusCode: 403 });
        const retry = await incomingService.create(input, local);
        expect(retry).toMatchObject({ replayed: true, incoming: { slug: first.incoming.slug } });
    });

    test("create needs the PO category receive key; list and detail need the category read key", async () => {
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const localOnly = staffActor([...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS]);
        await expect(incomingService.create(createInput(ctx), localOnly)).rejects.toMatchObject({ statusCode: 403 });

        const { incoming } = await incomingService.create(createInput(ctx), SYSTEM_ACTOR);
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
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await incomingService.create(createInput(ctx, { sj_number: "SJ-FIND-1", items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 10 }] }), SYSTEM_ACTOR);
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

    test("list puts an arrival without a SJ date last in both directions (arrival-document AC5)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const make = () => incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 10 }] }), SYSTEM_ACTOR);
        const dated = (await make()).incoming.slug;
        const undated = (await make()).incoming.slug;
        await prisma.qCIncoming.update({ where: { slug: undated }, data: { sj_number: null, sj_date: null } });
        for (const sortOrder of ["asc", "desc"] as const) {
            const list = await incomingService.list({ page: 1, take: 25, sortBy: "sj_date", sortOrder, po_slug: ctx.po.po_slug }, SYSTEM_ACTOR);
            expect(list.items.map((item) => item.slug)).toEqual([dated, undated]);
        }
    });
});

describe("QC Incoming PO quantity", () => {
    test("an arrival does not change the PO open quantity or status (BR8, AC14)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 60 }] }), SYSTEM_ACTOR);
        const [coverage] = await loadSupplierCoverage(prisma, [ctx.po.po_id]);
        expect({ open: coverage?.open_qty.toNumber(), active: coverage?.active_incoming_qty.toNumber() }).toEqual({ open: 100, active: 60 });
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id } });
        expect(po).toMatchObject({ status: "ORDERED", version: 1 });
    });
});

describe("QC Incoming list rows (ADR 0026 §3: the list read stays equal to the detail read)", () => {
    test("summary and coverage of a seeded page match the exact quantities and the detail, across statuses", async () => {
        // A: AWAITING_RECEIPT on a two-item PO (allocation only, no lot).
        const ctxA = await seedQcContext({ ordered: [100, 50] });
        const awaiting = (await incomingService.create(createInput(ctxA, {
            items: [{ po_item_slug: ctxA.po.po_item_slugs[0]!, sj_qty: 60 }, { po_item_slug: ctxA.po.po_item_slugs[1]!, sj_qty: 30 }],
        }), SYSTEM_ACTOR)).incoming;
        // B: received, counted, and decided (GOOD 25, REJECT 5, HOLD 10 stays in QUALITY_CHECK).
        const counted = (await seedCountedLot({ qty: 40, good: 25, reject: 5 })).incoming;
        // C: received, then the RECEIVE correction cancels the document and drops its lot from the summary.
        const ctxC = await seedQcContext({ ordered: [100] });
        const created = (await incomingService.create(createInput(ctxC, { items: [{ po_item_slug: ctxC.po.po_item_slugs[0]!, sj_qty: 20 }] }), SYSTEM_ACTOR)).incoming;
        await attachReceiveDocuments(created.slug);
        const received = (await incomingService.receive(created.slug, {
            expected_version: 1, expected_po_version: ctxC.po.version, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctxC.po.po_item_slugs[0]!, received_qty: 20 }],
        }, SYSTEM_ACTOR)).incoming;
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
            const { items, timeline, attachments, ...rest } = await incomingService.detail(item.slug, SYSTEM_ACTOR);
            expect(items).toBeDefined();
            expect(item).toEqual(rest);
            expect(item).not.toHaveProperty("items");
        }
    });
});

describe("loadSupplierCoverageForItems binds the item ids as one array (L132)", () => {
    test("returns one row per PO item across POs, ignores unknown ids, and answers [] for no ids", async () => {
        const ctxA = await seedQcContext({ ordered: [100, 50] });
        const ctxB = await seedQcContext({ ordered: [40] });
        const ids = [...ctxA.po.po_item_ids, ...ctxB.po.po_item_ids];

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
