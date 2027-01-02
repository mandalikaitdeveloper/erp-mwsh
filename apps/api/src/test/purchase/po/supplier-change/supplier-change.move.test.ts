import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { RMWorkOrderPriority, SupplierCurrency } from "@prisma/client";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../../config/prisma.js";
import {
    changeSupplier,
    previewSupplierChange,
} from "../../../../modules/application/purchase/po/supplier-change/supplier-change.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { detail } from "../../../../modules/application/purchase/po/po.service.js";
import { cleanupLegacyRows, createLegacyRm } from "../../../fixtures/legacy-rows.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";

// T23 (be-supplier, N5, N6; README BR2, BR3, BR7, BR12, BR16, BR19, BR22, BR24; AC4, AC5, AC38, AB8): the line move of a supplier
// change, and two gaps of T22 (the master rate of a non-IDR supplier; the LEGACY_LINE refusal). A scene is DPO-001 of HELICONIA
// with Botol, Tutup Botol, and Label (10,000 pcs each); Label holds a Recommendation allocation with PRIORITY. SINAR links to Label.

const PREFIX = "SCM-";
const ACTOR = "supplier-move@test.local";
const SIGNER = "supplier-move-signer@test.local";
const YEAR = 2075;
// BR19 (PO date rule): the scene WO sits in the current business month and the drafts are dated its first day, so a draft with
// the Label allocation (WO_MONTH rule) and a draft without it (UP_TO_MONTH rule) both accept the date.
const [CURRENT_YEAR, CURRENT_MONTH] = currentPeriodMonth().split("-").map(Number) as [number, number];
const monthStart = (year: number, month: number): Date => new Date(Date.UTC(year, month - 1, 1));
const shiftMonth = (year: number, month: number, by: number): { year: number; month: number } => {
    const index = year * 12 + (month - 1) + by;
    return { year: Math.floor(index / 12), month: (index % 12) + 1 };
};
const SYSTEM_ACTOR: RequestUser = { id: "scm-system", role: "staff", perms: [], email: ACTOR, is_system: true };
const fixture = poItemFixture(PREFIX);
const NOTE = "Label lebih murah di SINAR";
const NOTES_OF_ORIGIN = "Catatan asal";
const DELIVERY = new Date("2075-12-31T00:00:00.000Z");

const createdSnapshotIds: string[] = [];

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "po-supplier-change:scm-" } } });
    await prisma.recommendationUnitEvent.deleteMany({ where: { OR: [{ actor_email: ACTOR }, { sign_off: { signer_email: SIGNER } }] } });
    await fixture.cleanup();
    await prisma.recommendationSignOff.deleteMany({ where: { signer_email: SIGNER } });
    await prisma.rMWorkOrder.deleteMany({ where: { created_by: ACTOR } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX}S-` } } });
    await cleanupLegacyRows();
    await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: createdSnapshotIds } } });
    createdSnapshotIds.length = 0;
}
beforeAll(cleanup);
afterEach(cleanup);
afterAll(cleanup);

type Supplier = { id: number; slug: string };
type Line = { id: string; slug: string };
type Scene = {
    heliconia: Supplier;
    sinar: Supplier;
    botol: PoItemRef;
    tutup: PoItemRef;
    label: PoItemRef;
    poId: string;
    slug: string;
    lines: { botol: Line; tutup: Line; label: Line };
    woId: number;
    signOffId: string;
};

const tagOf = (): string => randomUUID().slice(0, 8);

/** A General WO; the same RM and month hold one General WO only, so a second WO of one month is a Discontinue WO. */
async function makeWorkOrder(itemId: string, month: number, year: number, quantity = 10_000, source: "GENERAL" | "DISCONTINUE" = "GENERAL") {
    return prisma.rMWorkOrder.create({
        data: { item_id: itemId, item_type: "RM", month, year, quantity, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR, source },
    });
}

async function makeSignOff(month: number, year: number) {
    return prisma.recommendationSignOff.create({
        data: {
            scope: "RM_GROUP", planning_group: "FFO", month, year, fingerprint: "f".repeat(64), signer_account_id: "scm-signer", signer_email: SIGNER, signer_name: "SCM signer",
            role: "APPROVER", ended_at: new Date(), ended_by: SIGNER, end_reason: "REVOKED",
        },
    });
}

async function makePo(supplierId: number, name: string, options: { source?: "MANUAL" | "FORECAST_WORK_ORDER"; currency?: SupplierCurrency; rate?: number; notes?: string | null } = {}) {
    return prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}${name}-${tagOf()}`.toLowerCase(), supplier_id: supplierId, source: options.source ?? "FORECAST_WORK_ORDER", status: "DRAFT", currency: options.currency ?? "IDR",
            exchange_rate: options.rate ?? 1, version: 1, po_date: monthStart(CURRENT_YEAR, CURRENT_MONTH), expected_delivery_date: DELIVERY, notes: options.notes ?? null,
            subtotal_amount: 0, subtotal_amount_idr: 0, total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
            created_by: ACTOR, updated_by: ACTOR,
        },
    });
}

async function addLine(poId: string, item: PoItemRef, name: string, qty: number, price: number, manual: boolean): Promise<Line> {
    const unit = await prisma.unit.findUniqueOrThrow({ where: { id: item.unitId } });
    return prisma.purchaseOrderItem.create({
        data: {
            slug: `${PREFIX}line-${name}-${tagOf()}`.toLowerCase(), po_id: poId, item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
            rm_code_snapshot: item.sku, rm_name_snapshot: name, rm_uom_snapshot: unit.name, ordered_qty: qty, cancelled_qty: 0,
            manual_qty: manual ? qty : 0, manual_reason: manual ? "Stok" : null, unit_price: price, unit_price_idr: price, line_total: qty * price, line_total_idr: qty * price,
        },
        select: { id: true, slug: true },
    });
}

async function allocate(lineId: string, woId: number, qty: number, signOffId: string | null, priority: RMWorkOrderPriority | null): Promise<void> {
    await prisma.pOWorkOrderAllocation.create({
        data: { work_order_id: woId, po_item_id: lineId, allocated_qty: qty, created_by: ACTOR, recommendation_sign_off_id: signOffId, work_order_priority: priority },
    });
}

/** Sets the totals of an IDR draft from its lines, and one term of 100 percent. */
async function settle(poId: string, withTerm = false): Promise<void> {
    const lines = await prisma.purchaseOrderItem.findMany({ where: { po_id: poId } });
    const total = lines.reduce((sum, line) => sum + line.ordered_qty.toNumber() * line.unit_price.toNumber(), 0);
    await prisma.purchaseOrder.update({
        where: { id: poId },
        data: { subtotal_amount: total, subtotal_amount_idr: total, total_amount: total, total_amount_idr: total, supplier_payable_amount: total, supplier_payable_amount_idr: total },
    });
    if (withTerm) {
        await prisma.purchaseOrderPaymentTerm.create({
            data: { slug: `${PREFIX}term-${tagOf()}`.toLowerCase(), po_id: poId, percent_of_total: 100, due_date: DELIVERY, amount: total, amount_idr: total, sort_order: 0 },
        });
    }
}

/** DPO-001 of HELICONIA: Botol and Tutup Botol manual, Label allocated to a WO with PRIORITY. SINAR links to Label at 90. */
async function seedScene(): Promise<Scene> {
    const heliconia = await fixture.createSupplier("heliconia");
    const sinar = await fixture.createSupplier("sinar");
    const botol = await fixture.createItem(`${PREFIX}botol`);
    const tutup = await fixture.createItem(`${PREFIX}tutup`);
    const label = await fixture.createItem(`${PREFIX}label`);
    await fixture.linkSupplier(botol.id, heliconia.id, 100);
    await fixture.linkSupplier(tutup.id, heliconia.id, 50);
    await fixture.linkSupplier(label.id, heliconia.id, 100);
    await fixture.linkSupplier(label.id, sinar.id, 90);
    const po = await makePo(heliconia.id, "dpo-001", { notes: NOTES_OF_ORIGIN });
    const lines = {
        botol: await addLine(po.id, botol, "Botol", 10_000, 100, true),
        tutup: await addLine(po.id, tutup, "Tutup Botol", 10_000, 50, true),
        label: await addLine(po.id, label, "Label", 10_000, 100, false),
    };
    const wo = await makeWorkOrder(label.id, CURRENT_MONTH, CURRENT_YEAR);
    const signOff = await makeSignOff(CURRENT_MONTH, CURRENT_YEAR);
    await allocate(lines.label.id, wo.id, 10_000, signOff.id, "PRIORITY");
    await settle(po.id, true);
    return { heliconia, sinar, botol, tutup, label, poId: po.id, slug: po.slug, lines, woId: wo.id, signOffId: signOff.id };
}

const moveBody = (supplierSlug: string, lineSlugs: string[], extra: Record<string, unknown> = {}) => ({
    expected_version: 1, supplier_slug: supplierSlug, line_slugs: lineSlugs, note: NOTE, idempotency_key: randomUUID() as string, ...extra,
});
const previewBody = (supplierSlug: string, lineSlugs: string[], extra: Record<string, unknown> = {}) => ({ expected_version: 1, supplier_slug: supplierSlug, line_slugs: lineSlugs, ...extra });
const run = (scene: Scene, body: ReturnType<typeof moveBody>, actor: RequestUser = SYSTEM_ACTOR) => changeSupplier(scene.slug, body as never, actor, ACTOR);
const existing = (slug: string, expectedVersion = 1) => ({ target: { kind: "EXISTING", slug, expected_version: expectedVersion } });

type Refusal = { statusCode: number; code: string; message: string; details: { blockers: Array<{ cause: string; item_slugs: string[]; details: Record<string, unknown> | null }> } };
const refusalOf = (promise: Promise<unknown>): Promise<Refusal | null> => promise.then(() => null, (caught: unknown) => caught as Refusal);

const woSums = async (woIds: number[]): Promise<Record<number, string>> => {
    const rows = await prisma.pOWorkOrderAllocation.groupBy({ by: ["work_order_id"], where: { work_order_id: { in: woIds } }, _sum: { allocated_qty: true, cancelled_qty: true } });
    return Object.fromEntries(rows.map((row) => [row.work_order_id, (row._sum.allocated_qty ?? 0).toString() + "/" + (row._sum.cancelled_qty ?? 0).toString()]));
};

const snapshotOfCounts = async (scene: Scene) => ({
    pos: await prisma.purchaseOrder.count({ where: { supplier: { code: { startsWith: `${PREFIX}S-` } } } }),
    lines: await prisma.purchaseOrderItem.count({ where: { po: { supplier: { code: { startsWith: `${PREFIX}S-` } } } } }),
    allocations: await prisma.pOWorkOrderAllocation.count({ where: { po_item: { po: { supplier: { code: { startsWith: `${PREFIX}S-` } } } } } }),
    changes: await prisma.purchaseOrderChange.count({ where: { po: { supplier: { code: { startsWith: `${PREFIX}S-` } } } } }),
    events: await prisma.recommendationUnitEvent.count({ where: { actor_email: ACTOR } }),
    keys: await prisma.purchaseOrderActionRequest.count({ where: { idempotency_scope: { startsWith: "po-supplier-change:scm-" } } }),
    originVersion: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId } })).version,
});

/** DPO-009 of SINAR (IDR, DRAFT): a Pita line, and optionally a Label line with a Recommendation allocation of another WO. */
async function seedTarget(
    scene: Scene,
    options: { labelWo?: { month: number; year: number; source?: "GENERAL" | "DISCONTINUE" } | "manual"; source?: "MANUAL" | "FORECAST_WORK_ORDER"; pitaRecommendation?: boolean } = {},
) {
    const pita = await fixture.createItem(`${PREFIX}pita`);
    await fixture.linkSupplier(pita.id, scene.sinar.id, 10);
    const po = await makePo(scene.sinar.id, "dpo-009", { source: options.source ?? "FORECAST_WORK_ORDER" });
    const pitaLine = await addLine(po.id, pita, "Pita", 100, 10, !options.pitaRecommendation);
    if (options.pitaRecommendation) {
        // A Recommendation allocation makes the draft non-MANUAL after the move.
        const wo = await makeWorkOrder(pita.id, CURRENT_MONTH, CURRENT_YEAR, 100);
        const signOff = await makeSignOff(CURRENT_MONTH, CURRENT_YEAR);
        await allocate(pitaLine.id, wo.id, 100, signOff.id, "NON_PRIORITY");
    }
    let labelLine: Line | null = null;
    let woId: number | null = null;
    if (options.labelWo === "manual") {
        labelLine = await addLine(po.id, scene.label, "Label", 500, 90, true);
    } else if (options.labelWo) {
        labelLine = await addLine(po.id, scene.label, "Label", 500, 90, false);
        const wo = await makeWorkOrder(scene.label.id, options.labelWo.month, options.labelWo.year, 500, options.labelWo.source);
        const signOff = await makeSignOff(options.labelWo.month, options.labelWo.year);
        await allocate(labelLine.id, wo.id, 500, signOff.id, "PRIORITY");
        woId = wo.id;
    }
    await settle(po.id);
    return { poId: po.id, slug: po.slug, pitaLine, labelLine, woId };
}

describe("AC4: a part of the lines goes to a new draft (BR2, BR3, BR12, BR16)", () => {
    test("DPO-001 keeps Botol and Tutup Botol; a new SINAR draft holds Label with its allocation, Priority, and the header of the origin", async () => {
        const scene = await seedScene();
        const sumsBefore = await woSums([scene.woId]);

        const result = await run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug]));

        expect(result.replayed).toBe(false);
        expect(result.origin).toMatchObject({ slug: scene.slug, version: 2, line_count: 2 });
        expect(result.target).toMatchObject({ version: 1, created: true });
        // The new draft keeps version 1 from its creation, and its history row says before 0, after 1.
        const createdDraft = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: result.target!.slug } });
        expect(createdDraft.version).toBe(1);
        const createdHistory = await prisma.purchaseOrderChange.findMany({ where: { po_id: createdDraft.id } });
        expect(createdHistory.map((row) => (row.after as { version?: number } | null)?.version)).toContain(1);
        const origin = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId }, include: { items: true, payment_terms: true } });
        expect(origin).toMatchObject({ supplier_id: scene.heliconia.id, version: 2, updated_by: ACTOR });
        expect(origin.items.map((line) => line.slug).sort()).toEqual([scene.lines.botol.slug, scene.lines.tutup.slug].sort());
        expect(origin.total_amount.toString()).toBe("1500000");
        expect(origin.payment_terms[0]!.amount.toString()).toBe("1500000");

        const target = await prisma.purchaseOrder.findUniqueOrThrow({
            where: { slug: result.target!.slug }, include: { items: { include: { allocations: true } }, charges: true, payment_terms: true },
        });
        expect(target).toMatchObject({
            supplier_id: scene.sinar.id, currency: "IDR", status: "DRAFT", po_number: null, version: 1, notes: NOTES_OF_ORIGIN, created_by: ACTOR, source: "FORECAST_WORK_ORDER",
        });
        expect(target.exchange_rate.toString()).toBe("1");
        expect(target.po_date.toISOString()).toBe(origin.po_date.toISOString());
        expect(target.expected_delivery_date?.toISOString()).toBe(DELIVERY.toISOString());
        expect(target.charges).toHaveLength(0);
        expect(target.items).toHaveLength(1);
        expect(target.items[0]).toMatchObject({ slug: scene.lines.label.slug, id: scene.lines.label.id });
        expect(target.items[0]!.unit_price.toString()).toBe("90");
        expect(target.items[0]!.line_total?.toString()).toBe("900000");
        expect(target.items[0]!.allocations).toHaveLength(1);
        expect(target.items[0]!.allocations[0]).toMatchObject({ work_order_id: scene.woId, recommendation_sign_off_id: scene.signOffId, work_order_priority: "PRIORITY" });
        expect(target.items[0]!.allocations[0]!.allocated_qty.toString()).toBe("10000");
        expect(target.total_amount.toString()).toBe("900000");
        expect(target.payment_terms).toHaveLength(1);
        expect(target.payment_terms[0]!.amount.toString()).toBe("900000");
        expect(await woSums([scene.woId])).toEqual(sumsBefore);

        const events = await prisma.recommendationUnitEvent.findMany({ where: { actor_email: ACTOR }, orderBy: { event_type: "asc" } });
        expect(events.map((event) => event.event_type).sort()).toEqual(["DRAFT_PO_CREATED", "DRAFT_PO_SUPPLIER_CHANGED"]);
        for (const event of events) expect(event).toMatchObject({ sign_off_id: scene.signOffId, po_slug: target.slug, supplier_name: `${PREFIX}S sinar`, work_order_id: null });
        expect(events.find((event) => event.event_type === "DRAFT_PO_CREATED")!.note).toBeNull();
        expect(events.find((event) => event.event_type === "DRAFT_PO_SUPPLIER_CHANGED")!.note).toStartWith("Dari ");
    });

    test("origin and target each get a SUPPLIER_CHANGED row with moved_to and moved_from", async () => {
        const scene = await seedScene();

        const result = await run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug]));

        const originRows = await prisma.purchaseOrderChange.findMany({ where: { po: { slug: scene.slug }, type: "SUPPLIER_CHANGED" } });
        const targetRows = await prisma.purchaseOrderChange.findMany({ where: { po: { slug: result.target!.slug }, type: "SUPPLIER_CHANGED" } });
        expect(originRows).toHaveLength(1);
        expect(targetRows).toHaveLength(1);
        expect(originRows[0]).toMatchObject({ reason: NOTE, created_by: ACTOR, po_item_id: null });
        expect(targetRows[0]).toMatchObject({ reason: NOTE, created_by: ACTOR, po_item_id: null });
        const originAfter = originRows[0]!.after as { moved_to?: string; moved_from?: string; moved_lines: Array<{ line_slug: string; item_name: string; ordered_qty: string }> };
        const targetAfter = targetRows[0]!.after as { moved_to?: string; moved_from?: string; moved_lines: Array<{ line_slug: string }> };
        expect(originAfter.moved_to).toBe(result.target!.slug);
        expect(originAfter.moved_from).toBeUndefined();
        expect(originAfter.moved_lines).toEqual([{ line_slug: scene.lines.label.slug, item_name: "Label", ordered_qty: "10000.00" }]);
        expect(targetAfter.moved_from).toBe(scene.slug);
        expect(targetAfter.moved_to).toBeUndefined();
        expect(targetAfter.moved_lines.map((line) => line.line_slug)).toEqual([scene.lines.label.slug]);
    });

    test("the preview offers NEW, shows both drafts and the moved line, and writes nothing", async () => {
        const scene = await seedScene();
        const before = await snapshotOfCounts(scene);

        const preview = await previewSupplierChange(scene.slug, previewBody(scene.sinar.slug, [scene.lines.label.slug]) as never, SYSTEM_ACTOR);

        expect(preview.blockers).toEqual([]);
        expect(preview.targets).toEqual([]);
        expect(preview.drafts).toEqual([
            expect.objectContaining({ slug: scene.slug, version: 1, total_before: 2_500_000, total_after: 1_500_000, category_before: "LOCAL", category_after: "LOCAL" }),
            expect.objectContaining({ slug: null, version: null, total_before: null, total_after: 900_000, category_before: null, category_after: "LOCAL", currency_after: "IDR" }),
        ]);
        expect(preview.lines).toEqual([{
            line_slug: scene.lines.label.slug, item_name: "Label", ordered_qty: 10_000, unit_price_before: 100, unit_price_after: 90, line_total_after: 900_000,
            work_order_ids: [scene.woId], priority: "PRIORITY",
        }]);
        expect(await snapshotOfCounts(scene)).toEqual(before);
    });

    test("a move of every line is a whole-draft change", async () => {
        const scene = await seedScene();
        await fixture.linkSupplier(scene.botol.id, scene.sinar.id, 80);
        await fixture.linkSupplier(scene.tutup.id, scene.sinar.id, 40);

        const result = await run(scene, moveBody(scene.sinar.slug, [scene.lines.botol.slug, scene.lines.tutup.slug, scene.lines.label.slug]));

        expect(result).toMatchObject({ origin: { slug: scene.slug, version: 2, line_count: 3 }, target: null });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId } })).supplier_id).toBe(scene.sinar.id);
        expect(await prisma.purchaseOrder.count({ where: { supplier: { code: { startsWith: `${PREFIX}S-` } } } })).toBe(1);
    });

    test("a supplier without a link to the moved line refuses and nothing changes", async () => {
        const scene = await seedScene();
        const before = await snapshotOfCounts(scene);

        const error = await refusalOf(run(scene, moveBody(scene.sinar.slug, [scene.lines.botol.slug])));

        expect(error).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED", message: "Supplier tidak mendukung RM: Botol" });
        expect(error!.details.blockers.map((row) => row.cause)).toEqual(["SUPPLIER_NOT_LINKED"]);
        expect(await snapshotOfCounts(scene)).toEqual(before);
    });
});

describe("AC5: a move to an existing draft of the new supplier (BR2, BR7)", () => {
    test("the preview offers DPO-009; the move adds Label to DPO-009 and creates no draft", async () => {
        const scene = await seedScene();
        const target = await seedTarget(scene);
        const sumsBefore = await woSums([scene.woId]);

        const preview = await previewSupplierChange(scene.slug, previewBody(scene.sinar.slug, [scene.lines.label.slug]) as never, SYSTEM_ACTOR);
        const result = await run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing(target.slug)));

        expect(preview.targets).toEqual([{ slug: target.slug, label: target.slug, version: 1, blocked_cause: null }]);
        expect(result).toMatchObject({ origin: { slug: scene.slug, version: 2, line_count: 2 }, target: { slug: target.slug, version: 2, created: false } });
        expect(await prisma.purchaseOrder.count({ where: { supplier: { code: { startsWith: `${PREFIX}S-` } } } })).toBe(2);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: target.poId }, include: { items: { include: { allocations: true } } } });
        expect(po.items.map((line) => line.slug).sort()).toEqual([scene.lines.label.slug, target.pitaLine.slug].sort());
        expect(po.total_amount.toString()).toBe("901000");
        expect(po.items.find((line) => line.slug === scene.lines.label.slug)!.allocations).toHaveLength(1);
        expect(await woSums([scene.woId])).toEqual(sumsBefore);
        // The target is not a new draft: only the supplier-changed event is written.
        expect((await prisma.recommendationUnitEvent.findMany({ where: { actor_email: ACTOR } })).map((event) => event.event_type)).toEqual(["DRAFT_PO_SUPPLIER_CHANGED"]);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: target.poId, type: "SUPPLIER_CHANGED" } })).toBe(1);
    });

    test("an unknown target answers 404 and a stale target version 409; nothing changes", async () => {
        const scene = await seedScene();
        const target = await seedTarget(scene);
        const before = await snapshotOfCounts(scene);

        await expect(run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing("no-such-draft")))).rejects.toMatchObject({ statusCode: 404 });
        const stale = await refusalOf(run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing(target.slug, 9))));

        expect(stale).toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        expect(await snapshotOfCounts(scene)).toEqual(before);
    });

    test("a target of another supplier or another currency refuses with its cause", async () => {
        const scene = await seedScene();
        const other = await fixture.createSupplier("other");
        const wrongSupplier = await makePo(other.id, "dpo-other");
        // A draft of SINAR in USD: the new supplier is IDR, so the currencies differ.
        const wrongCurrency = await makePo(scene.sinar.id, "dpo-usd", { currency: "USD", rate: 16_000 });
        const before = await snapshotOfCounts(scene);

        const supplierError = await refusalOf(run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing(wrongSupplier.slug))));
        const currencyError = await refusalOf(run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing(wrongCurrency.slug))));

        expect(supplierError!.details.blockers.map((row) => row.cause)).toEqual(["INCOMPATIBLE_SUPPLIER"]);
        expect(currencyError!.details.blockers.map((row) => row.cause)).toEqual(["CURRENCY_MISMATCH"]);
        expect(await snapshotOfCounts(scene)).toEqual(before);
    });

    test("a target with a PAID term refuses with PAID_TERM", async () => {
        const scene = await seedScene();
        const target = await seedTarget(scene);
        await prisma.purchaseOrderPaymentTerm.create({
            data: { slug: `${PREFIX}paid-${tagOf()}`.toLowerCase(), po_id: target.poId, percent_of_total: 100, due_date: DELIVERY, amount: 1000, amount_idr: 1000, status: "PAID", paid_at: new Date(), paid_by: ACTOR, paid_amount: 1000, paid_amount_idr: 1000, sort_order: 0 },
        });
        const before = await snapshotOfCounts(scene);

        const error = await refusalOf(run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing(target.slug))));

        expect(error).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED" });
        expect(error!.details.blockers.map((row) => row.cause)).toEqual(["PAID_TERM"]);
        expect(await snapshotOfCounts(scene)).toEqual(before);
    });
});

describe("LQ1: the supplier change rows of a line move list the moved lines (BR21, AC31)", () => {
    test("a new USD draft: the target row has the moved line with the origin price and currency; the origin row keeps it with price after null", async () => {
        const scene = await seedScene();
        const surya = await fixture.createSupplier("surya-lq1", "USD");
        await fixture.linkSupplier(scene.label.id, surya.id, 0.4, "USD");
        const snapshot = await prisma.exchangeRateHistory.create({ data: { usd_sell: 16_250, cny_sell: 2200, eur_sell: 17_500, jpy_sell: 110, fetched_at: new Date(Date.now() + 86_400_000) } });
        createdSnapshotIds.push(snapshot.id);

        const result = await run(scene, moveBody(surya.slug, [scene.lines.label.slug]));

        const target = (await detail(result.target!.slug, SYSTEM_ACTOR)).supplier_changes ?? [];
        const origin = (await detail(scene.slug, SYSTEM_ACTOR)).supplier_changes ?? [];
        expect(target).toHaveLength(1);
        expect(target[0]).toMatchObject({
            moved_from: scene.slug, currency_before: "IDR", currency_after: "USD",
            lines: [{ line_slug: scene.lines.label.slug, item_name: "Label", unit_price_before: 100, unit_price_after: 0.4 }],
        });
        expect(origin).toHaveLength(1);
        expect(origin[0]).toMatchObject({
            moved_to: result.target!.slug, currency_before: "IDR", currency_after: "IDR",
            lines: [{ line_slug: scene.lines.label.slug, item_name: "Label", unit_price_before: 100, unit_price_after: null }],
        });
    });

    test("an existing target with an older supplier change: the moved line is listed and the older row keeps its own currency", async () => {
        const scene = await seedScene();
        const target = await seedTarget(scene);
        await prisma.purchaseOrderChange.create({ data: {
            po_id: target.poId, type: "SUPPLIER_CHANGED", reason: "Lama", created_by: ACTOR, created_at: new Date(Date.now() - 3_600_000),
            before: { version: 1, header: { supplier: { id: 1, slug: "x", name: "X", category: "LOCAL" } } },
            after: { version: 1, header: { supplier: { id: 2, slug: "y", name: "Y", category: "LOCAL" } } },
        } });

        await run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing(target.slug)));

        const changes = (await detail(target.slug, SYSTEM_ACTOR)).supplier_changes ?? [];
        expect(changes.map((change) => change.note)).toEqual(["Lama", NOTE]);
        expect(changes[1]).toMatchObject({
            moved_from: scene.slug, currency_before: "IDR", currency_after: "IDR",
            lines: [{ line_slug: scene.lines.label.slug, item_name: "Label", unit_price_before: 100, unit_price_after: 90 }],
        });
        expect(changes[0]).toMatchObject({ currency_before: "IDR", currency_after: "IDR" });
    });
});

describe("AC38, BR22: the same item and unit from another WO", () => {
    test("another month: the preview marks DPO-009 with SAME_ITEM_OTHER_MONTH_WO and the write answers 422", async () => {
        const scene = await seedScene();
        const target = await seedTarget(scene, { labelWo: { month: 12, year: YEAR } });
        const before = await snapshotOfCounts(scene);

        const preview = await previewSupplierChange(scene.slug, previewBody(scene.sinar.slug, [scene.lines.label.slug]) as never, SYSTEM_ACTOR);
        const chosen = await previewSupplierChange(scene.slug, previewBody(scene.sinar.slug, [scene.lines.label.slug], existing(target.slug)) as never, SYSTEM_ACTOR);
        const error = await refusalOf(run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing(target.slug))));

        expect(preview.targets).toEqual([{ slug: target.slug, label: target.slug, version: 1, blocked_cause: "SAME_ITEM_OTHER_MONTH_WO" }]);
        expect(preview.blockers).toEqual([]);
        expect(chosen.blockers.map((row) => row.cause)).toEqual(["SAME_ITEM_OTHER_MONTH_WO"]);
        expect(error).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED" });
        expect(error!.details.blockers.map((row) => row.cause)).toEqual(["SAME_ITEM_OTHER_MONTH_WO"]);
        expect(error!.details.blockers[0]!.details).toMatchObject({ item_name: "Label", months: [currentPeriodMonth(), `${YEAR}-12`] });
        expect(await snapshotOfCounts(scene)).toEqual(before);
    });

    test("the same month: the cause is SAME_ITEM_OTHER_WO", async () => {
        const scene = await seedScene();
        const target = await seedTarget(scene, { labelWo: { month: CURRENT_MONTH, year: CURRENT_YEAR, source: "DISCONTINUE" } });

        const preview = await previewSupplierChange(scene.slug, previewBody(scene.sinar.slug, [scene.lines.label.slug]) as never, SYSTEM_ACTOR);
        const error = await refusalOf(run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing(target.slug))));

        expect(preview.targets[0]).toMatchObject({ slug: target.slug, blocked_cause: "SAME_ITEM_OTHER_WO" });
        expect(error!.details.blockers.map((row) => row.cause)).toEqual(["SAME_ITEM_OTHER_WO"]);
    });

    test("BR24: a manual Label joins the manual Label of the target; the quantities add and the target keeps its slug and price", async () => {
        const scene = await seedScene();
        // The moved line is manual: take its allocation away first.
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item_id: scene.lines.label.id } });
        await prisma.purchaseOrderItem.update({ where: { id: scene.lines.label.id }, data: { manual_qty: 10_000, manual_reason: "Stok" } });
        const target = await seedTarget(scene, { labelWo: "manual" });

        const result = await run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing(target.slug)));

        expect(result.origin.line_count).toBe(2);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: target.poId }, include: { items: true } });
        expect(po.items.map((line) => line.slug).sort()).toEqual([target.labelLine!.slug, target.pitaLine.slug].sort());
        const joined = po.items.find((line) => line.slug === target.labelLine!.slug)!;
        expect(joined.ordered_qty.toString()).toBe("10500");
        expect(joined.manual_qty.toString()).toBe("10500");
        expect(joined.unit_price.toString()).toBe("90");
        expect(await prisma.purchaseOrderItem.count({ where: { slug: scene.lines.label.slug } })).toBe(0);
    });
});

describe("AB8, BR19: Recommendation and legacy allocations, one active PO per month", () => {
    test("AB8: a legacy WO line moved into a draft with a Recommendation allocation answers 409 RECOMMENDATION_ALLOCATION_LOCKED", async () => {
        const scene = await seedScene();
        const legacyWo = await fixture.createWorkOrder(scene.botol.id, 10, YEAR, 10_000);
        await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: legacyWo.id, po_item_id: scene.lines.botol.id, allocated_qty: 10_000, created_by: ACTOR } });
        await prisma.purchaseOrderItem.update({ where: { id: scene.lines.botol.id }, data: { manual_qty: 0, manual_reason: null } });
        await fixture.linkSupplier(scene.botol.id, scene.sinar.id, 80);
        const target = await seedTarget(scene, { labelWo: { month: 12, year: YEAR } });
        const before = await snapshotOfCounts(scene);
        const sumsBefore = await woSums([legacyWo.id]);

        await expect(run(scene, moveBody(scene.sinar.slug, [scene.lines.botol.slug], existing(target.slug)))).rejects.toMatchObject({
            statusCode: 409, code: "RECOMMENDATION_ALLOCATION_LOCKED",
        });

        expect(await snapshotOfCounts(scene)).toEqual(before);
        expect(await woSums([legacyWo.id])).toEqual(sumsBefore);
    });

    test("S4-1 BR11: a manual line moved into a non-MANUAL target refuses with ONE_ACTIVE_PO_PER_MONTH", async () => {
        const scene = await seedScene();
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item_id: scene.lines.label.id } });
        await prisma.purchaseOrderItem.update({ where: { id: scene.lines.label.id }, data: { manual_qty: 10_000, manual_reason: "Stok" } });
        const target = await seedTarget(scene, { pitaRecommendation: true });
        // Another active PO of this month already holds Label without a Recommendation allocation.
        const zeta = await fixture.createSupplier("zeta");
        const other = await makePo(zeta.id, "dpo-x");
        await addLine(other.id, scene.label, "Label", 100, 95, true);
        const before = await snapshotOfCounts(scene);

        const error = await refusalOf(run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing(target.slug))));

        expect(error).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED" });
        expect(error!.details.blockers.map((row) => row.cause)).toEqual(["ONE_ACTIVE_PO_PER_MONTH"]);
        expect(await snapshotOfCounts(scene)).toEqual(before);
    });

    test("BR19, ARC contract: the ONE_ACTIVE_PO_PER_MONTH row is one row with details equal to { message: <the S4-1 text> }", async () => {
        const scene = await seedScene();
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item_id: scene.lines.label.id } });
        await prisma.purchaseOrderItem.update({ where: { id: scene.lines.label.id }, data: { manual_qty: 10_000, manual_reason: "Stok" } });
        const target = await seedTarget(scene, { pitaRecommendation: true });
        const zeta = await fixture.createSupplier("zeta");
        const other = await makePo(zeta.id, "dpo-x");
        await addLine(other.id, scene.label, "Label", 100, 95, true);
        const before = await snapshotOfCounts(scene);

        const error = await refusalOf(run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing(target.slug))));

        expect(error).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED" });
        const rows = error!.details.blockers.filter((row) => row.cause === "ONE_ACTIVE_PO_PER_MONTH");
        expect(rows).toHaveLength(1);
        expect(error!.details.blockers).toHaveLength(1);
        expect(rows[0]!.details).toEqual({ message: error!.message });
        expect(error!.message).toContain("Label");
        expect(await snapshotOfCounts(scene)).toEqual(before);
    });

    test("a manual target (source MANUAL) skips the one-active-PO rule", async () => {
        const scene = await seedScene();
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item_id: scene.lines.label.id } });
        await prisma.purchaseOrderItem.update({ where: { id: scene.lines.label.id }, data: { manual_qty: 10_000, manual_reason: "Stok" } });
        const target = await seedTarget(scene, { source: "MANUAL" });
        const zeta = await fixture.createSupplier("zeta");
        const other = await makePo(zeta.id, "dpo-x");
        await addLine(other.id, scene.label, "Label", 100, 95, true);

        const result = await run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing(target.slug)));

        expect(result.target).toMatchObject({ slug: target.slug, created: false });
    });
});

describe("T22 gaps: the master rate of a non-IDR supplier and the LEGACY_LINE cause", () => {
    test("a change to a USD supplier takes the latest master rate and the draft becomes USD", async () => {
        const scene = await seedScene();
        const surya = await fixture.createSupplier("surya", "USD");
        await fixture.linkSupplier(scene.botol.id, surya.id, 0.5, "USD");
        await fixture.linkSupplier(scene.tutup.id, surya.id, 0.25, "USD");
        await fixture.linkSupplier(scene.label.id, surya.id, 0.4, "USD");
        // A future fetched_at keeps this row the latest, whatever the test database holds.
        const snapshot = await prisma.exchangeRateHistory.create({ data: { usd_sell: 16_250, cny_sell: 2200, eur_sell: 17_500, jpy_sell: 110, fetched_at: new Date(Date.now() + 86_400_000) } });
        createdSnapshotIds.push(snapshot.id);

        const result = await run(scene, moveBody(surya.slug, [scene.lines.botol.slug, scene.lines.tutup.slug, scene.lines.label.slug]));

        expect(result.origin.version).toBe(2);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId } });
        expect(po.currency).toBe("USD");
        expect(po.exchange_rate.toString()).toBe("16250");
        expect(po.exchange_rate_date?.toISOString().slice(0, 10)).toBe(snapshot.fetched_at.toISOString().slice(0, 10));
        expect(po.total_amount.toString()).toBe("11500");
        expect(po.total_amount_idr.toString()).toBe("186875000");
    });

    test("a change to a JPY supplier without a master rate refuses with 422 and nothing changes", async () => {
        const scene = await seedScene();
        const kobe = await fixture.createSupplier("kobe", "JPY");
        await fixture.linkSupplier(scene.botol.id, kobe.id, 30, "JPY");
        await fixture.linkSupplier(scene.tutup.id, kobe.id, 20, "JPY");
        await fixture.linkSupplier(scene.label.id, kobe.id, 10, "JPY");
        const before = await snapshotOfCounts(scene);
        const saved = await prisma.exchangeRateHistory.findMany({ where: { jpy_sell: { not: null } }, select: { id: true, jpy_sell: true } });
        await prisma.exchangeRateHistory.updateMany({ where: { id: { in: saved.map((row) => row.id) } }, data: { jpy_sell: null } });
        try {
            await expect(run(scene, moveBody(kobe.slug, [scene.lines.botol.slug, scene.lines.tutup.slug, scene.lines.label.slug]))).rejects.toMatchObject({ statusCode: 422 });
        } finally {
            for (const row of saved) await prisma.exchangeRateHistory.update({ where: { id: row.id }, data: { jpy_sell: row.jpy_sell } });
        }
        expect(await snapshotOfCounts(scene)).toEqual(before);
    });

    test("LEGACY_LINE: a draft with an old line without item_id refuses the change with 422 and the preview lists the cause", async () => {
        const scene = await seedScene();
        // OLD-ROW: an old line (`rm_id`, no `item_id`) keeps a draft out of every PU2 action (BR7, LEGACY_LINE).
        const rm = await createLegacyRm("scm-line");
        await prisma.purchaseOrderItem.create({
            data: {
                slug: `${PREFIX}line-legacy-${tagOf()}`.toLowerCase(), po_id: scene.poId, rm_id: rm.id, rm_code_snapshot: "LEG", rm_name_snapshot: "Legacy RM", rm_uom_snapshot: "KG",
                ordered_qty: 1, cancelled_qty: 0, manual_qty: 1, manual_reason: "Stok", unit_price: 10, unit_price_idr: 10, line_total: 10, line_total_idr: 10,
            },
        });
        await fixture.linkSupplier(scene.botol.id, scene.sinar.id, 80);
        await fixture.linkSupplier(scene.tutup.id, scene.sinar.id, 40);
        const lineSlugs = (await prisma.purchaseOrderItem.findMany({ where: { po_id: scene.poId }, select: { slug: true } })).map((line) => line.slug);
        const before = await snapshotOfCounts(scene);

        const preview = await previewSupplierChange(scene.slug, previewBody(scene.sinar.slug, lineSlugs) as never, SYSTEM_ACTOR);
        const error = await refusalOf(run(scene, moveBody(scene.sinar.slug, lineSlugs)));

        expect(preview.blockers.map((row) => row.cause)).toEqual(["LEGACY_LINE"]);
        expect(error).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED" });
        expect(error!.details.blockers.map((row) => row.cause)).toEqual(["LEGACY_LINE"]);
        expect(await snapshotOfCounts(scene)).toEqual(before);
    });
});

describe("T23 follow-up: BR19 PO date rule on every result draft", () => {
    test("po-date-lock AC10, BR4: a new draft whose WO month differs from the PO date is accepted", async () => {
        const scene = await seedScene();
        const previous = shiftMonth(CURRENT_YEAR, CURRENT_MONTH, -1);
        await prisma.purchaseOrder.update({ where: { id: scene.poId }, data: { po_date: monthStart(previous.year, previous.month) } });

        const error = await refusalOf(run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug])));

        expect(error).toBeNull();
        expect(await prisma.purchaseOrder.count({ where: { supplier: { code: { startsWith: `${PREFIX}S-` } } } })).toBe(2);
    });

    test("po-date-lock AC10, BR4: a whole-draft supplier change with a WO month mismatch is accepted", async () => {
        const scene = await seedScene();
        await fixture.linkSupplier(scene.botol.id, scene.sinar.id, 80);
        await fixture.linkSupplier(scene.tutup.id, scene.sinar.id, 40);
        const poDate = new Date("2027-01-05T00:00:00.000Z");
        await prisma.rMWorkOrder.update({ where: { id: scene.woId }, data: { month: 12, year: 2026 } });
        await prisma.purchaseOrder.update({ where: { id: scene.poId }, data: { po_date: poDate } });

        const result = await run(scene, { ...moveBody(scene.sinar.slug, []), line_slugs: null as never });

        expect(result).toMatchObject({ origin: { slug: scene.slug, line_count: 3 }, target: null });
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId } });
        expect(po.supplier_id).toBe(scene.sinar.id);
        expect(po.po_date).toEqual(poDate);
    });

    test("po-date-lock AC10, BR4: an existing target that receives a WO line outside its PO date month is accepted", async () => {
        const scene = await seedScene();
        const target = await seedTarget(scene);
        const previous = shiftMonth(CURRENT_YEAR, CURRENT_MONTH, -1);
        await prisma.purchaseOrder.update({ where: { id: target.poId }, data: { po_date: monthStart(previous.year, previous.month) } });

        const error = await refusalOf(run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing(target.slug))));

        expect(error).toBeNull();
    });

    test("po-date-lock BR4, BR7: a legacy draft dated in a later month can still move its WO line", async () => {
        const scene = await seedScene();
        const next = shiftMonth(CURRENT_YEAR, CURRENT_MONTH, 1);
        await prisma.rMWorkOrder.update({ where: { id: scene.woId }, data: { month: next.month, year: next.year } });
        await prisma.purchaseOrder.update({ where: { id: scene.poId }, data: { po_date: monthStart(next.year, next.month) } });

        const error = await refusalOf(run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug])));

        expect(error).toBeNull();
        expect(await prisma.purchaseOrder.count({ where: { supplier: { code: { startsWith: `${PREFIX}S-` } } } })).toBe(2);
    });
});

describe("T23 follow-up: RESULT_OVER_LIMIT (BR7)", () => {
    test("a target with 100 lines refuses a move that adds a 101st line, in the preview and in the write", async () => {
        const scene = await seedScene();
        const target = await makePo(scene.sinar.id, "dpo-full", { source: "MANUAL" });
        const items: PoItemRef[] = [];
        for (let start = 0; start < 100; start += 20) {
            items.push(...await Promise.all(Array.from({ length: 20 }, (_, index) => fixture.createItem(`${PREFIX}fill${start + index}`))));
        }
        const unitNames = new Map((await prisma.unit.findMany({ where: { id: { in: [...new Set(items.map((item) => item.unitId))] } } })).map((unit) => [unit.id, unit.name] as const));
        await prisma.purchaseOrderItem.createMany({
            data: items.map((item, index) => ({
                slug: `${PREFIX}fill-${index}-${tagOf()}`.toLowerCase(), po_id: target.id, item_id: item.id, item_type: "RM" as const, unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: item.sku, rm_name_snapshot: `Fill ${index}`, rm_uom_snapshot: unitNames.get(item.unitId) ?? "KG", ordered_qty: 1, cancelled_qty: 0, manual_qty: 1,
                manual_reason: "Stok", unit_price: 1, unit_price_idr: 1, line_total: 1, line_total_idr: 1,
            })),
        });
        const before = await snapshotOfCounts(scene);

        const preview = await previewSupplierChange(scene.slug, previewBody(scene.sinar.slug, [scene.lines.label.slug], existing(target.slug)) as never, SYSTEM_ACTOR);
        const error = await refusalOf(run(scene, moveBody(scene.sinar.slug, [scene.lines.label.slug], existing(target.slug))));

        expect(preview.blockers.map((row) => row.cause)).toContain("RESULT_OVER_LIMIT");
        expect(error).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED" });
        const over = error!.details.blockers.find((row) => row.cause === "RESULT_OVER_LIMIT");
        expect(over?.details).toMatchObject({ draft_slug: target.slug, count: 101 });
        expect(await snapshotOfCounts(scene)).toEqual(before);
    }, 60_000);
});

describe("T23 follow-up: the joined and the moved lines in one batch (no N+1)", () => {
    test("a move of two lines: the twin of Botol joins in the target and Tutup Botol moves; allocations and totals stay right", async () => {
        const scene = await seedScene();
        await fixture.linkSupplier(scene.botol.id, scene.sinar.id, 80);
        await fixture.linkSupplier(scene.tutup.id, scene.sinar.id, 40);
        const target = await makePo(scene.sinar.id, "dpo-009", { source: "MANUAL" });
        const twin = await addLine(target.id, scene.botol, "Botol", 500, 80, true);
        await settle(target.id);

        const result = await run(scene, moveBody(scene.sinar.slug, [scene.lines.botol.slug, scene.lines.tutup.slug], existing(target.slug)));

        expect(result).toMatchObject({ origin: { slug: scene.slug, line_count: 1 }, target: { slug: target.slug, created: false } });
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: target.id }, include: { items: true } });
        expect(po.items.map((line) => line.slug).sort()).toEqual([twin.slug, scene.lines.tutup.slug].sort());
        const joined = po.items.find((line) => line.slug === twin.slug)!;
        expect(joined.ordered_qty.toString()).toBe("10500");
        expect(joined.unit_price.toString()).toBe("80");
        const moved = po.items.find((line) => line.slug === scene.lines.tutup.slug)!;
        expect(moved.id).toBe(scene.lines.tutup.id);
        expect(moved.unit_price.toString()).toBe("40");
        expect(po.total_amount.toString()).toBe((10_500 * 80 + 10_000 * 40).toString());
        expect(await prisma.purchaseOrderItem.count({ where: { id: scene.lines.botol.id } })).toBe(0);
        expect(await prisma.purchaseOrderItem.count({ where: { po_id: scene.poId } })).toBe(1);
    });
});
