import { afterAll, afterEach, beforeAll, describe, expect, setSystemTime, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { splitDraft, previewSplit } from "../../../../modules/application/purchase/po/split/split.service.js";
import { loadHistoryPage } from "../../../../modules/application/forecast/recommendation/recommendation.history.shared.js";
import { loadUnitPurchaseTotals } from "../../../../modules/application/forecast/recommendation/recommendation.purchase-totals.shared.js";
import type { RequestUser } from "../../../../types/index.js";
import { poItemFixture } from "../po-item.fixture.js";

// T32 (be-split, README BR10–BR19; AC16, AC17, AC19, AC20, AC21, AC23, AC24, AC25, AC29, AB1): the split service of a draft PO.
// The service tests run on the real test database. The race tests (AC27) are in split.races.test.ts.

const PREFIX = "SPL-";
const ACTOR = "split-service@test.local";
const SIGNER = "split-service-signer@test.local";
const ACTOR_USER: RequestUser = { id: "spl-svc", role: "staff", perms: [], email: ACTOR, is_system: true };
const fixture = poItemFixture(PREFIX);
// The Work Orders and sign-offs of this file sit in 2074, far from the periods of the other files.
const YEAR = 2074;

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_scope: `po-split:${ACTOR_USER.id}` } });
    await prisma.recommendationUnitEvent.deleteMany({ where: { sign_off: { signer_email: SIGNER } } });
    await fixture.cleanup();
    await prisma.recommendationSignOff.deleteMany({ where: { signer_email: SIGNER } });
    await prisma.purchaseChargeCategory.deleteMany({ where: { slug: `${PREFIX}category`.toLowerCase() } });
    await prisma.rMWorkOrder.deleteMany({ where: { created_by: ACTOR } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX}S-` } } });
}
beforeAll(cleanup);
afterEach(cleanup);
afterAll(cleanup);

let signOffMonth = 0;
/** An APPROVER sign-off row (ended, so the unit keys of other rows stay free). Each call uses its own month. */
async function createSignOff(): Promise<{ id: string; month: number }> {
    signOffMonth = (signOffMonth % 12) + 1;
    const row = await prisma.recommendationSignOff.create({
        data: {
            scope: "RM_GROUP", planning_group: "FFO", month: signOffMonth, year: YEAR, fingerprint: "f".repeat(64), signer_account_id: "spl-signer",
            signer_email: SIGNER, signer_name: "SPL signer", role: "APPROVER", ended_at: new Date(), ended_by: SIGNER, end_reason: "REVOKED",
        },
    });
    return { id: row.id, month: signOffMonth };
}

let woMonth = 0;
/** A WO in the next free month of 2074, or in the given period (the PO date rule needs a period that is not after the current month for a manual draft). */
async function createWorkOrder(itemId: string, quantity: number, period?: { month: number; year: number }): Promise<{ id: number; month: number }> {
    if (!period) woMonth = (woMonth % 12) + 1;
    const month = period?.month ?? woMonth;
    const wo = await prisma.rMWorkOrder.create({
        data: { item_id: itemId, item_type: "RM", month, year: period?.year ?? YEAR, quantity, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    });
    return { id: wo.id, month };
}
const monthStart = (month: number): Date => new Date(Date.UTC(YEAR, month - 1, 1));

type AllocationSeed = { woId: number; qty: number; signOffId?: string; priority?: "PRIORITY" | "NON_PRIORITY" };
type LineSeed = {
    itemId: string; unitId: number; ordered: number; manual?: number; reason?: string | null; price?: number;
    manualPriority?: "PRIORITY" | "NON_PRIORITY" | null; ratio?: [number, number]; allocations?: AllocationSeed[]; itemType?: "FG" | "RM";
};
type Ids = { poId: string; slug: string; lines: Array<{ id: string; slug: string; allocationIds: string[] }> };
type DraftExtra = { poDate?: Date; source?: "MANUAL" | "FORECAST_WORK_ORDER" | "MIXED"; terms?: Array<[number, string]>; notes?: string | null; version?: number };

async function seedDraft(supplierId: number, lines: LineSeed[], extra: DraftExtra = {}): Promise<Ids> {
    const tag = crypto.randomUUID().slice(0, 8);
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplierId, source: extra.source ?? "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1,
            version: extra.version ?? 1, po_date: extra.poDate ?? new Date(), notes: extra.notes ?? null,
            total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
        },
    });
    const made: Ids["lines"] = [];
    for (const [index, line] of lines.entries()) {
        const item = await prisma.item.findUniqueOrThrow({ where: { id: line.itemId }, select: { sku: true, name: true } });
        const row = await prisma.purchaseOrderItem.create({
            data: {
                slug: `${PREFIX}line-${tag}-${index}`.toLowerCase(), po_id: po.id, item_id: line.itemId, item_type: line.itemType ?? "RM", unit_id: line.unitId,
                item_unit_ratio_n: line.ratio?.[0] ?? 1, item_unit_ratio_d: line.ratio?.[1] ?? 1, rm_code_snapshot: item.sku, rm_name_snapshot: item.name, rm_uom_snapshot: "KG",
                ordered_qty: line.ordered, manual_qty: line.manual ?? 0, manual_reason: line.reason ?? null, manual_priority: line.manualPriority ?? null,
                unit_price: line.price ?? 1000,
            },
        });
        const allocationIds: string[] = [];
        for (const allocation of line.allocations ?? []) {
            const created = await prisma.pOWorkOrderAllocation.create({
                data: {
                    work_order_id: allocation.woId, po_item_id: row.id, allocated_qty: allocation.qty, created_by: ACTOR,
                    ...(allocation.signOffId ? { recommendation_sign_off_id: allocation.signOffId, work_order_priority: allocation.priority ?? "NON_PRIORITY" } : {}),
                },
            });
            allocationIds.push(created.id);
        }
        made.push({ id: row.id, slug: row.slug, allocationIds });
    }
    for (const [index, [percent, due]] of (extra.terms ?? []).entries()) {
        await prisma.purchaseOrderPaymentTerm.create({
            data: { slug: `${PREFIX}term-${tag}-${index}`.toLowerCase(), po_id: po.id, percent_of_total: percent, due_date: new Date(due), amount: 0, amount_idr: 0, sort_order: index },
        });
    }
    return { poId: po.id, slug: po.slug, lines: made };
}

async function setup(itemCount = 1) {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplier = await fixture.createSupplier(tag);
    const items = [];
    for (let index = 0; index < itemCount; index += 1) items.push(await fixture.createItem(`${PREFIX}${tag}-${index}`));
    return { tag, supplier, items };
}

type SplitBody = Parameters<typeof splitDraft>[1];
const bodyOf = (override: Partial<SplitBody> & Pick<SplitBody, "kind">): SplitBody => ({ expected_version: 1, reason: null, idempotency_key: crypto.randomUUID(), ...override });
const lineQty = (line_slug: string, quantity: number) => ({ line_slug, quantity });
const itemOf = (draft: Ids, index: number) => draft.lines[index]!.slug;

async function snapshotOf(poId: string) {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, include: { items: { include: { allocations: true }, orderBy: { slug: "asc" } } } });
    return {
        version: po.version,
        lines: po.items.map((line) => ({ slug: line.slug, ordered: line.ordered_qty.toString(), manual: line.manual_qty.toString(), allocated: line.allocations.map((a) => a.allocated_qty.toString()) })),
    };
}
/** The refusal of a split that puts one item into two result drafts that are not MANUAL (BR19). */
const dividedText = (names: string): string =>
    `${names} tidak bisa dibagi ke beberapa draft: satu item hanya boleh ada di satu PO aktif per bulan. Pindahkan seluruh jumlahnya ke satu draft.`;
const purchaseOrderCount = (supplierId: number) => prisma.purchaseOrder.count({ where: { supplier_id: supplierId } });
/** The item name and the unit name that a blocker row of an item cause carries. */
const itemFacts = async (itemId: string): Promise<{ name: string; unit: string }> => {
    const row = await prisma.item.findUniqueOrThrow({ where: { id: itemId }, select: { name: true, unit: { select: { name: true } } } });
    return { name: row.name, unit: row.unit.name };
};

describe("a split by lines and quantity (BR10, BR11; AC16)", () => {
    test("AC16: each RM splits 6,000 stays and 4,000 moves; the new draft copies the origin header; each RM still totals 10,000", async () => {
        const { supplier, items } = await setup(3);
        const origin = await seedDraft(supplier.id, items.map((item) => ({ itemId: item.id, unitId: item.unitId, ordered: 10_000 })), {
            notes: "Catatan asal", terms: [[50, "2027-01-10"], [50, "2027-02-10"]],
        });

        const result = await splitDraft(origin.slug, bodyOf({
            kind: "LINES",
            keep: origin.lines.map((line) => lineQty(line.slug, 6_000)),
            parts: [{ lines: origin.lines.map((line) => lineQty(line.slug, 4_000)) }],
        }), ACTOR_USER, ACTOR);

        expect(result.replayed).toBe(false);
        expect(result.origin).toMatchObject({ slug: origin.slug, version: 2, line_count: 3 });
        expect(result.created).toHaveLength(1);
        expect(result.created[0]).toMatchObject({ version: 1, line_count: 3 });
        const originRow = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: origin.poId }, include: { items: true, payment_terms: { orderBy: { sort_order: "asc" } } } });
        const created = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: result.created[0]!.slug }, include: { items: true, payment_terms: { orderBy: { sort_order: "asc" } } } });
        expect(originRow.items.map((line) => line.ordered_qty.toString())).toEqual(["6000", "6000", "6000"]);
        expect(created.items.map((line) => line.ordered_qty.toString())).toEqual(["4000", "4000", "4000"]);
        // A new draft keeps version 1 from its creation; the origin bumps once.
        expect([originRow.version, created.version]).toEqual([2, 1]);
        const totals = new Map<string, Prisma.Decimal>();
        for (const line of [...originRow.items, ...created.items]) totals.set(line.item_id!, (totals.get(line.item_id!) ?? new Prisma.Decimal(0)).plus(line.ordered_qty));
        expect([...totals.values()].map((total) => total.toString())).toEqual(["10000", "10000", "10000"]);
        // The header copy (BR10): supplier, currency, rate, PO date, notes, and the terms with their percents and due dates.
        expect(created).toMatchObject({ supplier_id: originRow.supplier_id, currency: "IDR", status: "DRAFT", notes: "Catatan asal", created_by: ACTOR });
        expect(created.exchange_rate.toString()).toBe(originRow.exchange_rate.toString());
        expect(created.po_date.toISOString()).toBe(originRow.po_date.toISOString());
        expect(created.payment_terms.map((term) => [term.percent_of_total.toString(), term.due_date.toISOString().slice(0, 10)])).toEqual([["50", "2027-01-10"], ["50", "2027-02-10"]]);
        // The totals follow the lines: 3 × 6,000 × 1,000 and 3 × 4,000 × 1,000; the terms follow the new payable.
        expect(originRow.total_amount.toString()).toBe("18000000");
        expect(created.total_amount.toString()).toBe("12000000");
        expect(created.payment_terms.map((term) => term.amount.toString())).toEqual(["6000000", "6000000"]);
    });

    test("po-date-lock AC10, AC14, BR4, BR8: a split of a December-WO draft on 2027-01-08 succeeds and copies the origin PO date", async () => {
        setSystemTime(new Date("2027-01-08T03:00:00.000Z"));
        try {
            const { supplier, items } = await setup();
            const wo = await createWorkOrder(items[0]!.id, 10_000, { month: 12, year: 2026 });
            const origin = await seedDraft(supplier.id, [
                { itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 10_000, allocations: [{ woId: wo.id, qty: 10_000 }] },
            ], { poDate: new Date("2027-01-05T00:00:00.000Z"), source: "FORECAST_WORK_ORDER" });

            const result = await splitDraft(origin.slug, bodyOf({
                kind: "LINES", keep: [lineQty(itemOf(origin, 0), 0)], parts: [{ lines: [lineQty(itemOf(origin, 0), 10_000)] }],
            }), ACTOR_USER, ACTOR);

            const created = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: result.created[0]!.slug } });
            expect(created.po_date.toISOString().slice(0, 10)).toBe("2027-01-05");
            expect(created.created_at.toISOString().slice(0, 10)).toBe("2027-01-08");
        } finally {
            setSystemTime();
        }
    });

    test("a part can leave the origin with no line when every part takes its rest: the origin stays a draft", async () => {
        const { supplier, items } = await setup();
        const origin = await seedDraft(supplier.id, [{ itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 10_000 }]);

        const result = await splitDraft(origin.slug, bodyOf({
            kind: "LINES",
            keep: [lineQty(itemOf(origin, 0), 0)],
            parts: [{ lines: [lineQty(itemOf(origin, 0), 6_000)] }, { lines: [lineQty(itemOf(origin, 0), 4_000)] }],
        }), ACTOR_USER, ACTOR);

        expect(result.origin.line_count).toBe(0);
        expect(result.created).toHaveLength(2);
        const first = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: result.created[0]!.slug }, include: { items: true } });
        const second = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: result.created[1]!.slug }, include: { items: true } });
        // The whole line moves to the first part and keeps its slug (flow.md → Split).
        expect(first.items.map((line) => [line.slug, line.ordered_qty.toString()])).toEqual([[itemOf(origin, 0), "6000"]]);
        expect(second.items.map((line) => line.ordered_qty.toString())).toEqual(["4000"]);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: origin.poId } })).status).toBe("DRAFT");
    });
});

describe("the quantity rules (BR11, BR12; AC17, AC20, AB1)", () => {
    test("AC17: parts 6,000 and 3,000 of 10,000 answer 422 UNALLOCATED_QUANTITY with sisa 1.000 and write nothing", async () => {
        const { supplier, items } = await setup();
        const origin = await seedDraft(supplier.id, [{ itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 10_000 }]);
        const before = await snapshotOf(origin.poId);

        const refused = splitDraft(origin.slug, bodyOf({
            kind: "LINES", keep: [lineQty(itemOf(origin, 0), 6_000)], parts: [{ lines: [lineQty(itemOf(origin, 0), 3_000)] }],
        }), ACTOR_USER, ACTOR);

        // ARC keys of an item cause: item_name, quantity (the rest, a number), unit.
        const facts = await itemFacts(items[0]!.id);
        await expect(refused).rejects.toMatchObject({
            statusCode: 422, code: "PO_ACTION_BLOCKED", message: expect.stringContaining("sisa 1.000"),
            details: { blockers: [{
                cause: "UNALLOCATED_QUANTITY", action: "ALLOCATE_ALL_QUANTITY", item_slugs: [itemOf(origin, 0)],
                details: { item_name: facts.name, quantity: 1_000, unit: facts.unit },
            }] },
        });
        expect(await snapshotOf(origin.poId)).toEqual(before);
        expect(await purchaseOrderCount(supplier.id)).toBe(1);
    });

    test("AC20 and AB1: parts 6,000 and 5,000 of a WO line answer 422 QUANTITY_MISMATCH; the WO total and the lines stay", async () => {
        const { supplier, items } = await setup();
        const signOff = await createSignOff();
        const wo = await createWorkOrder(items[0]!.id, 10_000);
        const origin = await seedDraft(supplier.id, [{
            itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 10_000, allocations: [{ woId: wo.id, qty: 10_000, signOffId: signOff.id, priority: "PRIORITY" }],
        }], { poDate: monthStart(wo.month), source: "FORECAST_WORK_ORDER" });
        const before = await snapshotOf(origin.poId);

        const refused = splitDraft(origin.slug, bodyOf({
            kind: "LINES", keep: [lineQty(itemOf(origin, 0), 6_000)], parts: [{ lines: [lineQty(itemOf(origin, 0), 5_000)] }],
        }), ACTOR_USER, ACTOR);

        // ARC keys: item_name, quantity (the sum of the parts), original_quantity, unit.
        const facts = await itemFacts(items[0]!.id);
        await expect(refused).rejects.toMatchObject({
            statusCode: 422, code: "PO_ACTION_BLOCKED",
            details: { blockers: [{
                cause: "QUANTITY_MISMATCH", action: "MATCH_ORIGINAL_QUANTITY",
                details: { item_name: facts.name, quantity: 11_000, original_quantity: 10_000, unit: facts.unit },
            }] },
        });
        expect(await snapshotOf(origin.poId)).toEqual(before);
        const totals = await loadUnitPurchaseTotals(prisma, [wo.id], 1, 50);
        expect(Number(totals.items[0]!.allocated_qty)).toBe(10_000);
        expect(await purchaseOrderCount(supplier.id)).toBe(1);
    });

    test("every refusing cause comes at once (BR20): a short line and an over line answer in one 422", async () => {
        const { supplier, items } = await setup(2);
        const origin = await seedDraft(supplier.id, items.map((item) => ({ itemId: item.id, unitId: item.unitId, ordered: 10_000 })));

        const refused = splitDraft(origin.slug, bodyOf({
            kind: "LINES",
            keep: [lineQty(itemOf(origin, 0), 6_000), lineQty(itemOf(origin, 1), 6_000)],
            parts: [{ lines: [lineQty(itemOf(origin, 0), 3_000), lineQty(itemOf(origin, 1), 5_000)] }],
        }), ACTOR_USER, ACTOR);

        await expect(refused).rejects.toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED" });
        const error = (await refused.catch((caught: unknown) => caught)) as { details: { blockers: Array<{ cause: string }> } };
        expect(error.details.blockers.map((row) => row.cause).sort()).toEqual(["QUANTITY_MISMATCH", "UNALLOCATED_QUANTITY"]);
    });

    test("a quantity finer than the item unit answers 400 and writes nothing (BR11)", async () => {
        const { supplier, items } = await setup();
        // 1 line unit = 1/3 item unit: 1 line unit is 0.333… of the item unit, which has more than 2 decimals.
        const origin = await seedDraft(supplier.id, [{ itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 3, ratio: [1, 3] }]);
        const before = await snapshotOf(origin.poId);

        await expect(splitDraft(origin.slug, bodyOf({
            kind: "LINES", keep: [lineQty(itemOf(origin, 0), 1)], parts: [{ lines: [lineQty(itemOf(origin, 0), 2)] }],
        }), ACTOR_USER, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
        expect(await snapshotOf(origin.poId)).toEqual(before);
    });

    test("a line slug that the draft does not hold answers 400", async () => {
        const { supplier, items } = await setup();
        const origin = await seedDraft(supplier.id, [{ itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 10 }]);

        await expect(splitDraft(origin.slug, bodyOf({
            kind: "LINES", keep: [lineQty("no-such-line", 5)], parts: [{ lines: [lineQty("no-such-line", 5)] }],
        }), ACTOR_USER, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    });
});

describe("a split of a Recommendation line (BR12, BR14; AC19, AC23)", () => {
    test("AC19: WO 412 splits into two lines of 6,000 and 4,000, both PRIORITY with the same sign-off; the unit total stays 10,000", async () => {
        const { supplier, items } = await setup();
        const signOff = await createSignOff();
        const wo = await createWorkOrder(items[0]!.id, 10_000);
        const origin = await seedDraft(supplier.id, [{
            itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 10_000, allocations: [{ woId: wo.id, qty: 10_000, signOffId: signOff.id, priority: "PRIORITY" }],
        }], { poDate: monthStart(wo.month), source: "FORECAST_WORK_ORDER" });

        const result = await splitDraft(origin.slug, bodyOf({
            kind: "LINES", keep: [lineQty(itemOf(origin, 0), 6_000)], parts: [{ lines: [lineQty(itemOf(origin, 0), 4_000)] }],
        }), ACTOR_USER, ACTOR);

        const allocations = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: wo.id }, include: { po_item: { include: { po: true } } }, orderBy: { allocated_qty: "desc" } });
        expect(allocations.map((row) => [row.allocated_qty.toString(), row.work_order_priority, row.recommendation_sign_off_id])).toEqual([
            ["6000", "PRIORITY", signOff.id], ["4000", "PRIORITY", signOff.id],
        ]);
        expect(allocations.map((row) => row.po_item.po.slug)).toEqual([origin.slug, result.created[0]!.slug]);
        const totals = await loadUnitPurchaseTotals(prisma, [wo.id], 1, 50);
        expect(totals.items.map((row) => [row.work_order_id, Number(row.allocated_qty)])).toEqual([[wo.id, 10_000]]);
    });

    test("AC23: a line with 10,000 allocated and 2,000 manual splits 7,000 and 5,000; part 2 holds 3,000 allocated and 2,000 manual with the note", async () => {
        const { supplier, items } = await setup();
        const signOff = await createSignOff();
        const wo = await createWorkOrder(items[0]!.id, 10_000);
        const origin = await seedDraft(supplier.id, [{
            itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 12_000, manual: 2_000, reason: "MOQ",
            allocations: [{ woId: wo.id, qty: 10_000, signOffId: signOff.id, priority: "NON_PRIORITY" }],
        }], { poDate: monthStart(wo.month), source: "FORECAST_WORK_ORDER" });

        const result = await splitDraft(origin.slug, bodyOf({
            kind: "LINES", keep: [lineQty(itemOf(origin, 0), 7_000)], parts: [{ lines: [lineQty(itemOf(origin, 0), 5_000)] }],
        }), ACTOR_USER, ACTOR);

        const first = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: origin.poId }, include: { allocations: true } });
        const second = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug: result.created[0]!.slug } }, include: { allocations: true } });
        expect([first.ordered_qty.toString(), first.manual_qty.toString(), first.manual_reason, first.allocations.map((a) => a.allocated_qty.toString())]).toEqual(["7000", "0", null, ["7000"]]);
        expect([second.ordered_qty.toString(), second.manual_qty.toString(), second.manual_reason, second.allocations.map((a) => a.allocated_qty.toString())]).toEqual(["5000", "2000", "MOQ", ["3000"]]);
    });
});

describe("a split by Priority (BR13; AC21)", () => {
    test("AC21: the origin keeps the PRIORITY line; a new draft takes the NON_PRIORITY line", async () => {
        const { supplier, items } = await setup(2);
        const origin = await seedDraft(supplier.id, [
            { itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 100, manualPriority: "PRIORITY" },
            { itemId: items[1]!.id, unitId: items[1]!.unitId, ordered: 50, manualPriority: "NON_PRIORITY" },
        ]);

        const result = await splitDraft(origin.slug, bodyOf({ kind: "PRIORITY" }), ACTOR_USER, ACTOR);

        expect(result.created).toHaveLength(1);
        expect(result.origin).toMatchObject({ slug: origin.slug, line_count: 1 });
        const kept = await prisma.purchaseOrderItem.findMany({ where: { po_id: origin.poId } });
        const moved = await prisma.purchaseOrderItem.findMany({ where: { po: { slug: result.created[0]!.slug } } });
        expect(kept.map((line) => [line.slug, line.manual_priority])).toEqual([[itemOf(origin, 0), "PRIORITY"]]);
        expect(moved.map((line) => [line.slug, line.manual_priority])).toEqual([[itemOf(origin, 1), "NON_PRIORITY"]]);
    });

    test("a draft that is not Mixed Priority answers 422 NOT_MIXED_PRIORITY and writes nothing", async () => {
        const { supplier, items } = await setup(2);
        const origin = await seedDraft(supplier.id, items.map((item) => ({ itemId: item.id, unitId: item.unitId, ordered: 10, manualPriority: "NON_PRIORITY" as const })));
        const before = await snapshotOf(origin.poId);

        await expect(splitDraft(origin.slug, bodyOf({ kind: "PRIORITY" }), ACTOR_USER, ACTOR)).rejects.toMatchObject({
            statusCode: 422, code: "PO_ACTION_BLOCKED", message: "Draft bukan Mixed Priority. Gunakan Ubah Supplier", details: { blockers: [{ cause: "NOT_MIXED_PRIORITY", action: "USE_LINE_SPLIT" }] },
        });
        expect(await snapshotOf(origin.poId)).toEqual(before);
        expect(await purchaseOrderCount(supplier.id)).toBe(1);
    });
});

describe("the save rules of every resulting draft (BR19; AC29)", () => {
    test("AC29: splitting Label and moving a Recommendation line with its 4,000 is refused with the cause and the way out; moving the whole Label line works", async () => {
        const { supplier, items } = await setup(3);
        const [label, bottle, cap] = items as [typeof items[number], typeof items[number], typeof items[number]];
        const signBottle = await createSignOff();
        const signCap = await createSignOff();
        // The WOs sit in the current month: the new MANUAL draft of the second step gets the PO date of the origin, and the date rule
        // of a free draft refuses a month after the current month (BR19).
        const now = new Date();
        const period = { month: now.getUTCMonth() + 1, year: now.getUTCFullYear() };
        const woBottle = await createWorkOrder(bottle.id, 5_000, period);
        const woCap = await createWorkOrder(cap.id, 5_000, period);
        const poDate = new Date(Date.UTC(period.year, period.month - 1, 1));
        const origin = await seedDraft(supplier.id, [
            { itemId: label.id, unitId: label.unitId, ordered: 10_000 },
            { itemId: bottle.id, unitId: bottle.unitId, ordered: 5_000, allocations: [{ woId: woBottle.id, qty: 5_000, signOffId: signBottle.id, priority: "PRIORITY" }] },
            { itemId: cap.id, unitId: cap.unitId, ordered: 5_000, allocations: [{ woId: woCap.id, qty: 5_000, signOffId: signCap.id, priority: "NON_PRIORITY" }] },
        ], { poDate, source: "MIXED" });
        const before = await snapshotOf(origin.poId);

        const refused = splitDraft(origin.slug, bodyOf({
            kind: "LINES",
            keep: [lineQty(itemOf(origin, 0), 6_000), lineQty(itemOf(origin, 2), 0)],
            parts: [{ lines: [lineQty(itemOf(origin, 0), 4_000), lineQty(itemOf(origin, 2), 5_000)] }],
        }), ACTOR_USER, ACTOR);

        // Plain assertions: one asymmetric matcher on two properties of one string would replace the received value (L536).
        const error = (await refused.catch((caught: unknown) => caught)) as {
            statusCode: number; code: string; message: string;
            details: { blockers: Array<{ cause: string; action: string; details: { message: string } }> };
        };
        expect([error.statusCode, error.code]).toEqual([422, "PO_ACTION_BLOCKED"]);
        // The two result drafts conflict with each other, so the text names no PO: a rolled-back draft has a slug that nobody can open.
        expect(error.message).toBe(dividedText((await itemFacts(label.id)).name));
        // ARC keys: each row holds `message` only. The origin and the new draft both fail: still exactly one row (AC29); the first sets the message.
        expect(error.details.blockers).toHaveLength(1);
        const [row] = error.details.blockers;
        expect([row!.cause, row!.action, row!.details]).toEqual(["ONE_ACTIVE_PO_PER_MONTH", "MOVE_MANUAL_LINES", { message: error.message }]);
        expect(Object.keys(row!.details)).toEqual(["message"]);
        expect(await snapshotOf(origin.poId)).toEqual(before);
        expect(await purchaseOrderCount(supplier.id)).toBe(1);

        const moved = await splitDraft(origin.slug, bodyOf({
            kind: "LINES", keep: [lineQty(itemOf(origin, 0), 0)], parts: [{ lines: [lineQty(itemOf(origin, 0), 10_000)] }],
        }), ACTOR_USER, ACTOR);

        const created = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: moved.created[0]!.slug }, include: { items: true } });
        expect(created.source).toBe("MANUAL");
        expect(created.items.map((line) => [line.slug, line.ordered_qty.toString()])).toEqual([[itemOf(origin, 0), "10000"]]);
        expect(moved.origin.line_count).toBe(2);
    });

    /** A draft of one old Work Order line (an allocation without a sign-off) of 19,500 in the current month. */
    const seedOldWorkOrderDraft = async (itemCount = 1) => {
        const { supplier, items } = await setup(itemCount);
        const now = new Date();
        const period = { month: now.getUTCMonth() + 1, year: now.getUTCFullYear() };
        const poDate = new Date(Date.UTC(period.year, period.month - 1, 1));
        const lines: LineSeed[] = [];
        for (const item of items) {
            const wo = await createWorkOrder(item.id, 19_500, period);
            lines.push({ itemId: item.id, unitId: item.unitId, ordered: 19_500, allocations: [{ woId: wo.id, qty: 19_500 }] });
        }
        return { supplier, items, poDate, origin: await seedDraft(supplier.id, lines, { poDate, source: "FORECAST_WORK_ORDER" }) };
    };
    type Blocked = { statusCode: number; code: string; message: string; details: { blockers: Array<{ cause: string; item_slugs: string[]; details: unknown }> } };

    test("an old Work Order line divided over two drafts is refused in the preview and in the write; the text names no PO and nothing is written", async () => {
        const { supplier, items, origin } = await seedOldWorkOrderDraft();
        const before = await snapshotOf(origin.poId);
        const division = { kind: "LINES" as const, keep: [lineQty(itemOf(origin, 0), 10_000)], parts: [{ lines: [lineQty(itemOf(origin, 0), 9_500)] }] };
        const text = dividedText((await itemFacts(items[0]!.id)).name);

        const preview = await previewSplit(origin.slug, { expected_version: 1, ...division }, ACTOR_USER);
        const error = (await splitDraft(origin.slug, bodyOf(division), ACTOR_USER, ACTOR).catch((caught: unknown) => caught)) as Blocked;

        expect(preview.blockers.map((row) => [row.cause, row.item_slugs, row.details])).toEqual([["ONE_ACTIVE_PO_PER_MONTH", [itemOf(origin, 0)], { message: text }]]);
        expect([error.statusCode, error.code, error.message]).toEqual([422, "PO_ACTION_BLOCKED", text]);
        expect(error.details.blockers).toEqual(preview.blockers);
        expect(await snapshotOf(origin.poId)).toEqual(before);
        expect(await purchaseOrderCount(supplier.id)).toBe(1);
    });

    test("two divided old Work Order lines give one row that names both items; one whole line still moves", async () => {
        const { items, origin } = await seedOldWorkOrderDraft(2);
        const names = [(await itemFacts(items[0]!.id)).name, (await itemFacts(items[1]!.id)).name];
        const slugs = [itemOf(origin, 0), itemOf(origin, 1)];

        const preview = await previewSplit(origin.slug, {
            expected_version: 1, kind: "LINES", keep: slugs.map((slug) => lineQty(slug, 10_000)), parts: [{ lines: slugs.map((slug) => lineQty(slug, 9_500)) }],
        }, ACTOR_USER);
        const moved = await splitDraft(origin.slug, bodyOf({ kind: "LINES", keep: [lineQty(slugs[1]!, 0)], parts: [{ lines: [lineQty(slugs[1]!, 19_500)] }] }), ACTOR_USER, ACTOR);

        expect(preview.blockers.map((row) => [row.cause, row.details])).toEqual([["ONE_ACTIVE_PO_PER_MONTH", { message: dividedText(names.join(", ")) }]]);
        expect([moved.origin.line_count, moved.created[0]!.line_count]).toEqual([1, 1]);
    });

    test("a conflict with another PO that exists still names that PO", async () => {
        const { supplier, items, poDate, origin } = await seedOldWorkOrderDraft(2);
        const otherWo = await createWorkOrder(items[0]!.id, 100, undefined);
        const other = await seedDraft(supplier.id, [{ itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 100, allocations: [{ woId: otherWo.id, qty: 100 }] }], { poDate, source: "FORECAST_WORK_ORDER" });

        const error = (await splitDraft(origin.slug, bodyOf({
            kind: "LINES", keep: [lineQty(itemOf(origin, 1), 0)], parts: [{ lines: [lineQty(itemOf(origin, 1), 19_500)] }],
        }), ACTOR_USER, ACTOR).catch((caught: unknown) => caught)) as Blocked;

        expect(error.details.blockers.map((row) => row.cause)).toEqual(["ONE_ACTIVE_PO_PER_MONTH"]);
        expect(error.message).toContain(`sudah masuk PO aktif ${other.slug}`);
        expect(await purchaseOrderCount(supplier.id)).toBe(2);
    });

    test("BR20, AC29: the origin and a new draft both fail S4-1; one 422 carries one ONE_ACTIVE_PO_PER_MONTH row with `message` only and nothing is written", async () => {
        const { supplier, items } = await setup(3);
        const [label, bottle, cap] = items as [typeof items[number], typeof items[number], typeof items[number]];
        const signBottle = await createSignOff();
        const signCap = await createSignOff();
        const now = new Date();
        const period = { month: now.getUTCMonth() + 1, year: now.getUTCFullYear() };
        const woBottle = await createWorkOrder(bottle.id, 5_000, period);
        const woCap = await createWorkOrder(cap.id, 5_000, period);
        const poDate = new Date(Date.UTC(period.year, period.month - 1, 1));
        const origin = await seedDraft(supplier.id, [
            { itemId: label.id, unitId: label.unitId, ordered: 10_000 },
            { itemId: bottle.id, unitId: bottle.unitId, ordered: 5_000, allocations: [{ woId: woBottle.id, qty: 5_000, signOffId: signBottle.id, priority: "PRIORITY" }] },
            { itemId: cap.id, unitId: cap.unitId, ordered: 5_000, allocations: [{ woId: woCap.id, qty: 5_000, signOffId: signCap.id, priority: "NON_PRIORITY" }] },
        ], { poDate, source: "MIXED" });
        const before = await snapshotOf(origin.poId);

        const refused = splitDraft(origin.slug, bodyOf({
            kind: "LINES",
            keep: [lineQty(itemOf(origin, 0), 6_000), lineQty(itemOf(origin, 2), 0)],
            parts: [{ lines: [lineQty(itemOf(origin, 0), 4_000), lineQty(itemOf(origin, 2), 5_000)] }],
        }), ACTOR_USER, ACTOR);

        const error = (await refused.catch((caught: unknown) => caught)) as {
            statusCode: number; code: string; details: { blockers: Array<{ cause: string; details: Record<string, string> }> };
        };
        expect([error.statusCode, error.code]).toEqual([422, "PO_ACTION_BLOCKED"]);
        // The origin (label 6,000) and the new draft (label 4,000) each hold the label item with no sign-off: both fail S4-1, one row.
        expect(error.details.blockers.map((row) => row.cause)).toEqual(["ONE_ACTIVE_PO_PER_MONTH"]);
        expect(Object.keys(error.details.blockers[0]!.details)).toEqual(["message"]);
        expect(await snapshotOf(origin.poId)).toEqual(before);
        expect(await purchaseOrderCount(supplier.id)).toBe(1);
    });
});

describe("the history and the unit events (BR15, BR16; AC24, AC25)", () => {
    test("AC24: the origin row shows 10,000 → 6,000 per RM with split_to; the new draft row shows split_from; the reason is stored", async () => {
        const { supplier, items } = await setup(2);
        const origin = await seedDraft(supplier.id, items.map((item) => ({ itemId: item.id, unitId: item.unitId, ordered: 10_000 })));

        const result = await splitDraft(origin.slug, bodyOf({
            kind: "LINES", reason: "Kirim terpisah",
            keep: origin.lines.map((line) => lineQty(line.slug, 6_000)),
            parts: [{ lines: origin.lines.map((line) => lineQty(line.slug, 4_000)) }],
        }), ACTOR_USER, ACTOR);

        const originRows = await prisma.purchaseOrderChange.findMany({ where: { po_id: origin.poId, type: "DRAFT_SPLIT" } });
        expect(originRows).toHaveLength(1);
        expect(originRows[0]).toMatchObject({ reason: "Kirim terpisah", created_by: ACTOR, po_item_id: null });
        const originBefore = originRows[0]!.before as { version: number; lines: Record<string, { ordered_qty: string }> };
        const originAfter = originRows[0]!.after as { version: number; lines: Record<string, { ordered_qty: string }>; split_to: Array<{ slug: string }> };
        for (const line of origin.lines) {
            expect(originBefore.lines[line.slug]?.ordered_qty).toBe("10000.00");
            expect(originAfter.lines[line.slug]?.ordered_qty).toBe("6000.00");
        }
        expect([originBefore.version, originAfter.version]).toEqual([1, 2]);
        expect(originAfter.split_to).toEqual([{ slug: result.created[0]!.slug }]);

        const createdRows = await prisma.purchaseOrderChange.findMany({ where: { po: { slug: result.created[0]!.slug }, type: "DRAFT_SPLIT" } });
        expect(createdRows).toHaveLength(1);
        expect(createdRows[0]!.before).toEqual({ version: 0 });
        const createdAfter = createdRows[0]!.after as { version: number; split_from: { slug: string; po_label: string }; lines: Record<string, { ordered_qty: string; origin_slug: string }> };
        expect(createdAfter.split_from).toEqual({ slug: origin.slug, po_label: origin.slug });
        expect(Object.values(createdAfter.lines).map((line) => [line.ordered_qty, origin.lines.some((l) => l.slug === line.origin_slug)])).toEqual([["4000.00", true], ["4000.00", true]]);
    });

    test("AC25: the unit history shows one DRAFT_PO_SPLIT row for the origin and a DRAFT_PO_CREATED row for the new draft; the earlier row stays", async () => {
        const { supplier, items } = await setup();
        const signOff = await createSignOff();
        const wo = await createWorkOrder(items[0]!.id, 10_000);
        const origin = await seedDraft(supplier.id, [{
            itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 10_000, allocations: [{ woId: wo.id, qty: 10_000, signOffId: signOff.id, priority: "PRIORITY" }],
        }], { poDate: monthStart(wo.month), source: "FORECAST_WORK_ORDER" });
        const earlier = await prisma.recommendationUnitEvent.create({
            data: {
                scope: "RM_GROUP", planning_group: "FFO", month: signOff.month, year: YEAR, event_type: "DRAFT_PO_CREATED", actor_email: ACTOR,
                sign_off_id: signOff.id, po_slug: origin.slug, po_number: null, supplier_name: supplier.name, note: null,
            },
        });
        const unit = { scope: "RM_GROUP", group: "FFO", month: signOff.month, year: YEAR } as const;

        const result = await splitDraft(origin.slug, bodyOf({
            kind: "LINES", keep: [lineQty(itemOf(origin, 0), 6_000)], parts: [{ lines: [lineQty(itemOf(origin, 0), 4_000)] }],
        }), ACTOR_USER, ACTOR);

        const page = await loadHistoryPage(prisma, unit, [wo.id], 1, 50);
        const events = page.items.filter((row) => row.event.startsWith("DRAFT_PO_"));
        const splits = events.filter((row) => row.event === "DRAFT_PO_SPLIT");
        expect(splits).toHaveLength(1);
        expect(splits[0]).toMatchObject({ po_slug: origin.slug, note: "Dipisah ke 1 draft", actor_email: ACTOR, sign_off_id: signOff.id });
        const created = events.filter((row) => row.event === "DRAFT_PO_CREATED").map((row) => row.po_slug).sort();
        expect(created).toEqual([origin.slug, result.created[0]!.slug].sort());
        const stillThere = await prisma.recommendationUnitEvent.findUniqueOrThrow({ where: { id: earlier.id } });
        expect(stillThere).toMatchObject({ event_type: "DRAFT_PO_CREATED", po_slug: origin.slug, note: null });
    });

    test("a manual draft writes no unit event (BR16)", async () => {
        const { supplier, items } = await setup();
        const origin = await seedDraft(supplier.id, [{ itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 10 }]);

        await splitDraft(origin.slug, bodyOf({ kind: "LINES", keep: [lineQty(itemOf(origin, 0), 6)], parts: [{ lines: [lineQty(itemOf(origin, 0), 4)] }] }), ACTOR_USER, ACTOR);

        expect(await prisma.recommendationUnitEvent.count({ where: { po_slug: origin.slug } })).toBe(0);
    });
});

describe("the key (BR18, S11; T08)", () => {
    test("a replay with one key returns the first result and creates no second draft; another body answers 409", async () => {
        const { supplier, items } = await setup();
        const origin = await seedDraft(supplier.id, [{ itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 10 }]);
        const request = bodyOf({ kind: "LINES", keep: [lineQty(itemOf(origin, 0), 6)], parts: [{ lines: [lineQty(itemOf(origin, 0), 4)] }] });

        const first = await splitDraft(origin.slug, request, ACTOR_USER, ACTOR);
        const replay = await splitDraft(origin.slug, request, ACTOR_USER, ACTOR);

        expect(first.replayed).toBe(false);
        expect(replay).toEqual({ ...first, replayed: true });
        expect(await purchaseOrderCount(supplier.id)).toBe(2);
        await expect(splitDraft(origin.slug, { ...request, keep: [lineQty(itemOf(origin, 0), 5)], parts: [{ lines: [lineQty(itemOf(origin, 0), 5)] }] }, ACTOR_USER, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await purchaseOrderCount(supplier.id)).toBe(2);
    });

    test("a refusal stores no key: the same key runs the checks again", async () => {
        const { supplier, items } = await setup();
        const origin = await seedDraft(supplier.id, [{ itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 10 }]);
        const key = crypto.randomUUID();
        await expect(splitDraft(origin.slug, bodyOf({ kind: "LINES", idempotency_key: key, keep: [lineQty(itemOf(origin, 0), 6)], parts: [{ lines: [lineQty(itemOf(origin, 0), 3)] }] }), ACTOR_USER, ACTOR))
            .rejects.toMatchObject({ code: "PO_ACTION_BLOCKED" });

        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_key: key } })).toBe(0);
    });
});

describe("the FG precision (BR11, S22)", () => {
    test("an FG line refuses a part that is not whole in the item unit (400) and writes nothing; whole parts pass", async () => {
        const tag = crypto.randomUUID().slice(0, 8);
        const supplier = await fixture.createSupplier(tag);
        const fg = await fixture.createFg({ sku: `${PREFIX}${tag}-fg` });
        const unitId = (await prisma.item.findUniqueOrThrow({ where: { id: fg.id }, select: { unit_id: true } })).unit_id;
        // 1 line unit = 1/2 item unit: 4 line units are 2 whole FG units; a part of 1 line unit is 0.5 of the item unit.
        const origin = await seedDraft(supplier.id, [{ itemId: fg.id, unitId, ordered: 4, ratio: [1, 2], itemType: "FG" }]);
        const before = await snapshotOf(origin.poId);

        await expect(splitDraft(origin.slug, bodyOf({
            kind: "LINES", keep: [lineQty(itemOf(origin, 0), 2)], parts: [{ lines: [lineQty(itemOf(origin, 0), 1)] }],
        }), ACTOR_USER, ACTOR)).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining("bilangan bulat"), details: [{ path: ["parts", 0, "lines", 0, "quantity"] }] });
        expect(await snapshotOf(origin.poId)).toEqual(before);
        expect(await purchaseOrderCount(supplier.id)).toBe(1);

        const whole = await splitDraft(origin.slug, bodyOf({
            kind: "LINES", keep: [lineQty(itemOf(origin, 0), 2)], parts: [{ lines: [lineQty(itemOf(origin, 0), 2)] }],
        }), ACTOR_USER, ACTOR);
        expect(whole.created).toHaveLength(1);
        expect(await purchaseOrderCount(supplier.id)).toBe(2);
    });
});

describe("the preview (D8, D16)", () => {
    test("a preview lists the resulting drafts and the blockers, and writes nothing", async () => {
        const { supplier, items } = await setup();
        const origin = await seedDraft(supplier.id, [{ itemId: items[0]!.id, unitId: items[0]!.unitId, ordered: 10_000 }]);
        const before = await snapshotOf(origin.poId);
        const fields = { expected_version: 1, kind: "LINES" as const };

        const good = await previewSplit(origin.slug, { ...fields, keep: [lineQty(itemOf(origin, 0), 6_000)], parts: [{ lines: [lineQty(itemOf(origin, 0), 4_000)] }] }, ACTOR_USER);
        const short = await previewSplit(origin.slug, { ...fields, keep: [lineQty(itemOf(origin, 0), 6_000)], parts: [{ lines: [lineQty(itemOf(origin, 0), 3_000)] }] }, ACTOR_USER);

        expect(good.blockers).toEqual([]);
        expect(good.drafts.map((draft) => [draft.slug, draft.label, draft.item_count, draft.total_amount, draft.source])).toEqual([
            [origin.slug, origin.slug, 1, 6_000_000, "MANUAL"], [null, "Draft baru 1", 1, 4_000_000, "MANUAL"],
        ]);
        expect(short.blockers.map((row) => row.cause)).toEqual(["UNALLOCATED_QUANTITY"]);
        expect(await snapshotOf(origin.poId)).toEqual(before);
        expect(await purchaseOrderCount(supplier.id)).toBe(1);
    });
});
