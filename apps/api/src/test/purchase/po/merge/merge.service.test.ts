import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import type { RMWorkOrderPriority, RMWorkOrderSource, SupplierCurrency } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { mergeDrafts, previewMerge } from "../../../../modules/application/purchase/po/merge/merge.service.js";
import { detail } from "../../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { legacyRm } from "../../../fixtures/legacy-rows.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";

// T27 (be-merge, BR7, BR8, BR9, BR12, BR13, BR15, BR16, BR19, BR22, BR23, BR24): the merge service of draft POs. Drafts are seeded
// with Prisma rows; every action runs through `mergeDrafts` or `previewMerge`. Each refusal test checks that nothing changed.

const PREFIX = "MGS-";
const ACTOR = "merge-service@test.local";
const SIGNER = "merge-service-signer@test.local";
const SYSTEM_ACTOR: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const fixture = poItemFixture(PREFIX);
// The Work Orders and sign-offs of this file sit in 2077 and 2078, far from the periods of the other files.
const YEAR = 2077;
const NEXT_YEAR = 2078;
const keys: string[] = [];
const categorySlugs = { freight: `${PREFIX}freight`.toLowerCase(), discount: `${PREFIX}discount`.toLowerCase() };

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_key: { in: keys } } });
    keys.length = 0;
    await prisma.recommendationUnitEvent.deleteMany({ where: { sign_off: { signer_email: SIGNER } } });
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { actor_email: ACTOR } });
    await fixture.cleanup();
    await legacyRm.deleteMany({ where: { id: { startsWith: PREFIX } } });
    await prisma.purchaseChargeCategory.deleteMany({ where: { slug: { in: Object.values(categorySlugs) } } });
    await prisma.recommendationSignOff.deleteMany({ where: { signer_email: SIGNER } });
    await prisma.rMWorkOrder.deleteMany({ where: { created_by: ACTOR } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX}S-` } } });
    await cleanupUnitFixtures();
}
beforeAll(cleanup);
afterEach(cleanup);
afterAll(cleanup);

let monthCursor = 0;
async function createSignOff(): Promise<string> {
    monthCursor = (monthCursor % 12) + 1;
    const row = await prisma.recommendationSignOff.create({
        data: {
            scope: "RM_GROUP", planning_group: "FFO", month: monthCursor, year: NEXT_YEAR, fingerprint: "f".repeat(64), signer_account_id: "mgs-signer",
            signer_email: SIGNER, signer_name: "MGS signer", role: "APPROVER",
        },
    });
    return row.id;
}

async function createWorkOrder(itemId: string, month: number, year: number, source: RMWorkOrderSource = "GENERAL", quantity = 1_000_000) {
    return prisma.rMWorkOrder.create({
        data: { item_id: itemId, item_type: "RM", month, year, quantity, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR, source },
    });
}

let tagCounter = 0;
// A supplier code holds 15 characters, and the fixture adds "MGS-S-": the tag stays at 9 characters or fewer.
const nextTag = (): string => `${(tagCounter += 1)}${crypto.randomUUID().slice(0, 5)}`;

type AllocationSpec = { woId: number; qty: number; recommendation?: RMWorkOrderPriority };
type LineSpec = {
    item: PoItemRef;
    name: string;
    qty: number;
    price: number;
    allocations?: AllocationSpec[];
    manualQty?: number;
    manualPriority?: RMWorkOrderPriority;
    notes?: string;
    withoutItem?: boolean;
};
type ChargeSpec = { label: string; kind: "freight" | "discount"; amount: number };
type TermSpec = { percent: number; due: string; amount: number; paid?: boolean };
type DraftSpec = {
    slug: string;
    supplierId: number;
    currency?: SupplierCurrency;
    version?: number;
    eta?: string;
    poDate?: Date;
    lines: LineSpec[];
    charges?: ChargeSpec[];
    terms?: TermSpec[];
};
type Seeded = { poId: string; slug: string; version: number; lineSlugs: string[]; supplierId: number };

/** The category rows are removed by every cleanup, so no id is cached between tests. */
async function categoryId(kind: "freight" | "discount"): Promise<number> {
    const row = await prisma.purchaseChargeCategory.upsert({
        where: { slug: categorySlugs[kind] },
        update: {},
        create: { slug: categorySlugs[kind], name: `${PREFIX}${kind}`, treatment: kind === "freight" ? "LANDED_COST" : "DISCOUNT", billed_by: "SUPPLIER" },
    });
    return row.id;
}

/** A Draft PO with its lines, allocations, charges, and terms. Stored totals follow the lines and the charges. */
async function seedDraft(spec: DraftSpec): Promise<Seeded> {
    const rate = spec.currency && spec.currency !== "IDR" ? 16_000 : 1;
    const subtotal = spec.lines.reduce((sum, line) => sum + line.qty * line.price, 0);
    const charged = (spec.charges ?? []).reduce((sum, charge) => sum + (charge.kind === "freight" ? charge.amount : -charge.amount), 0);
    const payable = subtotal + charged;
    const lineSlugs = spec.lines.map((line, index) => `${spec.slug}-l${index + 1}`);
    const chargeCategories = { freight: await categoryId("freight"), discount: await categoryId("discount") };
    // OLD-ROW (item S12b): a legacy line holds an `rm_id` and no item. The line only proves the LEGACY_LINE refusal.
    const legacyRmIds: string[] = [];
    for (const [index, line] of spec.lines.entries()) {
        if (!line.withoutItem) continue;
        const id = `${PREFIX}rm-${spec.slug}-${index}`.slice(0, 36);
        await legacyRm.create({ data: { id, slug: id.toLowerCase(), barcode: id, name: "Old RM", is_others: false, updated_by: ACTOR } });
        legacyRmIds[index] = id;
    }
    // BR19: the merge runs the PO date rule, so a draft with one WO month gets a PO date in that month (day 1); otherwise today.
    const woIds = spec.lines.flatMap((line) => (line.allocations ?? []).map((allocation) => allocation.woId));
    const woMonths = new Set((await prisma.rMWorkOrder.findMany({ where: { id: { in: woIds } }, select: { month: true, year: true } })).map((wo) => `${wo.year}-${wo.month}`));
    const [woYear, woMonth] = woMonths.size === 1 ? [...woMonths][0]!.split("-").map(Number) : [];
    const defaultPoDate = woYear !== undefined && woMonth !== undefined ? new Date(Date.UTC(woYear, woMonth - 1, 1)) : new Date();
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: spec.slug, supplier_id: spec.supplierId, source: "MANUAL", status: "DRAFT", currency: spec.currency ?? "IDR", exchange_rate: rate, version: spec.version ?? 1,
            po_date: spec.poDate ?? defaultPoDate, expected_delivery_date: spec.eta ? new Date(spec.eta) : null,
            subtotal_amount: subtotal, subtotal_amount_idr: subtotal * rate, total_amount: payable, total_amount_idr: payable * rate,
            supplier_payable_amount: payable, supplier_payable_amount_idr: payable * rate, created_by: ACTOR, updated_by: ACTOR,
            items: { create: spec.lines.map((line, index) => ({
                slug: lineSlugs[index]!, rm_id: line.withoutItem ? legacyRmIds[index]! : null,
                item_id: line.withoutItem ? null : line.item.id, item_type: line.withoutItem ? null : "RM" as const, unit_id: line.withoutItem ? null : line.item.unitId,
                item_unit_ratio_n: line.withoutItem ? null : 1, item_unit_ratio_d: line.withoutItem ? null : 1, rm_code_snapshot: line.item.sku, rm_name_snapshot: line.name, rm_uom_snapshot: "KG",
                ordered_qty: line.qty, cancelled_qty: 0, manual_qty: line.manualQty ?? 0, manual_priority: line.manualPriority ?? null, unit_price: line.price,
                unit_price_idr: line.price * rate, line_total: line.qty * line.price, line_total_idr: line.qty * line.price * rate, notes: line.notes ?? null,
            })) },
            charges: { create: (spec.charges ?? []).map((charge, index) => ({
                slug: `${spec.slug}-c${index + 1}`, label: charge.label, charge_type: "FIXED" as const, amount: charge.amount, amount_idr: charge.amount * rate, sort_order: index,
                category_id: chargeCategories[charge.kind], treatment: charge.kind === "freight" ? "LANDED_COST" as const : "DISCOUNT" as const, billed_by: "SUPPLIER" as const,
            })) },
            payment_terms: { create: (spec.terms ?? []).map((term, index) => ({
                slug: `${spec.slug}-t${index + 1}`, percent_of_total: term.percent, due_date: new Date(term.due), amount: term.amount, amount_idr: term.amount * rate,
                planned_amount: term.amount, planned_amount_idr: term.amount * rate, sort_order: index,
                ...(term.paid ? { status: "PAID" as const, paid_at: new Date(), paid_by: ACTOR, paid_amount: term.amount, paid_amount_idr: term.amount * rate } : {}),
            })) },
        },
        include: { items: { select: { id: true, slug: true } } },
    });
    for (const [index, line] of spec.lines.entries()) {
        const lineId = po.items.find((row) => row.slug === lineSlugs[index])!.id;
        for (const allocation of line.allocations ?? []) {
            await prisma.pOWorkOrderAllocation.create({
                data: {
                    work_order_id: allocation.woId, po_item_id: lineId, allocated_qty: allocation.qty, created_by: ACTOR,
                    ...(allocation.recommendation ? { recommendation_sign_off_id: await createSignOff(), work_order_priority: allocation.recommendation } : {}),
                },
            });
        }
    }
    return { poId: po.id, slug: po.slug, version: po.version, lineSlugs, supplierId: spec.supplierId };
}

const request = (drafts: Seeded[], main: Seeded, extra: { reason?: string | null; key?: string } = {}) => {
    const key = extra.key ?? crypto.randomUUID();
    keys.push(key);
    return { drafts: drafts.map((draft) => ({ slug: draft.slug, expected_version: draft.version })), main_slug: main.slug, reason: extra.reason ?? null, idempotency_key: key };
};
const runMerge = (drafts: Seeded[], main: Seeded, extra: { reason?: string | null; key?: string } = {}) => mergeDrafts(request(drafts, main, extra), SYSTEM_ACTOR, ACTOR);
const runPreview = (drafts: Seeded[], main: Seeded) => {
    const { drafts: list, main_slug } = request(drafts, main);
    return previewMerge({ drafts: list, main_slug }, SYSTEM_ACTOR);
};

type BlockerShape = { cause: string; owners: string[]; action: string; item_slugs: string[]; details: Record<string, unknown> | null };
/** The refusal of a 422 PO_ACTION_BLOCKED: its blocker rows. */
async function blockersOf(work: Promise<unknown>): Promise<BlockerShape[]> {
    const error = await work.then(() => null, (thrown: unknown) => thrown as { statusCode: number; code: string; details: { blockers: BlockerShape[] } });
    expect(error).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED" });
    return error!.details.blockers;
}

/** Σ(allocated − cancelled) per Work Order over every PO line (BR12). */
async function workOrderSums(woIds: number[]): Promise<Record<number, string>> {
    const rows = await prisma.pOWorkOrderAllocation.groupBy({ by: ["work_order_id"], where: { work_order_id: { in: woIds } }, _sum: { allocated_qty: true, cancelled_qty: true } });
    return Object.fromEntries(rows.map((row) => [row.work_order_id, row._sum.allocated_qty!.minus(row._sum.cancelled_qty ?? 0).toFixed(2)]));
}

/** A snapshot that must stay equal after a refusal: the drafts, their versions, their lines, and the tables a merge writes. */
async function stateOf(drafts: Seeded[]) {
    const slugs = drafts.map((draft) => draft.slug);
    return {
        pos: (await prisma.purchaseOrder.findMany({ where: { slug: { in: slugs } }, orderBy: { slug: "asc" }, select: { slug: true, version: true, total_amount: true } })).map((po) => ({ ...po, total_amount: po.total_amount.toFixed(2) })),
        lines: (await prisma.purchaseOrderItem.findMany({ where: { po: { slug: { in: slugs } } }, orderBy: { slug: "asc" }, select: { slug: true, po_id: true, ordered_qty: true } })).map((row) => ({ ...row, ordered_qty: row.ordered_qty.toFixed(2) })),
        allocations: await prisma.pOWorkOrderAllocation.count({ where: { po_item: { po: { slug: { in: slugs } } } } }),
        audits: await prisma.purchaseOrderDeletionAudit.count({ where: { actor_email: ACTOR } }),
        changes: await prisma.purchaseOrderChange.count({ where: { po: { slug: { in: slugs } }, type: "DRAFT_MERGED" } }),
        events: await prisma.recommendationUnitEvent.count({ where: { sign_off: { signer_email: SIGNER } } }),
        requests: await prisma.purchaseOrderActionRequest.count({ where: { idempotency_key: { in: keys } } }),
    };
}

async function newSupplier(currency: SupplierCurrency = "IDR") {
    return fixture.createSupplier(nextTag(), currency);
}
async function newItem(name: string): Promise<PoItemRef> {
    return fixture.createItem(`${PREFIX}${name}-${nextTag()}`);
}

/** The three drafts of AC10: Botol (WO PRIORITY), Tutup Botol, Label (NON_PRIORITY), same supplier, IDR. Rm prices 1,500, 500, 200. */
async function seedAc10() {
    const supplier = await newSupplier();
    const [botol, tutup, label] = [await newItem("botol"), await newItem("tutup"), await newItem("label")];
    const [wo501, wo502, wo503] = [await createWorkOrder(botol.id, 1, YEAR), await createWorkOrder(tutup.id, 1, YEAR), await createWorkOrder(label.id, 1, YEAR)];
    const tag = nextTag();
    const main = await seedDraft({ slug: `mgs-dpo-001-${tag}`, supplierId: supplier.id, lines: [{ item: botol, name: "Botol", qty: 1000, price: 1500, allocations: [{ woId: wo501.id, qty: 1000, recommendation: "PRIORITY" }] }] });
    const second = await seedDraft({ slug: `mgs-dpo-002-${tag}`, supplierId: supplier.id, lines: [{ item: tutup, name: "Tutup Botol", qty: 2000, price: 500, allocations: [{ woId: wo502.id, qty: 2000, recommendation: "NON_PRIORITY" }] }] });
    const third = await seedDraft({ slug: `mgs-dpo-003-${tag}`, supplierId: supplier.id, lines: [{ item: label, name: "Label", qty: 3000, price: 200, allocations: [{ woId: wo503.id, qty: 3000, recommendation: "NON_PRIORITY" }] }] });
    return { supplier, main, second, third, woIds: [wo501.id, wo502.id, wo503.id], items: { botol, tutup, label } };
}

describe("AC10: a merge of three drafts of one supplier (BR7, BR8, BR13, BR16)", () => {
    test("the main draft holds the three lines, Priority is Mixed, each line keeps its WO and Priority", async () => {
        const { main, second, third, woIds } = await seedAc10();
        const sumsBefore = await workOrderSums(woIds);

        const result = await runMerge([main, second, third], main);

        expect(result).toMatchObject({ main: { slug: main.slug, version: 2, line_count: 3 }, replayed: false });
        expect(result.removed.map((draft) => draft.slug)).toEqual([second.slug, third.slug]);
        const lines = await prisma.purchaseOrderItem.findMany({ where: { po_id: main.poId }, include: { allocations: true }, orderBy: { rm_name_snapshot: "asc" } });
        expect(lines.map((line) => [line.rm_name_snapshot, line.ordered_qty.toFixed(0)])).toEqual([["Botol", "1000"], ["Label", "3000"], ["Tutup Botol", "2000"]]);
        expect(lines.reduce((sum, line) => sum + line.ordered_qty.toNumber(), 0)).toBe(6000);
        const priorities = Object.fromEntries(lines.map((line) => [line.rm_name_snapshot, line.allocations.map((allocation) => [allocation.work_order_id, allocation.work_order_priority])]));
        expect(priorities).toEqual({ Botol: [[woIds[0]!, "PRIORITY"]], "Tutup Botol": [[woIds[1]!, "NON_PRIORITY"]], Label: [[woIds[2]!, "NON_PRIORITY"]] });
        expect((await detail(main.slug, SYSTEM_ACTOR)).priority_summary).toBe("MIXED");
        expect(await workOrderSums(woIds)).toEqual(sumsBefore);
    });

    test("the removed drafts are gone with deletion audits and one DRAFT_PO_MERGED event per removed draft and unit", async () => {
        const { main, second, third } = await seedAc10();

        await runMerge([main, second, third], main);

        expect(await prisma.purchaseOrder.count({ where: { slug: { in: [second.slug, third.slug] } } })).toBe(0);
        const audits = await prisma.purchaseOrderDeletionAudit.findMany({ where: { po_slug: { in: [second.slug, third.slug] } }, orderBy: { po_slug: "asc" } });
        expect(audits.map((audit) => audit.reason)).toEqual([`Digabung ke ${main.slug}`, `Digabung ke ${main.slug}`]);
        expect(audits.every((audit) => (audit.snapshot as { merged_into: { slug: string } }).merged_into.slug === main.slug)).toBe(true);
        const events = await prisma.recommendationUnitEvent.findMany({ where: { sign_off: { signer_email: SIGNER } }, orderBy: { po_slug: "asc" } });
        expect(events.map((event) => [event.event_type, event.po_slug, event.note])).toEqual([
            ["DRAFT_PO_MERGED", second.slug, `Digabung ke ${main.slug}`],
            ["DRAFT_PO_MERGED", third.slug, `Digabung ke ${main.slug}`],
        ]);
    });
});

describe("AC33: the history of the main draft (BR8, BR15)", () => {
    test("the DRAFT_MERGED row lists each received line with its origin draft and the merged drafts", async () => {
        const { main, second, third } = await seedAc10();

        await runMerge([main, second, third], main, { reason: "Satu supplier" });

        const rows = await prisma.purchaseOrderChange.findMany({ where: { po_id: main.poId, type: "DRAFT_MERGED" } });
        expect(rows).toHaveLength(1);
        const row = rows[0]!;
        expect(row).toMatchObject({ reason: "Satu supplier", created_by: ACTOR, po_item_id: null });
        const after = row.after as { merged_from: Array<{ slug: string }>; lines: Record<string, { ordered_qty: string; origin_slug: string }> };
        expect(after.merged_from.map((draft) => draft.slug)).toEqual([second.slug, third.slug]);
        expect(after.lines[second.lineSlugs[0]!]).toEqual({ ordered_qty: "2000.00", origin_slug: second.slug });
        expect(after.lines[third.lineSlugs[0]!]).toEqual({ ordered_qty: "3000.00", origin_slug: third.slug });
        expect(after.lines[main.lineSlugs[0]!]).toBeUndefined();
    });
});

describe("the refusals of BR7 (nothing changes)", () => {
    test("AC11: two currencies give CURRENCY_MISMATCH that names both drafts", async () => {
        const supplier = await newSupplier();
        const item = await newItem("a");
        const other = await newItem("b");
        const tag = nextTag();
        const idr = await seedDraft({ slug: `mgs-idr-${tag}`, supplierId: supplier.id, lines: [{ item, name: "A", qty: 10, price: 100 }] });
        const usd = await seedDraft({ slug: `mgs-usd-${tag}`, supplierId: supplier.id, currency: "USD", lines: [{ item: other, name: "B", qty: 10, price: 1 }] });
        const before = await stateOf([idr, usd]);

        const blockers = await blockersOf(runMerge([idr, usd], idr));

        // ARC keys: a draft cause gives one row per draft.
        expect(blockers.map((blocker) => blocker.cause)).toEqual(["CURRENCY_MISMATCH", "CURRENCY_MISMATCH"]);
        expect(blockers[0]).toMatchObject({ owners: ["PURCHASE_STAFF"], action: "PICK_SAME_CURRENCY" });
        expect(blockers.map((blocker) => blocker.details)).toEqual([
            { draft_slug: idr.slug, draft_label: idr.slug, currency: "IDR" },
            { draft_slug: usd.slug, draft_label: usd.slug, currency: "USD" },
        ]);
        expect(await stateOf([idr, usd])).toEqual(before);
    });

    test("AC12: two suppliers give INCOMPATIBLE_SUPPLIER", async () => {
        const [supplierA, supplierB] = [await newSupplier(), await newSupplier()];
        const [one, two] = [await newItem("a"), await newItem("b")];
        const tag = nextTag();
        const a = await seedDraft({ slug: `mgs-a-${tag}`, supplierId: supplierA.id, lines: [{ item: one, name: "A", qty: 10, price: 100 }] });
        const b = await seedDraft({ slug: `mgs-b-${tag}`, supplierId: supplierB.id, lines: [{ item: two, name: "B", qty: 10, price: 100 }] });
        const before = await stateOf([a, b]);

        const blockers = await blockersOf(runMerge([a, b], a));

        expect(blockers.map((blocker) => blocker.cause)).toEqual(["INCOMPATIBLE_SUPPLIER"]);
        expect(blockers[0]).toMatchObject({ action: "PICK_SAME_SUPPLIER" });
        expect(await stateOf([a, b])).toEqual(before);
    });

    test("a PAID term gives PAID_TERM and a legacy RM line gives LEGACY_LINE, both at once with every cause (BR20)", async () => {
        const supplier = await newSupplier();
        const [one, two] = [await newItem("a"), await newItem("b")];
        const tag = nextTag();
        const paid = await seedDraft({ slug: `mgs-paid-${tag}`, supplierId: supplier.id, lines: [{ item: one, name: "A", qty: 10, price: 100 }], terms: [{ percent: 100, due: "2027-02-01", amount: 1000, paid: true }] });
        const legacy = await seedDraft({ slug: `mgs-legacy-${tag}`, supplierId: supplier.id, lines: [{ item: two, name: "B", qty: 10, price: 100, withoutItem: true }] });
        const before = await stateOf([paid, legacy]);

        const blockers = await blockersOf(runMerge([paid, legacy], paid));

        expect(blockers.map((blocker) => [blocker.cause, blocker.action])).toEqual([["PAID_TERM", "REMOVE_DRAFT_FROM_SELECTION"], ["LEGACY_LINE", "REMOVE_DRAFT_FROM_SELECTION"]]);
        expect(blockers[0]!.details).toEqual({ draft_slug: paid.slug, draft_label: paid.slug });
        expect(blockers[1]!.details).toEqual({ draft_slug: legacy.slug, draft_label: legacy.slug });
        expect(await stateOf([paid, legacy])).toEqual(before);
    });

    test("AC13, AB8: a legacy WO allocation and a Recommendation allocation never meet: 409 RECOMMENDATION_ALLOCATION_LOCKED", async () => {
        const supplier = await newSupplier();
        const [one, two] = [await newItem("a"), await newItem("b")];
        const [woLegacy, woRecommendation] = [await createWorkOrder(one.id, 1, YEAR), await createWorkOrder(two.id, 1, YEAR)];
        const tag = nextTag();
        const legacy = await seedDraft({ slug: `mgs-007-${tag}`, supplierId: supplier.id, lines: [{ item: one, name: "A", qty: 10, price: 100, allocations: [{ woId: woLegacy.id, qty: 10 }] }] });
        const recommendation = await seedDraft({ slug: `mgs-001-${tag}`, supplierId: supplier.id, lines: [{ item: two, name: "B", qty: 10, price: 100, allocations: [{ woId: woRecommendation.id, qty: 10, recommendation: "PRIORITY" }] }] });
        const before = await stateOf([legacy, recommendation]);

        await expect(runMerge([legacy, recommendation], recommendation)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_ALLOCATION_LOCKED" });

        expect(await stateOf([legacy, recommendation])).toEqual(before);
    });

    test("AC14, AB9: 60 and 45 lines of different items give RESULT_OVER_LIMIT with 105", async () => {
        const supplier = await newSupplier();
        const items: PoItemRef[] = [];
        for (let index = 0; index < 105; index += 1) items.push(await newItem(`i${index}`));
        const tag = nextTag();
        const lineOf = (item: PoItemRef, index: number): LineSpec => ({ item, name: `Item ${index}`, qty: 1, price: 1 });
        const big = await seedDraft({ slug: `mgs-big-${tag}`, supplierId: supplier.id, lines: items.slice(0, 60).map(lineOf) });
        const small = await seedDraft({ slug: `mgs-small-${tag}`, supplierId: supplier.id, lines: items.slice(60).map(lineOf) });
        const before = await stateOf([big, small]);

        const blockers = await blockersOf(runMerge([big, small], big));

        expect(blockers.map((blocker) => blocker.cause)).toEqual(["RESULT_OVER_LIMIT"]);
        expect(blockers[0]).toMatchObject({ owners: ["PURCHASE_STAFF"], action: "REDUCE_DRAFTS", details: { line_count: 105, limit: 100 } });
        expect(await stateOf([big, small])).toEqual(before);
    }, 120_000);
});

describe("BR19: the result passes the S4-1 rule of one active PO per item and month", () => {
    test("another active PO with a line of the same item refuses the merge with ONE_ACTIVE_PO_PER_MONTH and nothing changes", async () => {
        const supplier = await newSupplier();
        const otherSupplier = await newSupplier();
        const [one, two] = [await newItem("a"), await newItem("b")];
        const [woOne, woTwo] = [await createWorkOrder(one.id, 1, YEAR), await createWorkOrder(two.id, 1, YEAR)];
        const tag = nextTag();
        const main = await seedDraft({ slug: `mgs-19a-${tag}`, supplierId: supplier.id, lines: [{ item: one, name: "Item A", qty: 10, price: 100, allocations: [{ woId: woOne.id, qty: 10 }] }] });
        const other = await seedDraft({ slug: `mgs-19b-${tag}`, supplierId: supplier.id, lines: [{ item: two, name: "Item B", qty: 5, price: 100, allocations: [{ woId: woTwo.id, qty: 5 }] }] });
        // An ordered PO of another supplier holds a line of item A in the same month (source not MANUAL).
        await prisma.purchaseOrder.create({
            data: {
                slug: `mgs-19c-${tag}`, supplier_id: otherSupplier.id, source: "FORECAST_WORK_ORDER", status: "ORDERED", currency: "IDR", exchange_rate: 1, version: 1, po_date: new Date(Date.UTC(YEAR, 0, 1)),
                total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000, created_by: ACTOR, updated_by: ACTOR, ordered_by: ACTOR, ordered_at: new Date(),
                items: { create: [{
                    slug: `mgs-19c-${tag}-l1`, item_id: one.id, item_type: "RM", unit_id: one.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1, rm_code_snapshot: one.sku,
                    rm_name_snapshot: "Item A", rm_uom_snapshot: "KG", ordered_qty: 10, unit_price: 100,
                }] },
            },
        });
        const before = await stateOf([main, other]);

        const blockers = await blockersOf(runMerge([main, other], main));

        expect(blockers.map((blocker) => [blocker.cause, blocker.action])).toEqual([["ONE_ACTIVE_PO_PER_MONTH", "MOVE_MANUAL_LINES"]]);
        expect(blockers[0]).toMatchObject({ item_slugs: [], details: { message: expect.stringContaining("Item A") } });
        expect(Object.keys(blockers[0]!.details ?? {})).toEqual(["message"]);
        expect(await stateOf([main, other])).toEqual(before);
    });
});

describe("BR19: the result passes the PO date rule", () => {
    const seedPair = async (mainPoDate: Date) => {
        const supplier = await newSupplier();
        const [one, two] = [await newItem("a"), await newItem("b")];
        const [woOne, woTwo] = [await createWorkOrder(one.id, 1, YEAR), await createWorkOrder(two.id, 1, YEAR)];
        const tag = nextTag();
        const main = await seedDraft({ slug: `mgs-d1-${tag}`, supplierId: supplier.id, poDate: mainPoDate, lines: [{ item: one, name: "Item A", qty: 10, price: 100, allocations: [{ woId: woOne.id, qty: 10 }] }] });
        const other = await seedDraft({ slug: `mgs-d2-${tag}`, supplierId: supplier.id, poDate: mainPoDate, lines: [{ item: two, name: "Item B", qty: 5, price: 100, allocations: [{ woId: woTwo.id, qty: 5 }] }] });
        return { main, other };
    };

    test("a main draft whose po_date is outside the WO month of the merged lines is refused with a po_date field error and nothing changes", async () => {
        const { main, other } = await seedPair(new Date(Date.UTC(YEAR, 1, 10)));
        const before = await stateOf([main, other]);

        const error = await runMerge([main, other], main).then(() => null, (thrown: unknown) => thrown as { statusCode: number; message: string; details: Array<{ path: string[] }> });

        expect(error).toMatchObject({ statusCode: 422, message: expect.stringContaining("Tanggal PO harus di bulan WO") });
        expect(error!.details.map((row) => row.path)).toEqual([["po_date"]]);
        expect(await stateOf([main, other])).toEqual(before);
    });

    test("a main draft whose po_date is in the WO month of the merged lines merges", async () => {
        const { main, other } = await seedPair(new Date(Date.UTC(YEAR, 0, 15)));

        const result = await runMerge([main, other], main);

        expect(result.main).toMatchObject({ slug: main.slug, line_count: 2 });
    });
});

describe("AC15: the preview (BR9)", () => {
    test("shows the drafts, the RM count, the quantities, the total, Mixed Priority, and the WO ids, and writes nothing", async () => {
        const { main, second, third, woIds } = await seedAc10();
        const before = await stateOf([main, second, third]);

        const preview = await runPreview([main, second, third], main);

        expect(preview.blockers).toEqual([]);
        expect(preview.drafts.map((draft) => [draft.slug, draft.item_count, draft.total_amount, draft.priority_summary])).toEqual([
            [main.slug, 1, 1_500_000, "PRIORITY"], [second.slug, 1, 1_000_000, "NON_PRIORITY"], [third.slug, 1, 600_000, "NON_PRIORITY"],
        ]);
        expect(preview.result).not.toBeNull();
        const result = preview.result!;
        expect(result.lines.map((line) => [line.item_name, line.ordered_qty])).toEqual([["Botol", 1000], ["Tutup Botol", 2000], ["Label", 3000]]);
        expect(result.lines.flatMap((line) => line.work_order_ids)).toEqual(woIds);
        expect(result).toMatchObject({ total_amount: 3_100_000, supplier_payable_amount: 3_100_000, priority_summary: "MIXED" });
        expect(await stateOf([main, second, third])).toEqual(before);
    });

    test("AC32: the preview lists the ETA and discount differences before the confirmation", async () => {
        const { main, second } = await seedAc32();

        const preview = await runPreview([main, second], main);

        const fields = preview.differences.map((difference) => difference.field);
        expect(fields).toContain("expected_delivery_date");
        expect(fields).toContain("charges");
        const eta = preview.differences.find((difference) => difference.field === "expected_delivery_date")!;
        expect(eta).toEqual({ field: "expected_delivery_date", line_slug: null, values: [{ slug: main.slug, value: "2027-01-10" }, { slug: second.slug, value: "2027-01-20" }], result: "2027-01-10" });
        // ARC keys: `charges` is the sum of the charges minus the discounts; `payment_terms` is "<percent>% <date>" joined with "; ".
        const charges = preview.differences.find((difference) => difference.field === "charges")!;
        expect(charges).toMatchObject({ line_slug: null, values: [{ slug: main.slug, value: 100_000 }, { slug: second.slug, value: -50_000 }], result: 100_000 });
        const terms = preview.differences.find((difference) => difference.field === "payment_terms")!;
        expect(terms.values).toEqual([{ slug: main.slug, value: "30% 2027-02-10; 70% 2027-03-10" }, { slug: second.slug, value: "100% 2027-02-20" }]);
    });
});

async function seedAc32() {
    const supplier = await newSupplier();
    const [botol, tutup] = [await newItem("botol"), await newItem("tutup")];
    const tag = nextTag();
    const main = await seedDraft({
        slug: `mgs-ac32-1-${tag}`, supplierId: supplier.id, eta: "2027-01-10", lines: [{ item: botol, name: "Botol", qty: 1000, price: 1500 }],
        charges: [{ label: "Ongkir supplier", kind: "freight", amount: 100_000 }],
        terms: [{ percent: 30, due: "2027-02-10", amount: 480_000 }, { percent: 70, due: "2027-03-10", amount: 1_120_000 }],
    });
    const second = await seedDraft({
        slug: `mgs-ac32-2-${tag}`, supplierId: supplier.id, eta: "2027-01-20", lines: [{ item: tutup, name: "Tutup Botol", qty: 2000, price: 500 }],
        charges: [{ label: "Diskon", kind: "discount", amount: 50_000 }],
        terms: [{ percent: 100, due: "2027-02-20", amount: 950_000 }],
    });
    return { supplier, main, second };
}

describe("AC32: the header follows the main draft (BR8)", () => {
    test("ETA stays, only the charges of the main draft stay, the payable and the term amounts follow the new subtotal", async () => {
        const { main, second } = await seedAc32();

        await runMerge([main, second], main);

        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: main.poId }, include: { charges: true, payment_terms: { orderBy: { sort_order: "asc" } }, items: true } });
        expect(po.expected_delivery_date?.toISOString().slice(0, 10)).toBe("2027-01-10");
        expect(po.charges.map((charge) => [charge.label, charge.amount.toFixed(2)])).toEqual([["Ongkir supplier", "100000.00"]]);
        expect(po.subtotal_amount.toFixed(2)).toBe("2500000.00");
        expect(po.supplier_payable_amount.toFixed(2)).toBe("2600000.00");
        expect(po.payment_terms.map((term) => [term.percent_of_total.toFixed(2), term.due_date.toISOString().slice(0, 10), term.amount.toFixed(2)])).toEqual([
            ["30.00", "2027-02-10", "780000.00"], ["70.00", "2027-03-10", "1820000.00"],
        ]);
        expect(po.items).toHaveLength(2);
    });

    test("the history row records the changed term amounts", async () => {
        const { main, second } = await seedAc32();

        await runMerge([main, second], main);

        const row = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: main.poId, type: "DRAFT_MERGED" } });
        const after = row.after as { header?: { payment_terms?: Array<{ amount: string }> } };
        expect(after.header?.payment_terms?.map((term) => term.amount)).toEqual(["780000.00", "1820000.00"]);
    });
});

describe("AC34: drafts of two Recommendation periods merge (BR23)", () => {
    test("each line keeps its WO and its period; the preview lists both periods", async () => {
        const supplier = await newSupplier();
        const [botol, label] = [await newItem("botol30"), await newItem("label")];
        const [december, january] = [await createWorkOrder(botol.id, 12, YEAR), await createWorkOrder(label.id, 1, NEXT_YEAR)];
        const tag = nextTag();
        const main = await seedDraft({ slug: `mgs-060-${tag}`, supplierId: supplier.id, poDate: new Date(), lines: [{ item: botol, name: "Botol 30 ml", qty: 100, price: 10, allocations: [{ woId: december.id, qty: 100, recommendation: "NON_PRIORITY" }] }] });
        const second = await seedDraft({ slug: `mgs-061-${tag}`, supplierId: supplier.id, poDate: new Date(), lines: [{ item: label, name: "Label", qty: 50, price: 4, allocations: [{ woId: january.id, qty: 50, recommendation: "NON_PRIORITY" }] }] });

        const preview = await runPreview([main, second], main);
        await runMerge([main, second], main);

        expect(preview.result!.periods).toEqual([{ year: YEAR, month: 12 }, { year: NEXT_YEAR, month: 1 }]);
        const lines = await prisma.purchaseOrderItem.findMany({ where: { po_id: main.poId }, include: { allocations: { include: { work_order: true } } } });
        const periods = Object.fromEntries(lines.map((line) => [line.rm_name_snapshot, line.allocations.map((allocation) => [allocation.work_order.month, allocation.work_order.year])]));
        expect(periods).toEqual({ "Botol 30 ml": [[12, YEAR]], Label: [[1, NEXT_YEAR]] });
    });
});

describe("BR22: the same RM from different WOs never becomes one line", () => {
    test("AC35: WOs of two months give SAME_ITEM_OTHER_MONTH_WO with both months and both owners", async () => {
        const supplier = await newSupplier();
        const botol = await newItem("botol30");
        const [december, january] = [await createWorkOrder(botol.id, 12, YEAR), await createWorkOrder(botol.id, 1, NEXT_YEAR)];
        const tag = nextTag();
        const first = await seedDraft({ slug: `mgs-050-${tag}`, supplierId: supplier.id, lines: [{ item: botol, name: "Botol 30 ml", qty: 100, price: 10, allocations: [{ woId: december.id, qty: 100 }] }] });
        const second = await seedDraft({ slug: `mgs-051-${tag}`, supplierId: supplier.id, lines: [{ item: botol, name: "Botol 30 ml", qty: 50, price: 10, allocations: [{ woId: january.id, qty: 50 }] }] });
        const before = await stateOf([first, second]);

        const blockers = await blockersOf(runMerge([first, second], first));

        expect(blockers).toHaveLength(1);
        expect(blockers[0]).toMatchObject({
            cause: "SAME_ITEM_OTHER_MONTH_WO", owners: ["PURCHASE_STAFF", "PPIC"], action: "PPIC_REVISION", item_slugs: [first.lineSlugs[0]!, second.lineSlugs[0]!],
            details: { item_name: "Botol 30 ml", periods: [{ year: YEAR, month: 12 }, { year: NEXT_YEAR, month: 1 }] },
        });
        expect(await stateOf([first, second])).toEqual(before);
    });

    test("AC36: two WOs of one month give SAME_ITEM_OTHER_WO", async () => {
        const supplier = await newSupplier();
        const botol = await newItem("botol30");
        const [general, discontinue] = [await createWorkOrder(botol.id, 12, YEAR, "GENERAL"), await createWorkOrder(botol.id, 12, YEAR, "DISCONTINUE")];
        const tag = nextTag();
        const first = await seedDraft({ slug: `mgs-052-${tag}`, supplierId: supplier.id, lines: [{ item: botol, name: "Botol 30 ml", qty: 100, price: 10, allocations: [{ woId: general.id, qty: 100 }] }] });
        const second = await seedDraft({ slug: `mgs-053-${tag}`, supplierId: supplier.id, lines: [{ item: botol, name: "Botol 30 ml", qty: 50, price: 10, allocations: [{ woId: discontinue.id, qty: 50 }] }] });
        const before = await stateOf([first, second]);

        const blockers = await blockersOf(runMerge([first, second], first));

        expect(blockers).toHaveLength(1);
        expect(blockers[0]).toMatchObject({ cause: "SAME_ITEM_OTHER_WO", owners: ["PURCHASE_STAFF", "PPIC"], action: "SPLIT_PER_WO", item_slugs: [first.lineSlugs[0]!, second.lineSlugs[0]!],
            details: { item_name: "Botol 30 ml", work_order_ids: [general.id, discontinue.id] },
        });
        expect(await stateOf([first, second])).toEqual(before);
    });

    test("the preview of AC35 answers 200 with the same blocker and no result", async () => {
        const supplier = await newSupplier();
        const botol = await newItem("botol30");
        const [december, january] = [await createWorkOrder(botol.id, 12, YEAR), await createWorkOrder(botol.id, 1, NEXT_YEAR)];
        const tag = nextTag();
        const first = await seedDraft({ slug: `mgs-p50-${tag}`, supplierId: supplier.id, lines: [{ item: botol, name: "Botol 30 ml", qty: 100, price: 10, allocations: [{ woId: december.id, qty: 100 }] }] });
        const second = await seedDraft({ slug: `mgs-p51-${tag}`, supplierId: supplier.id, lines: [{ item: botol, name: "Botol 30 ml", qty: 50, price: 10, allocations: [{ woId: january.id, qty: 50 }] }] });

        const preview = await runPreview([first, second], first);

        expect(preview.blockers.map((blocker) => blocker.cause)).toEqual(["SAME_ITEM_OTHER_MONTH_WO"]);
        expect(preview.result).toBeNull();
    });
});

describe("AC37: a manual line joins a WO line of the same RM (BR24)", () => {
    async function seedAc37() {
        const supplier = await newSupplier();
        const botol = await newItem("botol30");
        const wo = await createWorkOrder(botol.id, 1, YEAR);
        const tag = nextTag();
        const manual = await seedDraft({ slug: `mgs-054-${tag}`, supplierId: supplier.id, lines: [{ item: botol, name: "Botol 30 ml", qty: 500, price: 1500, manualQty: 500, manualPriority: "PRIORITY" }] });
        const main = await seedDraft({ slug: `mgs-055-${tag}`, supplierId: supplier.id, lines: [{ item: botol, name: "Botol 30 ml", qty: 10_000, price: 1450, allocations: [{ woId: wo.id, qty: 10_000, recommendation: "NON_PRIORITY" }] }] });
        return { manual, main, woId: wo.id };
    }

    test("one line of 10,500 with allocation 10,000 and manual 500 at the price of the main draft, NON_PRIORITY", async () => {
        const { manual, main, woId } = await seedAc37();
        const sumsBefore = await workOrderSums([woId]);

        const result = await runMerge([manual, main], main);

        expect(result.main.line_count).toBe(1);
        const lines = await prisma.purchaseOrderItem.findMany({ where: { po_id: main.poId }, include: { allocations: true } });
        expect(lines).toHaveLength(1);
        const line = lines[0]!;
        expect(line.slug).toBe(main.lineSlugs[0]!);
        expect([line.ordered_qty.toFixed(2), line.manual_qty.toFixed(2), line.unit_price.toFixed(4), line.line_total?.toFixed(2)]).toEqual(["10500.00", "500.00", "1450.0000", "15225000.00"]);
        expect(line.allocations.map((allocation) => [allocation.work_order_id, allocation.allocated_qty.toFixed(2), allocation.work_order_priority])).toEqual([[woId, "10000.00", "NON_PRIORITY"]]);
        expect(await workOrderSums([woId])).toEqual(sumsBefore);
        const read = await detail(main.slug, SYSTEM_ACTOR);
        expect(read.priority_summary).toBe("NON_PRIORITY");
        // PU1 BR6: the manual quantity needs a note at submit, so the gate lists the missing note of this line.
        expect(read.blockers?.find((blocker) => blocker.cause === "WO_QTY_NOTE_MISSING")?.item_slugs).toContain(line.slug);
    });

    test("the preview lists the price and Priority differences of the joined line", async () => {
        const { manual, main } = await seedAc37();

        const preview = await runPreview([manual, main], main);

        const price = preview.differences.find((difference) => difference.field === "unit_price");
        const priority = preview.differences.find((difference) => difference.field === "manual_priority");
        expect(price).toMatchObject({ line_slug: main.lineSlugs[0], values: [{ slug: manual.slug, value: 1500 }, { slug: main.slug, value: 1450 }], result: 1450 });
        // ARC keys: `manual_priority` is the stored manual Priority of each line; the line of a WO reads its allocation snapshot instead.
        expect(priority).toMatchObject({ line_slug: main.lineSlugs[0], values: [{ slug: manual.slug, value: "PRIORITY" }, { slug: main.slug, value: null }], result: null });
        expect(preview.result!.lines).toHaveLength(1);
        expect(preview.result!.lines[0]).toMatchObject({ ordered_qty: 10_500, allocated_qty: 10_000, manual_qty: 500, priority: "NON_PRIORITY" });
    });
});

describe("BR24: two manual lines of one RM", () => {
    test("add their quantities and keep the price of the main draft", async () => {
        const supplier = await newSupplier();
        const item = await newItem("kemasan");
        const tag = nextTag();
        const first = await seedDraft({ slug: `mgs-m1-${tag}`, supplierId: supplier.id, lines: [{ item, name: "Kemasan", qty: 10, price: 100, manualQty: 10 }] });
        const second = await seedDraft({ slug: `mgs-m2-${tag}`, supplierId: supplier.id, lines: [{ item, name: "Kemasan", qty: 5, price: 90, manualQty: 5 }] });

        const result = await runMerge([first, second], second);

        expect(result.main).toMatchObject({ slug: second.slug, line_count: 1 });
        const lines = await prisma.purchaseOrderItem.findMany({ where: { po_id: second.poId } });
        expect(lines.map((line) => [line.slug, line.ordered_qty.toFixed(2), line.manual_qty.toFixed(2), line.unit_price.toFixed(4)])).toEqual([[second.lineSlugs[0]!, "15.00", "15.00", "90.0000"]]);
    });
});

describe("BR8: a line without a twin moves to the main draft with its slug", () => {
    test("when the main draft has no line of that RM, the line of the other draft keeps its slug and price", async () => {
        const supplier = await newSupplier();
        const [one, two] = [await newItem("a"), await newItem("b")];
        const tag = nextTag();
        const main = await seedDraft({ slug: `mgs-mv1-${tag}`, supplierId: supplier.id, lines: [{ item: one, name: "A", qty: 10, price: 100 }] });
        const other = await seedDraft({ slug: `mgs-mv2-${tag}`, supplierId: supplier.id, lines: [{ item: two, name: "B", qty: 4, price: 25 }] });

        await runMerge([main, other], main);

        const moved = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { slug: other.lineSlugs[0]! } });
        expect([moved.po_id, moved.ordered_qty.toFixed(2), moved.unit_price.toFixed(4)]).toEqual([main.poId, "4.00", "25.0000"]);
    });
});

describe("AB4, S05: a draft outside the write categories of the actor answers 404 (T30 follow-up)", () => {
    const LOCAL_ONLY: RequestUser = { id: "local-buyer", role: "staff", perms: ["purchase:po:local:write"], email: ACTOR, is_system: false };

    async function seedOneLocalOneImport() {
        const local = await newSupplier();
        const imported = await newSupplier();
        await prisma.supplier.update({ where: { id: imported.id }, data: { source: "IMPORT" } });
        const tag = nextTag();
        const main = await seedDraft({ slug: `mgs-sc1-${tag}`, supplierId: local.id, lines: [{ item: await newItem("a"), name: "A", qty: 10, price: 100 }] });
        const other = await seedDraft({ slug: `mgs-sc2-${tag}`, supplierId: imported.id, lines: [{ item: await newItem("b"), name: "B", qty: 4, price: 25 }] });
        return { main, other };
    }

    test("the merge answers NotFoundError for the other category and writes nothing, not even the idempotency row", async () => {
        const { main, other } = await seedOneLocalOneImport();
        const before = await stateOf([main, other]);

        const error = await mergeDrafts(request([main, other], main), LOCAL_ONLY, ACTOR).then(() => null, (thrown: unknown) => thrown);

        expect(error).toMatchObject({ statusCode: 404, message: "Purchase Order tidak ditemukan" });
        expect(await stateOf([main, other])).toEqual(before);
    });

    test("BR18, S11: a replay after the actor lost the category scope returns the stored result; a new key still answers 404", async () => {
        const BOTH: RequestUser = { id: "both-buyer", role: "staff", perms: ["purchase:po:local:write", "purchase:po:import:write"], email: ACTOR, is_system: false };
        const imported = await newSupplier();
        await prisma.supplier.update({ where: { id: imported.id }, data: { source: "IMPORT" } });
        const tag = nextTag();
        const main = await seedDraft({ slug: `mgs-rp1-${tag}`, supplierId: imported.id, lines: [{ item: await newItem("a"), name: "A", qty: 10, price: 100 }] });
        const other = await seedDraft({ slug: `mgs-rp2-${tag}`, supplierId: imported.id, lines: [{ item: await newItem("b"), name: "B", qty: 4, price: 25 }] });
        const body = request([main, other], main);
        const first = await mergeDrafts(body, BOTH, ACTOR);
        const LOCAL_LOST: RequestUser = { ...BOTH, perms: ["purchase:po:local:write"] };

        const replay = await mergeDrafts(body, LOCAL_LOST, ACTOR);
        const fresh = await mergeDrafts({ ...request([main], main), idempotency_key: crypto.randomUUID() }, LOCAL_LOST, ACTOR).then(() => null, (thrown: unknown) => thrown);

        expect(first.replayed).toBe(false);
        expect(replay).toEqual({ ...first, replayed: true });
        expect(fresh).toMatchObject({ statusCode: 404 });
    });

    test("the preview answers the same NotFoundError", async () => {
        const { main, other } = await seedOneLocalOneImport();
        const { drafts, main_slug } = request([main, other], main);

        const error = await previewMerge({ drafts, main_slug }, LOCAL_ONLY).then(() => null, (thrown: unknown) => thrown);

        expect(error).toMatchObject({ statusCode: 404, message: "Purchase Order tidak ditemukan" });
    });
});
