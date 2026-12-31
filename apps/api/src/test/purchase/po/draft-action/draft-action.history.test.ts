import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import {
    draftMergedNote,
    draftSplitNote,
    signOffIdsByPo,
    supplierChangedNote,
    writeDraftMergedHistory,
    writeDraftMovedHistory,
    writeDraftSplitHistory,
    writeSupplierChangedHistory,
    writeUnitEvents,
} from "../../../../modules/application/purchase/po/draft-action/draft-action.history.shared.js";
import { parseHistoryChanges } from "../../../../modules/application/purchase/internal/purchase-order-history.shared.js";
import { poItemFixture } from "../po-item.fixture.js";

// T11 (be-basis, N5, BR15, BR16, S02, S17): the three history row writers and the unit event writer of the PU2 draft actions.
// Shapes: docs/modules/purchase/draft-flexibility/data.md → History row shape, Unit event rows.

const PREFIX = "DAH-";
const ACTOR = "draft-action-history@test.local";
const SIGNER = "draft-action-history-signer@test.local";
const YEAR = 2074;
const fixture = poItemFixture(PREFIX);
const D = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);
const inTransaction = <T>(work: (tx: Prisma.TransactionClient) => Promise<T>) => prisma.$transaction(work, { timeout: 30_000, maxWait: 10_000 });

async function cleanup(): Promise<void> {
    await prisma.recommendationUnitEvent.deleteMany({ where: { OR: [{ actor_email: ACTOR }, { sign_off: { signer_email: SIGNER } }] } });
    await fixture.cleanup();
    await prisma.recommendationSignOff.deleteMany({ where: { signer_email: SIGNER } });
    await prisma.rMWorkOrder.deleteMany({ where: { created_by: ACTOR } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX}S-` } } });
}
beforeAll(cleanup);
afterEach(cleanup);
afterAll(cleanup);

async function createDraft(supplierId: number): Promise<{ id: string; slug: string }> {
    const slug = `${PREFIX}po-${crypto.randomUUID().slice(0, 8)}`.toLowerCase();
    const po = await prisma.purchaseOrder.create({
        data: { slug, supplier_id: supplierId, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR },
    });
    return { id: po.id, slug: po.slug };
}

let month = 0;
async function createSignOff(group: "FFO" | "FP_LOCAL" = "FFO"): Promise<{ id: string; month: number }> {
    month = (month % 12) + 1;
    const row = await prisma.recommendationSignOff.create({
        data: {
            scope: "RM_GROUP", planning_group: group, month, year: YEAR, fingerprint: "e".repeat(64), signer_account_id: "dah-signer", signer_email: SIGNER, signer_name: "DAH signer",
            role: "APPROVER", ended_at: new Date(), ended_by: SIGNER, end_reason: "REVOKED",
        },
    });
    return { id: row.id, month };
}

/** A line with one allocation that carries the sign-off, in the draft: the way a unit sits in a draft. */
async function addAllocatedLine(poId: string, signOffId: string, tag: string): Promise<void> {
    const item = await fixture.createItem(`${PREFIX}${tag}`);
    const wo = await prisma.rMWorkOrder.create({
        data: { item_id: item.id, item_type: "RM", month: 1, year: YEAR, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    });
    const line = await prisma.purchaseOrderItem.create({
        data: {
            slug: `${PREFIX}line-${tag}`.toLowerCase(), po_id: poId, item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
            rm_code_snapshot: item.sku, rm_name_snapshot: tag, rm_uom_snapshot: "KG", ordered_qty: 5, unit_price: 10,
        },
    });
    await prisma.pOWorkOrderAllocation.create({
        data: { work_order_id: wo.id, po_item_id: line.id, allocated_qty: 5, created_by: ACTOR, recommendation_sign_off_id: signOffId, work_order_priority: "PRIORITY" },
    });
}

const SUPPLIER_A = { id: 1, slug: "sup-a", name: "Supplier A", category: "LOCAL" as const };
const SUPPLIER_B = { id: 2, slug: "sup-b", name: "Supplier B", category: "IMPORT" as const };

describe("SUPPLIER_CHANGED history row (BR15, BR21)", () => {
    test("writes one row without a line, with the actor, the note, the decimals as strings, and only the changed keys", async () => {
        const supplier = await fixture.createSupplier("a");
        const po = await createDraft(supplier.id);

        await inTransaction((tx) => writeSupplierChangedHistory(tx, {
            poId: po.id, actorEmail: ACTOR, reason: "Harga lebih baik", version: { before: 3, after: 4 },
            supplier: { before: SUPPLIER_A, after: SUPPLIER_B },
            currency: { before: "IDR", after: "USD" },
            lines: [
                { slug: "line-1", unit_price_before: D(1000), unit_price_after: D("0.5") },
                { slug: "line-2", unit_price_before: D(7), unit_price_after: D(7) },
                { slug: "line-3", unit_price_before: D(5), unit_price_after: null },
            ],
            totals: {
                before: { subtotal_amount: D(100), total_amount: D(110), supplier_payable_amount: D(110) },
                after: { subtotal_amount: D(100), total_amount: D("120.5"), supplier_payable_amount: D(110) },
            },
        }));

        const rows = await prisma.purchaseOrderChange.findMany({ where: { po_id: po.id } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ type: "SUPPLIER_CHANGED", po_item_id: null, created_by: ACTOR, reason: "Harga lebih baik" });
        expect(rows[0]!.before).toEqual({
            version: 3, header: { supplier: SUPPLIER_A, currency: "IDR" },
            lines: { "line-1": { unit_price: "1000.0000" }, "line-3": { unit_price: "5.0000" } }, totals: { total_amount: "110.00" },
        });
        expect(rows[0]!.after).toEqual({
            version: 4, header: { supplier: SUPPLIER_B, currency: "USD" },
            lines: { "line-1": { unit_price: "0.5000" }, "line-3": null }, totals: { total_amount: "120.50" },
        });
    });

    test("a line move adds moved_lines and moved_to on the origin, and moved_from on the target", async () => {
        const supplier = await fixture.createSupplier("b");
        const origin = await createDraft(supplier.id);
        const target = await createDraft(supplier.id);
        const common = {
            actorEmail: ACTOR, reason: "Pindah", supplier: { before: SUPPLIER_A, after: SUPPLIER_B }, currency: { before: "IDR" as const, after: "IDR" as const }, lines: [],
            totals: { before: { subtotal_amount: D(0), total_amount: D(0), supplier_payable_amount: D(0) }, after: { subtotal_amount: D(0), total_amount: D(0), supplier_payable_amount: D(0) } },
        };
        const moved = [{ line_slug: "line-1", item_name: "Alkohol", ordered_qty: D("12.5") }];

        await inTransaction(async (tx) => {
            await writeSupplierChangedHistory(tx, { ...common, poId: origin.id, version: { before: 1, after: 2 }, moved: { lines: moved, to: target.slug, from: null } });
            await writeSupplierChangedHistory(tx, { ...common, poId: target.id, version: { before: 0, after: 1 }, moved: { lines: moved, to: null, from: origin.slug } });
        });

        const originRow = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: origin.id } });
        const targetRow = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: target.id } });
        expect(originRow.after).toMatchObject({ moved_lines: [{ line_slug: "line-1", item_name: "Alkohol", ordered_qty: "12.50" }], moved_to: target.slug });
        expect(originRow.after).not.toHaveProperty("moved_from");
        expect(targetRow.after).toMatchObject({ moved_lines: [{ line_slug: "line-1", item_name: "Alkohol", ordered_qty: "12.50" }], moved_from: origin.slug });
        expect(targetRow.after).not.toHaveProperty("moved_to");
        expect(targetRow.before).toEqual({ version: 0, header: { supplier: SUPPLIER_A } });
    });

    test("LQ1: a moved line stays in the row when its price before and after are equal; a line that stays still drops", async () => {
        const supplier = await fixture.createSupplier("c");
        const target = await createDraft(supplier.id);
        const zero = { subtotal_amount: D(0), total_amount: D(0), supplier_payable_amount: D(0) };
        const moved = [{ line_slug: "line-1", item_name: "Alkohol", ordered_qty: D("12.5") }];

        await inTransaction((tx) => writeSupplierChangedHistory(tx, {
            poId: target.id, actorEmail: ACTOR, reason: "Pindah", version: { before: 0, after: 1 }, supplier: { before: SUPPLIER_A, after: SUPPLIER_B },
            currency: { before: "IDR", after: "IDR" },
            lines: [{ slug: "line-1", unit_price_before: D(1000), unit_price_after: D(1000) }],
            totals: { before: zero, after: zero }, moved: { lines: moved, to: null, from: "origin-draft" },
        }));
        await inTransaction((tx) => writeSupplierChangedHistory(tx, {
            poId: target.id, actorEmail: ACTOR, reason: "Tanpa pindah", version: { before: 1, after: 2 }, supplier: { before: SUPPLIER_A, after: SUPPLIER_B },
            currency: { before: "IDR", after: "IDR" },
            lines: [{ slug: "line-2", unit_price_before: D(7), unit_price_after: D(7) }],
            totals: { before: zero, after: zero },
        }));

        const rows = await prisma.purchaseOrderChange.findMany({ where: { po_id: target.id }, orderBy: { created_at: "asc" } });
        expect(rows[0]!.before).toMatchObject({ lines: { "line-1": { unit_price: "1000.0000" } } });
        expect(rows[0]!.after).toMatchObject({ lines: { "line-1": { unit_price: "1000.0000" } } });
        expect(rows[1]!.before).not.toHaveProperty("lines");
    });

    test("an empty note is refused with 400 and writes no row (BR21)", async () => {
        const supplier = await fixture.createSupplier("c");
        const po = await createDraft(supplier.id);
        const input = {
            poId: po.id, actorEmail: ACTOR, version: { before: 1, after: 2 }, supplier: { before: SUPPLIER_A, after: SUPPLIER_B }, currency: { before: "IDR" as const, after: "IDR" as const }, lines: [],
            totals: { before: { subtotal_amount: D(0), total_amount: D(0), supplier_payable_amount: D(0) }, after: { subtotal_amount: D(0), total_amount: D(0), supplier_payable_amount: D(0) } },
        };

        await expect(inTransaction((tx) => writeSupplierChangedHistory(tx, { ...input, reason: "   " }))).rejects.toMatchObject({ statusCode: 400 });
        await expect(inTransaction((tx) => writeSupplierChangedHistory(tx, { ...input, reason: "x".repeat(501) }))).rejects.toMatchObject({ statusCode: 400 });
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id } })).toBe(0);
    });
});

describe("DRAFT_MERGED history row (BR15)", () => {
    test("one row on the main draft: merged_from, the origin slug of each line, and the changed header values", async () => {
        const supplier = await fixture.createSupplier("m");
        const main = await createDraft(supplier.id);

        await inTransaction((tx) => writeDraftMergedHistory(tx, {
            poId: main.id, actorEmail: ACTOR, reason: null, version: { before: 2, after: 3 },
            mergedFrom: [{ po_id: "po-9", slug: "draft-9", po_label: "Draft 9" }],
            lines: [
                { slug: "line-1", ordered_qty_before: D(10), ordered_qty_after: D(14), origin_slug: "line-9" },
                { slug: "line-new", ordered_qty_before: null, ordered_qty_after: D("3.5"), origin_slug: "line-new" },
            ],
            header: { payment_terms: { before: [{ percent_of_total: "100.00", amount: "10.00" }], after: [{ percent_of_total: "100.00", amount: "14.00" }] } },
        }));

        const row = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: main.id } });
        expect(row).toMatchObject({ type: "DRAFT_MERGED", po_item_id: null, created_by: ACTOR, reason: null });
        expect(row.before).toEqual({
            version: 2, lines: { "line-1": { ordered_qty: "10.00" }, "line-new": null },
            header: { payment_terms: [{ percent_of_total: "100.00", amount: "10.00" }] },
        });
        expect(row.after).toEqual({
            version: 3, merged_from: [{ po_id: "po-9", slug: "draft-9", po_label: "Draft 9" }],
            lines: { "line-1": { ordered_qty: "14.00", origin_slug: "line-9" }, "line-new": { ordered_qty: "3.50", origin_slug: "line-new" } },
            header: { payment_terms: [{ percent_of_total: "100.00", amount: "14.00" }] },
        });
    });

    test("more than 9 merged drafts or 100 lines is refused and writes no row (L458)", async () => {
        const supplier = await fixture.createSupplier("n");
        const main = await createDraft(supplier.id);
        const from = (count: number) => Array.from({ length: count }, (_, index) => ({ po_id: `p${index}`, slug: `d${index}`, po_label: `D${index}` }));
        const lines = (count: number) => Array.from({ length: count }, (_, index) => ({ slug: `l${index}`, ordered_qty_before: null, ordered_qty_after: D(1), origin_slug: `l${index}` }));
        const base = { poId: main.id, actorEmail: ACTOR, reason: null, version: { before: 1, after: 2 } };

        await expect(inTransaction((tx) => writeDraftMergedHistory(tx, { ...base, mergedFrom: from(10), lines: lines(1) }))).rejects.toMatchObject({ statusCode: 422 });
        await expect(inTransaction((tx) => writeDraftMergedHistory(tx, { ...base, mergedFrom: from(1), lines: lines(101) }))).rejects.toMatchObject({ statusCode: 422 });
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: main.id } })).toBe(0);
    });
});

describe("DRAFT_SPLIT history rows (BR15)", () => {
    test("one row on the origin and one on each new draft, with the shapes of data.md", async () => {
        const supplier = await fixture.createSupplier("s");
        const origin = await createDraft(supplier.id);
        const created = await createDraft(supplier.id);

        await inTransaction((tx) => writeDraftSplitHistory(tx, {
            actorEmail: ACTOR, reason: "Pisah per Priority",
            origin: {
                poId: origin.id, version: { before: 4, after: 5 },
                lines: [{ slug: "line-1", ordered_qty_before: D(12), ordered_qty_after: D(7) }], splitTo: [{ slug: created.slug }],
            },
            created: [{
                poId: created.id, version: 1, splitFrom: { slug: origin.slug, po_label: "Draft O" },
                lines: [{ slug: "line-1-b", ordered_qty: D(5), unit_price: D("500"), origin_slug: "line-1" }],
            }],
        }));

        const originRow = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: origin.id } });
        const newRow = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: created.id } });
        expect(originRow).toMatchObject({ type: "DRAFT_SPLIT", po_item_id: null, created_by: ACTOR, reason: "Pisah per Priority" });
        expect(originRow.before).toEqual({ version: 4, lines: { "line-1": { ordered_qty: "12.00" } } });
        expect(originRow.after).toEqual({ version: 5, lines: { "line-1": { ordered_qty: "7.00" } }, split_to: [{ slug: created.slug }] });
        expect(newRow).toMatchObject({ type: "DRAFT_SPLIT", po_item_id: null, created_by: ACTOR, reason: "Pisah per Priority" });
        expect(newRow.before).toEqual({ version: 0 });
        expect(newRow.after).toEqual({
            version: 1, split_from: { slug: origin.slug, po_label: "Draft O" },
            lines: { "line-1-b": { ordered_qty: "5.00", unit_price: "500.0000", origin_slug: "line-1" } },
        });
    });

    test("more than 10 new drafts is refused and writes no row (L458)", async () => {
        const supplier = await fixture.createSupplier("t");
        const origin = await createDraft(supplier.id);
        const created = Array.from({ length: 11 }, (_, index) => ({ poId: `p${index}`, version: 1, splitFrom: { slug: origin.slug, po_label: "O" }, lines: [] }));

        await expect(inTransaction((tx) => writeDraftSplitHistory(tx, {
            actorEmail: ACTOR, reason: null, origin: { poId: origin.id, version: { before: 1, after: 2 }, lines: [], splitTo: created.map((row) => ({ slug: row.poId })) }, created,
        }))).rejects.toMatchObject({ statusCode: 422 });
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: origin.id } })).toBe(0);
    });
});

describe("DRAFT_SPLIT history rows with an existing destination (draft-move-panel flow.md → History rows)", () => {
    test("AC8: the twin shows its own quantity before and its total after; a line that comes in has no before", async () => {
        const supplier = await fixture.createSupplier("m");
        const origin = await createDraft(supplier.id);
        const destination = await createDraft(supplier.id);

        await inTransaction((tx) => writeDraftMovedHistory(tx, {
            actorEmail: ACTOR, reason: "",
            origin: {
                poId: origin.id, slug: origin.slug, version: { before: 4, after: 5 },
                lines: [
                    { slug: "botol-a", ordered_qty_before: D(2000), ordered_qty_after: D(1500) },
                    { slug: "label-a", ordered_qty_before: D(300), ordered_qty_after: D(0) },
                ],
            },
            destination: {
                poId: destination.id, slug: destination.slug, version: { before: 7, after: 8 },
                lines: [
                    { slug: "botol-b", ordered_qty_before: D(1000), ordered_qty_after: D(1500), unit_price: D(900), origin_slug: "botol-a" },
                    { slug: "label-a", ordered_qty_before: null, ordered_qty_after: D(300), unit_price: D("500"), origin_slug: "label-a" },
                ],
            },
        }));

        const originRow = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: origin.id } });
        const destinationRow = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: destination.id } });
        expect(originRow).toMatchObject({ type: "DRAFT_SPLIT", po_item_id: null, created_by: ACTOR, reason: null });
        expect(originRow.before).toEqual({ version: 4, lines: { "botol-a": { ordered_qty: "2000.00" }, "label-a": { ordered_qty: "300.00" } } });
        expect(originRow.after).toEqual({ version: 5, lines: { "botol-a": { ordered_qty: "1500.00" }, "label-a": { ordered_qty: "0.00" } }, moved_to: destination.slug });
        expect(destinationRow).toMatchObject({ type: "DRAFT_SPLIT", po_item_id: null, created_by: ACTOR, reason: null });
        expect(destinationRow.before).toEqual({ version: 7, lines: { "botol-b": { ordered_qty: "1000.00" }, "label-a": null } });
        expect(destinationRow.after).toEqual({
            version: 8, moved_from: origin.slug,
            lines: {
                "botol-b": { ordered_qty: "1500.00", unit_price: "900.0000", origin_slug: "botol-a" },
                "label-a": { ordered_qty: "300.00", unit_price: "500.0000", origin_slug: "label-a" },
            },
        });
        // The history read shows the move without a new rule.
        const changes = parseHistoryChanges("DRAFT_SPLIT", destinationRow.before, destinationRow.after);
        expect(changes).toContainEqual({ field: "moved_from", line_slug: null, before: null, after: origin.slug });
        expect(changes).toContainEqual({ field: "ordered_qty", line_slug: "botol-b", before: "1000.00", after: "1500.00" });
    });

    test("more than 100 lines is refused and writes no row (L458)", async () => {
        const supplier = await fixture.createSupplier("n");
        const origin = await createDraft(supplier.id);
        const destination = await createDraft(supplier.id);
        const lines = Array.from({ length: 101 }, (_, index) => ({ slug: `l${index}`, ordered_qty_before: D(1), ordered_qty_after: D(0) }));

        await expect(inTransaction((tx) => writeDraftMovedHistory(tx, {
            actorEmail: ACTOR, reason: null, origin: { poId: origin.id, slug: origin.slug, version: { before: 1, after: 2 }, lines },
            destination: { poId: destination.id, slug: destination.slug, version: { before: 1, after: 2 }, lines: [] },
        }))).rejects.toMatchObject({ statusCode: 422 });
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: { in: [origin.id, destination.id] } } })).toBe(0);
    });
});

describe("unit events (BR16, recommendation BR22)", () => {
    test("writes one row per affected unit with the sign-off identity, the PO copy, and the note", async () => {
        const first = await createSignOff("FFO");
        const second = await createSignOff("FP_LOCAL");

        await inTransaction((tx) => writeUnitEvents(tx, ACTOR, [
            { eventType: "DRAFT_PO_SUPPLIER_CHANGED", signOffIds: [first.id, second.id, first.id], poSlug: "draft-a", poNumber: null, supplierName: "Supplier Baru", note: supplierChangedNote("Supplier Lama") },
        ]));

        const rows = await prisma.recommendationUnitEvent.findMany({ where: { actor_email: ACTOR }, orderBy: { month: "asc" } });
        expect(rows).toHaveLength(2);
        expect(rows.map((row) => ({
            scope: row.scope, planning_group: row.planning_group, prodev_projection_id: row.prodev_projection_id, month: row.month, year: row.year, event_type: row.event_type,
            actor_email: row.actor_email, sign_off_id: row.sign_off_id, po_slug: row.po_slug, po_number: row.po_number, supplier_name: row.supplier_name, work_order_id: row.work_order_id, note: row.note,
        }))).toEqual([first, second].map((signOff, index) => ({
            scope: "RM_GROUP", planning_group: index === 0 ? "FFO" : "FP_LOCAL", prodev_projection_id: null, month: signOff.month, year: YEAR, event_type: "DRAFT_PO_SUPPLIER_CHANGED",
            actor_email: ACTOR, sign_off_id: signOff.id, po_slug: "draft-a", po_number: null, supplier_name: "Supplier Baru", work_order_id: null, note: "Dari Supplier Lama",
        })));
    });

    test("merged, split, and created events carry the note texts of data.md", async () => {
        const unit = await createSignOff();

        await inTransaction((tx) => writeUnitEvents(tx, ACTOR, [
            { eventType: "DRAFT_PO_MERGED", signOffIds: [unit.id], poSlug: "removed-draft", poNumber: null, supplierName: "S", note: draftMergedNote("main-draft") },
            { eventType: "DRAFT_PO_SPLIT", signOffIds: [unit.id], poSlug: "origin-draft", poNumber: null, supplierName: "S", note: draftSplitNote(3) },
            { eventType: "DRAFT_PO_CREATED", signOffIds: [unit.id], poSlug: "new-draft", poNumber: null, supplierName: "S", note: null },
        ]));

        const rows = await prisma.recommendationUnitEvent.findMany({ where: { actor_email: ACTOR } });
        const byType = Object.fromEntries(rows.map((row) => [row.event_type, [row.po_slug, row.note]]));
        expect(byType).toEqual({
            DRAFT_PO_MERGED: ["removed-draft", "Digabung ke main-draft"], DRAFT_PO_SPLIT: ["origin-draft", "Dipisah ke 3 draft"], DRAFT_PO_CREATED: ["new-draft", null],
        });
    });

    test("the note builders keep the bounds of data.md: the old supplier name is cut at 100 characters", () => {
        expect(supplierChangedNote("x".repeat(150))).toBe(`Dari ${"x".repeat(100)}`);
        expect(draftMergedNote("m".repeat(255)).length).toBe(255 + 12);
    });

    test("a manual draft has no sign-off, so it writes no event", async () => {
        const supplier = await fixture.createSupplier("e");
        const manual = await createDraft(supplier.id);
        const item = await fixture.createItem(`${PREFIX}m1`);
        await prisma.purchaseOrderItem.create({
            data: {
                slug: `${PREFIX}manual-line`.toLowerCase(), po_id: manual.id, item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: item.sku, rm_name_snapshot: "manual", rm_uom_snapshot: "KG", ordered_qty: 1, manual_qty: 1, unit_price: 1,
            },
        });

        const bySlug = await inTransaction((tx) => signOffIdsByPo(tx, [manual.id]));
        await inTransaction((tx) => writeUnitEvents(tx, ACTOR, [
            { eventType: "DRAFT_PO_SPLIT", signOffIds: bySlug.get(manual.id) ?? [], poSlug: manual.slug, poNumber: null, supplierName: "S", note: draftSplitNote(2) },
        ]));

        expect(bySlug.get(manual.id) ?? []).toEqual([]);
        expect(await prisma.recommendationUnitEvent.count({ where: { actor_email: ACTOR } })).toBe(0);
    });

    test("signOffIdsByPo lists the distinct sign-offs of the allocations of each draft", async () => {
        const supplier = await fixture.createSupplier("f");
        const draftOne = await createDraft(supplier.id);
        const draftTwo = await createDraft(supplier.id);
        const unitA = await createSignOff("FFO");
        const unitB = await createSignOff("FP_LOCAL");
        await addAllocatedLine(draftOne.id, unitA.id, "a1");
        await addAllocatedLine(draftOne.id, unitA.id, "a2");
        await addAllocatedLine(draftOne.id, unitB.id, "b1");
        await addAllocatedLine(draftTwo.id, unitB.id, "b2");

        const map = await inTransaction((tx) => signOffIdsByPo(tx, [draftOne.id, draftTwo.id]));

        expect([...(map.get(draftOne.id) ?? [])].sort()).toEqual([unitA.id, unitB.id].sort());
        expect(map.get(draftTwo.id)).toEqual([unitB.id]);
    });

    test("an unknown sign-off id fails and writes nothing", async () => {
        await expect(inTransaction((tx) => writeUnitEvents(tx, ACTOR, [
            { eventType: "DRAFT_PO_SPLIT", signOffIds: [crypto.randomUUID()], poSlug: "x", poNumber: null, supplierName: "S", note: null },
        ]))).rejects.toThrow();
        expect(await prisma.recommendationUnitEvent.count({ where: { actor_email: ACTOR } })).toBe(0);
    });
});
