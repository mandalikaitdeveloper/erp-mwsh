import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { loadSupplierCoverage, loadSupplierCoverageForItems } from "../../../lib/purchase-coverage/coverage.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as incomingRead from "../../../modules/application/qc/incoming/internal/incoming-read.shared.js";
import { QueryQCIncomingSchema } from "../../../modules/application/qc/incoming/incoming.schema.js";
import { seedItemTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { receiveAtQc, seedItemQcContext, shipToQc, type ItemQcContext } from "../qc-item.fixture.js";
import { countBody, countItem, MATCHES_SJ } from "./incoming.count-body.fixture.js";
import { cleanupItemIncoming } from "./incoming.item-cleanup.fixture.js";
import {
    jakartaDate,
    LOCAL_PURCHASE_KEYS,
    QC_INCOMING_KEYS,
    staffActor,
    SYSTEM_ACTOR,
} from "./incoming.fixture.js";

// S4-2b T13: the incoming service on item rows. The incoming exists only through the shipment save (BR28), made by `shipToQc`.
// Retired cases (L234), all of the LEGACY incoming create and update services (the routes answer 409 ARRIVAL_VIA_TRACKING,
// `incoming.routes.test.ts`, and T20 removed the services): the concurrent allocation race (QC-14, QC-22), the stale PO version,
// wrong warehouse, foreign PO item and destination mismatch refusals, the PO state refusal, the fully cancelled line, the create
// idempotency and the retry after a cancel, the edit that recalculates the allocation, and the category retry (SEC-QC-02). The
// shipment save owns those rules now: its allocation, state, and idempotency cases are in `purchase/tracking` (T8, T9).
beforeEach(cleanupItemIncoming);
afterEach(cleanupItemIncoming);

/** The Surat Jalan number of the incoming, set as the shipment save would (the BR15 name `delivery_note_number`). */
const withDeliveryNote = async (slug: string, delivery_note_number: string): Promise<void> => {
    await prisma.qCIncoming.update({ where: { slug }, data: { delivery_note_number } });
};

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
        expect(incoming.items?.[0]).toMatchObject({ delivery_note_qty: 60, allocated_qty: 60, received_qty: 0, lots: [] });
        expect(incoming.summary).toMatchObject({ delivery_note_qty: 60, received_qty: 0, hold_qty: 0, supplier_open_qty: 100, lot_count: 0 });
        // R1: the item fields of the PO line replace `rm` and `paired_fg` (BR13).
        const [line] = await prisma.purchaseOrderItem.findMany({ where: { po_id: ctx.po.po_id }, select: { unit: { select: { name: true } }, item: { select: { sku: true, name: true, type: true, unit: { select: { name: true } } } } } });
        expect(incoming.items?.[0]).toMatchObject({
            item: { sku: line!.item!.sku, name: line!.item!.name, type: line!.item!.type }, unit: { name: line!.unit!.name }, item_unit: { name: line!.item!.unit.name },
            // `item_unit_qty` is the accepted quantity in the item unit (R1): nothing is accepted before the receive.
            item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: 0,
        });
        expect(incoming.items?.[0]).not.toHaveProperty("rm");
        expect(incoming.items?.[0]).not.toHaveProperty("paired_fg");
        // The shipment save adds the Surat Jalan and Packing List files of the arrival (shipment-arrival BR2) to the creation event.
        expect(incoming.timeline?.map((event) => event.event_type).sort()).toEqual(["ATTACHMENT_ADDED", "ATTACHMENT_ADDED", "INCOMING_CREATED"]);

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
        const a = await shipToQc(first, 10);
        await withDeliveryNote(a.slug, sj);
        const second = await seedItemQcContext({ ordered: [20] });
        const b = await shipToQc(second, 20);
        await withDeliveryNote(b.slug, sj);
        expect((await incomingService.detail(a.slug, SYSTEM_ACTOR)).delivery_note_number).toBe(sj);
        expect((await incomingService.detail(b.slug, SYSTEM_ACTOR)).delivery_note_number).toBe(sj);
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

        const importReader = staffActor([...QC_INCOMING_KEYS, "qc:category:import:read"]);
        const visible = await incomingService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc", po_slug: ctx.po.po_slug }, importReader);
        expect(visible.items.map((item) => item.slug)).toEqual([incoming.slug]);
        expect((await incomingService.detail(incoming.slug, importReader)).slug).toBe(incoming.slug);
        await expect(incomingService.detail("qci-unknown", SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_DOCUMENT_NOT_FOUND", statusCode: 404 });
    });

    test("list filters by status and prefix search on the Incoming, SJ, or PO number", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const incoming = await shipToQc(ctx, 10);
        await withDeliveryNote(incoming.slug, "SJ-FIND-1");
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
        // B: received and counted (HOLD 40 stays in QUALITY_CHECK until a decision; the decision flow is in incoming.decision.test.ts).
        const ctxB = await seedItemQcContext({ ordered: [40] });
        const shippedB = await shipToQc(ctxB, 40);
        const receivedB = await receiveAtQc(ctxB, shippedB.slug, [{ qty: 40 }]);
        const itemB = receivedB.items![0]!;
        const counted = (await incomingService.recordCounts(shippedB.slug, countBody(receivedB, [countItem(itemB.lots[0]!, { unit: itemB.unit.name, ...MATCHES_SJ })]), SYSTEM_ACTOR)).incoming;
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
        expect(row(awaiting.slug).summary).toMatchObject({ delivery_note_qty: 90, received_qty: 0, lot_count: 0, counted_lot_count: 0, supplier_open_qty: 150 });
        expect(row(counted.slug).summary).toMatchObject({
            delivery_note_qty: 40, received_qty: 40, accepted_qty: 40, good_qty: 0, hold_qty: 40, reject_qty: 0, lot_count: 1, counted_lot_count: 1, supplier_open_qty: 0,
        });
        expect(row(cancelled.slug).summary).toMatchObject({ delivery_note_qty: 20, received_qty: 0, hold_qty: 0, lot_count: 0, supplier_open_qty: 100 });
        for (const item of list.items) {
            // The list row is the detail without the detail-only fields, plus the item names in detail order (qc/incoming-item BR1).
            const { items, timeline, attachments, ...rest } = await incomingService.detail(item.slug, SYSTEM_ACTOR);
            expect(items).toBeDefined();
            const { item_previews, ...summary } = item;
            expect(summary).toEqual(rest);
            expect(item_previews).toEqual(items!.map((line) => ({ slug: line.slug, name: line.item.name })));
            expect(item).not.toHaveProperty("items");
        }
    });
});

// Back-merge T6: main named the items by the PO line snapshot (`rm_name_snapshot`) with the RM name as the fallback. On staging the
// list reads `items.name` through `purchase_order_items.item_id`, the same name as the detail (BR3); there is no snapshot fallback.
// The Incomings come from the shipment save (`shipToQc`, 60 per line unless a case says more); the LEGACY create is gone.
describe("QC Incoming list item names (qc/incoming-item BR1, BR5, BR6)", () => {
    const listQuery = (query: Record<string, unknown> = {}) => QueryQCIncomingSchema.parse({ take: 500, ...query });
    const nameItems = async (ctx: ItemQcContext, names: readonly string[]) => {
        for (const [index, name] of names.entries()) {
            await prisma.item.update({ where: { id: ctx.po.item_ids[index]! }, data: { name } });
        }
    };
    /** An Incoming of every PO line (60 each) from the shipment save. */
    const shipAll = (ctx: ItemQcContext) => shipToQc(ctx, ctx.po.po_item_slugs.map(() => 60));
    const rowOf = async (slug: string, actor = SYSTEM_ACTOR) =>
        (await incomingService.list(listQuery(), actor)).items.find((item) => item.slug === slug);

    test("AC1: a PO subset shows each arrived item once, whatever its lot count, and the total counts Incoming records", async () => {
        const ctx = await seedItemQcContext({ ordered: [100, 100, 100] });
        await nameItems(ctx, ["Item A", "Item B", "Item C"]);
        const itemB = ctx.po.po_item_slugs[1]!;
        const created = await shipToQc(ctx, [0, 40, 0]);
        const received = (await incomingService.receive(created.slug, {
            expected_version: created.version, expected_po_version: created.po.version, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: itemB, received_qty: 20, supplier_batch: "LOT-1" }, { po_item_slug: itemB, received_qty: 20, supplier_batch: "LOT-2" }],
        }, SYSTEM_ACTOR)).incoming;
        expect(received.items).toHaveLength(1);
        expect(received.items![0]!.lots).toHaveLength(2);

        const list = await incomingService.list(listQuery(), SYSTEM_ACTOR);

        expect(list.total).toBe(1);
        expect(list.items[0]!.item_previews).toEqual([{ slug: received.items![0]!.slug, name: "Item B" }]);
        expect(list.items[0]!.summary).toMatchObject({ delivery_note_qty: 40, received_qty: 40, lot_count: 2 });
    });

    test("BR1: names follow the detail order of the Incoming items, created time first and the id for ties", async () => {
        const ctx = await seedItemQcContext({ ordered: [100, 100, 100] });
        await nameItems(ctx, ["Item A", "Item B", "Item C"]);
        const created = await shipAll(ctx);
        const itemOf = (index: number) => created.items!.find((item) => item.po_item_slug === ctx.po.po_item_slugs[index])!;
        const at = (seconds: number) => new Date(Date.UTC(2026, 11, 1, 0, 0, seconds));
        await prisma.qCIncomingItem.update({ where: { slug: itemOf(0).slug }, data: { created_at: at(3) } });
        await prisma.qCIncomingItem.update({ where: { slug: itemOf(1).slug }, data: { created_at: at(1) } });
        await prisma.qCIncomingItem.update({ where: { slug: itemOf(2).slug }, data: { created_at: at(2) } });

        const timed = await rowOf(created.slug);

        expect(timed!.item_previews!.map((item) => item.name)).toEqual(["Item B", "Item C", "Item A"]);
        await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug: created.slug } }, data: { created_at: at(5) } });
        const byId = await prisma.qCIncomingItem.findMany({ where: { incoming: { slug: created.slug } }, orderBy: { id: "asc" }, select: { slug: true } });
        const tied = await rowOf(created.slug);
        expect(tied!.item_previews!.map((item) => item.slug)).toEqual(byId.map((item) => item.slug));
        const detail = await incomingService.detail(created.slug, SYSTEM_ACTOR);
        expect(tied!.item_previews).toEqual(detail.items!.map((item) => ({ slug: item.slug, name: item.item.name })));
    });

    // Back-merge T6 (BR3): main's AC2 "the PO snapshot wins over a renamed RM" becomes "a renamed item: the list shows the same name as
    // the detail", also for a deleted item. Main's empty-name case has no item form: items.name is required.
    test("AC2, N5: a renamed item, also a deleted one, shows its new name in the list, the same name as the detail", async () => {
        const ctx = await seedItemQcContext({ ordered: [100, 100] });
        await nameItems(ctx, ["Nama lama", "Nama lama"]);
        const created = await shipAll(ctx);
        await prisma.item.update({ where: { id: ctx.po.item_ids[0]! }, data: { name: "Nama item baru" } });
        await prisma.item.update({ where: { id: ctx.po.item_ids[1]! }, data: { name: "Nama item terhapus", deleted_at: new Date() } });

        const row = await rowOf(created.slug);
        const detail = await incomingService.detail(created.slug, SYSTEM_ACTOR);

        const nameOf = (index: number) => row!.item_previews!.find((item) =>
            item.slug === detail.items!.find((line) => line.po_item_slug === ctx.po.po_item_slugs[index])!.slug)!.name;
        expect([nameOf(0), nameOf(1)]).toEqual(["Nama item baru", "Nama item terhapus"]);
        expect(row!.item_previews).toEqual(detail.items!.map((item) => ({ slug: item.slug, name: item.item.name })));
        for (const preview of row!.item_previews!) expect(Object.keys(preview).sort()).toEqual(["name", "slug"]);
    });

    test("equal names stay separate items with their own slugs", async () => {
        const ctx = await seedItemQcContext({ ordered: [100, 100] });
        await nameItems(ctx, ["Botol 30 ml", "Botol 30 ml"]);
        const created = await shipAll(ctx);

        const row = await rowOf(created.slug);

        expect(row!.item_previews!.map((item) => item.name)).toEqual(["Botol 30 ml", "Botol 30 ml"]);
        expect(new Set(row!.item_previews!.map((item) => item.slug))).toEqual(new Set(created.items!.map((item) => item.slug)));
    });

    test("AC10, AB4: a local-only reader filtering by an import PO gets no row and no name; the unfiltered page holds none of its items", async () => {
        const imported = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        await nameItems(imported, ["Barang impor rahasia"]);
        const importIncoming = await shipAll(imported);
        const local = await seedItemQcContext({ ordered: [100], base: imported });
        const localIncoming = await shipAll(local);
        const localOnly = staffActor([...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS]);

        const filtered = await incomingService.list(listQuery({ po_slug: imported.po.po_slug }), localOnly);
        const page = await incomingService.list(listQuery(), localOnly);

        expect({ items: filtered.items, total: filtered.total }).toEqual({ items: [], total: 0 });
        expect(page.items.map((item) => item.slug)).toEqual([localIncoming.slug]);
        const shown = page.items.flatMap((item) => item.item_previews ?? []);
        expect(shown.map((item) => item.slug)).not.toContain(importIncoming.items![0]!.slug);
        expect(shown.map((item) => item.name)).not.toContain("Barang impor rahasia");
    });

    test("AC12: a search for an item name matches nothing; AC13: a PO number prefix with a status finds the row, its names, and its detail", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        await nameItems(ctx, ["Minyak Melati"]);
        const created = await shipAll(ctx);
        const poNumber = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ctx.po.po_slug }, select: { po_number: true } })).po_number!;

        const byName = await incomingService.list(listQuery({ search: "Minyak Melati" }), SYSTEM_ACTOR);
        const byPo = await incomingService.list(listQuery({ search: poNumber.slice(0, poNumber.length - 2), status: "AWAITING_RECEIPT" }), SYSTEM_ACTOR);

        expect({ items: byName.items, total: byName.total }).toEqual({ items: [], total: 0 });
        expect(byPo.items.map((item) => item.slug)).toEqual([created.slug]);
        expect(byPo.items[0]!.item_previews).toEqual([{ slug: created.items![0]!.slug, name: "Minyak Melati" }]);
        expect((await incomingService.detail(byPo.items[0]!.slug, SYSTEM_ACTOR)).incoming_number).toBe(byPo.items[0]!.incoming_number);
    });

    test("an empty page answers no rows; a row without items maps to an empty name list", async () => {
        const empty = await incomingService.list(listQuery({ search: "TIDAK-ADA" }), SYSTEM_ACTOR);
        expect({ items: empty.items, total: empty.total }).toEqual({ items: [], total: 0 });

        const ctx = await seedItemQcContext({ ordered: [100] });
        const created = await shipAll(ctx);
        const [row] = await prisma.qCIncoming.findMany({ where: { slug: created.slug }, select: incomingRead.incomingListSelect });

        expect(incomingRead.mapIncomingListRow({ ...row!, items: [] }, new Map(), new Map()).item_previews).toEqual([]);
    });

    test("N1: a PO item without a resolved name is an internal error, never a silently skipped item", async () => {
        const ctx = await seedItemQcContext({ ordered: [100, 100] });
        const created = await shipAll(ctx);
        const [row] = await prisma.qCIncoming.findMany({ where: { slug: created.slug }, select: incomingRead.incomingListSelect });
        const partial = new Map([[row!.items[0]!.po_item_id, "Hanya satu"]]);

        expect(() => incomingRead.mapIncomingListRow(row!, new Map(), partial)).toThrow(/display name/);
        expect(() => incomingRead.mapIncomingListRow(row!, new Map(), new Map())).toThrow(/display name/);
    });

    test("N4, D09: one page runs the coverage and one name statement with one array bind, for one item or many rows of many items", async () => {
        const single = await seedItemQcContext({ ordered: [100] });
        const one = await shipAll(single);
        const many: string[] = [];
        for (let index = 0; index < 3; index++) {
            const ctx = await seedItemQcContext({ ordered: [100, 100, 100], base: single });
            many.push((await shipAll(ctx)).slug);
        }
        const pool = new Pool({ connectionString: process.env.DATABASE_URL });
        const logged = new PrismaClient({ adapter: new PrismaPg(pool), log: [{ emit: "event", level: "query" }] });
        const statements: Array<{ query: string; params: string }> = [];
        logged.$on("query", (event) => { statements.push({ query: event.query, params: event.params }); });
        try {
            const run = async (slugs: string[]) => {
                const rows = await prisma.qCIncoming.findMany({ where: { slug: { in: slugs } }, select: incomingRead.incomingListSelect });
                statements.length = 0;
                const projected = await incomingRead.projectIncomingList(logged, rows);
                return { projected, statements: [...statements] };
            };

            const small = await run([one.slug]);
            const large = await run(many);
            const none = await run([]);

            expect(small.projected[0]!.item_previews).toHaveLength(1);
            expect(large.projected.flatMap((row) => row.item_previews ?? [])).toHaveLength(9);
            expect(large.statements.length).toBe(small.statements.length);
            expect(small.statements).toHaveLength(2);
            // Back-merge T6: the name read joins the items of the PO lines (main read rm_name_snapshot and raw_materials).
            const nameReads = large.statements.filter((statement) => statement.query.includes("JOIN items"));
            expect(nameReads).toHaveLength(1);
            expect((JSON.parse(nameReads[0]!.params) as unknown[]).length).toBe(1);
            expect(none).toEqual({ projected: [], statements: [] });
        } finally {
            await logged.$disconnect();
            await pool.end();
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
