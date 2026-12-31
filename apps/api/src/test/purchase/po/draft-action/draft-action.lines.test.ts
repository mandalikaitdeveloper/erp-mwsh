import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import {
    divideLine,
    joinLines,
    moveLine,
    pickJoinWinner,
    planDivide,
    planJoin,
    planPartMove,
    recomputeDraft,
    writeLineJoins,
    writePartMoves,
    type PlanAllocation,
    type PlanLine,
} from "../../../../modules/application/purchase/po/draft-action/draft-action.lines.shared.js";
import { calculatePurchaseOrderPaymentTerms, calculatePurchaseOrderTotals } from "../../../../modules/application/purchase/internal/purchase-order.shared.js";
import { poItemFixture } from "../po-item.fixture.js";

// T11 (be-basis, N5, BR12, BR14, BR24, D5): the line effects of a PU2 draft action: move a line with its allocations, join two
// lines, divide a line, and recompute the totals, the supplier payable, and the term amounts of a draft.
// The planners are pure; the writers run on the real test database inside one transaction.

const PREFIX = "DAX-";
const ACTOR = "draft-action-lines@test.local";
const SIGNER = "draft-action-lines-signer@test.local";
const fixture = poItemFixture(PREFIX);
const D = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);
// The Work Orders of this file sit in 2073, far from the periods of the other files.
const YEAR = 2073;

async function cleanup(): Promise<void> {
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

const inTransaction = <T>(work: (tx: Prisma.TransactionClient) => Promise<T>) => prisma.$transaction(work, { timeout: 30_000, maxWait: 10_000 });

let signOffMonth = 0;
/** An APPROVER sign-off row (ended, so the unit keys of other rows stay free). Each call uses its own month. */
async function createSignOff(): Promise<string> {
    signOffMonth = (signOffMonth % 12) + 1;
    const row = await prisma.recommendationSignOff.create({
        data: {
            scope: "RM_GROUP", planning_group: "FFO", month: signOffMonth, year: YEAR, fingerprint: "f".repeat(64), signer_account_id: "dax-signer",
            signer_email: SIGNER, signer_name: "DAX signer", role: "APPROVER", ended_at: new Date(), ended_by: SIGNER, end_reason: "REVOKED",
        },
    });
    return row.id;
}

let woMonth = 0;
async function createWorkOrder(itemId: string): Promise<number> {
    woMonth = (woMonth % 12) + 1;
    const wo = await prisma.rMWorkOrder.create({
        data: { item_id: itemId, item_type: "RM", month: woMonth, year: YEAR, quantity: 1_000_000, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    });
    return wo.id;
}

const CATEGORY_SLUG = `${PREFIX}category`.toLowerCase();
/** A supplier-billed charge category of this file; `cleanup` removes it after the POs. */
const chargeCategory = () => prisma.purchaseChargeCategory.upsert({
    where: { slug: CATEGORY_SLUG }, update: {},
    create: { slug: CATEGORY_SLUG, name: `${PREFIX}Category`, treatment: "PERIOD_EXPENSE", billed_by: "SUPPLIER" },
});

type AllocationSeed ={ woId: number; qty: number; signOffId?: string; priority?: "PRIORITY" | "NON_PRIORITY"; createdAt?: Date };
type LineSeed = { itemId: string; unitId: number; ordered: number; manual?: number; reason?: string | null; price?: number; notes?: string | null; manualPriority?: "PRIORITY" | "NON_PRIORITY" | null; ratio?: [number, number]; allocations?: AllocationSeed[] };
type Ids = { poId: string; slug: string; lines: Array<{ id: string; slug: string; allocationIds: string[] }> };

async function seedDraft(supplierId: number, lines: LineSeed[], extra: { currency?: "IDR" | "USD"; rate?: number; terms?: Array<[number, string]>; percentCharge?: number } = {}): Promise<Ids> {
    const tag = crypto.randomUUID().slice(0, 8);
    const category = extra.percentCharge === undefined ? null : await chargeCategory();
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplierId, source: "MANUAL", status: "DRAFT", currency: extra.currency ?? "IDR", exchange_rate: extra.rate ?? 1,
            version: 1, po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
        },
    });
    const made: Ids["lines"] = [];
    for (const [index, line] of lines.entries()) {
        const item = await prisma.item.findUniqueOrThrow({ where: { id: line.itemId }, select: { sku: true, name: true } });
        const row = await prisma.purchaseOrderItem.create({
            data: {
                slug: `${PREFIX}line-${tag}-${index}`.toLowerCase(), po_id: po.id, item_id: line.itemId, item_type: "RM", unit_id: line.unitId,
                item_unit_ratio_n: line.ratio?.[0] ?? 1, item_unit_ratio_d: line.ratio?.[1] ?? 1, rm_code_snapshot: item.sku, rm_name_snapshot: item.name, rm_uom_snapshot: "KG",
                ordered_qty: line.ordered, manual_qty: line.manual ?? 0, manual_reason: line.reason ?? null, manual_priority: line.manualPriority ?? null,
                unit_price: line.price ?? 1000, notes: line.notes ?? null,
            },
        });
        const allocationIds: string[] = [];
        for (const allocation of line.allocations ?? []) {
            const created = await prisma.pOWorkOrderAllocation.create({
                data: {
                    work_order_id: allocation.woId, po_item_id: row.id, allocated_qty: allocation.qty, created_by: ACTOR, created_at: allocation.createdAt,
                    ...(allocation.signOffId ? { recommendation_sign_off_id: allocation.signOffId, work_order_priority: allocation.priority ?? "NON_PRIORITY" } : {}),
                },
            });
            allocationIds.push(created.id);
        }
        made.push({ id: row.id, slug: row.slug, allocationIds });
    }
    if (extra.percentCharge !== undefined && category) {
        await prisma.purchaseOrderCharge.create({
            data: { slug: `${PREFIX}chg-${tag}`.toLowerCase(), po_id: po.id, label: "Biaya", charge_type: "PERCENT", percent_value: extra.percentCharge, amount: 0, amount_idr: 0, sort_order: 0, category_id: category.id, treatment: category.treatment, billed_by: category.billed_by },
        });
    }
    for (const [index, [percent, due]] of (extra.terms ?? []).entries()) {
        await prisma.purchaseOrderPaymentTerm.create({
            data: { slug: `${PREFIX}term-${tag}-${index}`.toLowerCase(), po_id: po.id, percent_of_total: percent, due_date: new Date(due), amount: 0, amount_idr: 0, sort_order: index },
        });
    }
    return { poId: po.id, slug: po.slug, lines: made };
}

async function plan(lineId: string): Promise<PlanLine> {
    const row = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: lineId }, include: { allocations: true } });
    return {
        id: row.id, slug: row.slug, ordered_qty: row.ordered_qty, cancelled_qty: row.cancelled_qty, manual_qty: row.manual_qty, manual_reason: row.manual_reason,
        manual_priority: row.manual_priority, unit_price: row.unit_price, notes: row.notes, allocations: row.allocations,
    };
}

async function setup() {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplier = await fixture.createSupplier(tag);
    const item = await fixture.createItem(`${PREFIX}${tag}`);
    return { tag, supplier, item, itemId: item.id, unitId: item.unitId, wo: () => createWorkOrder(item.id) };
}

const allocation = (overrides: Partial<PlanAllocation>): PlanAllocation => ({
    id: crypto.randomUUID(), work_order_id: 1, allocated_qty: D(0), cancelled_qty: D(0), cancelled_line_qty: D(0), recommendation_sign_off_id: null,
    work_order_priority: null, created_at: new Date("2026-01-01T00:00:00Z"), created_by: ACTOR, updated_by: null, ...overrides,
});
const line = (overrides: Partial<PlanLine>): PlanLine => ({
    id: crypto.randomUUID(), slug: "line", ordered_qty: D(0), cancelled_qty: D(0), manual_qty: D(0), manual_reason: null, manual_priority: null,
    unit_price: D(1000), notes: null, allocations: [], ...overrides,
});

describe("pickJoinWinner (BR24)", () => {
    test("takes the line of the main draft first, then the WO line, then the first selected line", () => {
        const manualMain = line({ slug: "main", ordered_qty: D(5) });
        const wo = line({ slug: "wo", ordered_qty: D(5), allocations: [allocation({ allocated_qty: D(5) })] });
        const manualOther = line({ slug: "other", ordered_qty: D(5) });

        expect(pickJoinWinner([{ line: wo, inMainDraft: false }, { line: manualMain, inMainDraft: true }]).slug).toBe("main");
        expect(pickJoinWinner([{ line: manualOther, inMainDraft: false }, { line: wo, inMainDraft: false }]).slug).toBe("wo");
        expect(pickJoinWinner([{ line: manualOther, inMainDraft: false }, { line: manualMain, inMainDraft: false }]).slug).toBe("other");
    });
});

describe("planJoin (BR24, D5)", () => {
    test("manual + manual adds the quantities and takes the price, note, and Priority of the winner", () => {
        const winner = line({ slug: "a", ordered_qty: D(10), unit_price: D(900), notes: "winner note", manual_priority: "PRIORITY", manual_qty: D(10), manual_reason: "MOQ" });
        const other = line({ slug: "b", ordered_qty: D(4), unit_price: D(1100), notes: "other note", manual_priority: "NON_PRIORITY", manual_qty: D(4), manual_reason: "stok" });

        const result = planJoin(winner, other);

        expect(result.ordered_qty.toFixed(2)).toBe("14.00");
        expect(result.manual_qty.toFixed(2)).toBe("14.00");
        expect(result.manual_reason).toBe("MOQ");
        expect(result.manual_priority).toBe("PRIORITY");
        expect(result.allocationWrites).toEqual([]);
    });

    test("manual + WO puts the manual quantity on the WO line, and the WO line keeps its allocations (BR24)", () => {
        const manual = line({ slug: "m", ordered_qty: D(3), manual_qty: D(3), manual_reason: "tambahan", manual_priority: "PRIORITY" });
        const woAllocation = allocation({ work_order_id: 7, allocated_qty: D(10), recommendation_sign_off_id: "so-1", work_order_priority: "PRIORITY" });
        const wo = line({ slug: "w", ordered_qty: D(10), allocations: [woAllocation] });

        const result = planJoin(manual, wo);

        expect(result.ordered_qty.toFixed(2)).toBe("13.00");
        expect(result.manual_qty.toFixed(2)).toBe("3.00");
        expect(result.manual_reason).toBe("tambahan");
        expect(result.manual_priority).toBeNull();
        expect(result.allocationWrites.map((write) => ({ id: write.id, allocated: write.allocated_qty.toFixed(2) }))).toEqual([{ id: woAllocation.id, allocated: "10.00" }]);
    });

    test("two parts of one WO with equal sign-off and Priority join into one row (D5)", () => {
        const first = allocation({ work_order_id: 7, allocated_qty: D(6), recommendation_sign_off_id: "so-1", work_order_priority: "PRIORITY" });
        const second = allocation({ work_order_id: 7, allocated_qty: D(4), recommendation_sign_off_id: "so-1", work_order_priority: "PRIORITY" });
        const result = planJoin(
            line({ slug: "a", ordered_qty: D(6), allocations: [first] }),
            line({ slug: "b", ordered_qty: D(4), allocations: [second] }),
        );

        expect(result.allocationWrites).toHaveLength(1);
        expect(result.allocationWrites[0]).toMatchObject({ id: first.id });
        expect(result.allocationWrites[0]!.allocated_qty.toFixed(2)).toBe("10.00");
        expect(result.deleteAllocationIds).toEqual([second.id]);
    });

    test("two parts of one WO with another sign-off or Priority refuse with SAME_ITEM_OTHER_WO (D5)", () => {
        const base = { work_order_id: 7, allocated_qty: D(5), recommendation_sign_off_id: "so-1", work_order_priority: "PRIORITY" as const };
        const priorityDiffers = () => planJoin(
            line({ slug: "a", allocations: [allocation(base)] }),
            line({ slug: "b", allocations: [allocation({ ...base, work_order_priority: "NON_PRIORITY" })] }),
        );
        const signOffDiffers = () => planJoin(
            line({ slug: "a", allocations: [allocation(base)] }),
            line({ slug: "b", allocations: [allocation({ ...base, recommendation_sign_off_id: "so-2" })] }),
        );

        for (const refused of [priorityDiffers, signOffDiffers]) {
            expect(refused).toThrow(expect.objectContaining({
                statusCode: 422, code: "PO_ACTION_BLOCKED",
                details: { blockers: [expect.objectContaining({ cause: "SAME_ITEM_OTHER_WO", owners: ["PURCHASE_STAFF", "PPIC"], action: "SPLIT_PER_WO", item_slugs: ["a"] })] },
            }));
        }
    });

    test("a legacy WO that meets a Recommendation allocation refuses with 409 RECOMMENDATION_ALLOCATION_LOCKED", () => {
        const recommendation = { work_order_id: 7, allocated_qty: D(5), recommendation_sign_off_id: "so-1", work_order_priority: "PRIORITY" as const };
        const mixedResult = () => planJoin(
            line({ slug: "a", allocations: [allocation(recommendation)] }),
            line({ slug: "b", allocations: [allocation({ work_order_id: 8, allocated_qty: D(3) })] }),
        );
        const twinWithoutSignOff = () => planJoin(
            line({ slug: "a", allocations: [allocation(recommendation)] }),
            line({ slug: "b", allocations: [allocation({ work_order_id: 7, allocated_qty: D(3) })] }),
        );
        const twinWithoutSignOffReversed = () => planJoin(
            line({ slug: "a", allocations: [allocation({ work_order_id: 7, allocated_qty: D(3) })] }),
            line({ slug: "b", allocations: [allocation(recommendation)] }),
        );

        for (const refused of [mixedResult, twinWithoutSignOff, twinWithoutSignOffReversed]) {
            expect(refused).toThrow(expect.objectContaining({ statusCode: 409, code: "RECOMMENDATION_ALLOCATION_LOCKED" }));
        }
    });

    test("two Recommendation allocations of different WOs refuse with SAME_ITEM_OTHER_WO (D5)", () => {
        const refused = () => planJoin(
            line({ slug: "a", allocations: [allocation({ work_order_id: 7, allocated_qty: D(5), recommendation_sign_off_id: "so-1", work_order_priority: "PRIORITY" })] }),
            line({ slug: "b", allocations: [allocation({ work_order_id: 8, allocated_qty: D(5), recommendation_sign_off_id: "so-2", work_order_priority: "PRIORITY" })] }),
        );

        expect(refused).toThrow(expect.objectContaining({ statusCode: 422, code: "PO_ACTION_BLOCKED" }));
    });

    test("allocations of other WOs move to the winner line unchanged", () => {
        const first = allocation({ work_order_id: 7, allocated_qty: D(6) });
        const second = allocation({ work_order_id: 8, allocated_qty: D(4) });
        const result = planJoin(line({ slug: "a", allocations: [first] }), line({ slug: "b", allocations: [second] }));

        expect(result.allocationWrites.map((write) => write.id).sort()).toEqual([first.id, second.id].sort());
        expect(result.deleteAllocationIds).toEqual([]);
    });
});

describe("planDivide (BR14, AC23)", () => {
    test("AC23: allocation 10,000 + manual 2,000 split into 7,000 and 5,000 gives 7,000 allocated, then 3,000 allocated + 2,000 manual with the note", () => {
        const source = allocation({ work_order_id: 7, allocated_qty: D(10000), recommendation_sign_off_id: "so-1", work_order_priority: "PRIORITY" });
        const parts = planDivide(line({ ordered_qty: D(12000), manual_qty: D(2000), manual_reason: "MOQ", allocations: [source] }), null, [D(7000), D(5000)]);

        expect(parts).toHaveLength(2);
        expect(parts[0]).toMatchObject({ manual_reason: null });
        expect(parts[0]!.ordered_qty.toFixed(2)).toBe("7000.00");
        expect(parts[0]!.manual_qty.toFixed(2)).toBe("0.00");
        expect(parts[0]!.allocations.map((piece) => [piece.source_id, piece.allocated_qty.toFixed(2)])).toEqual([[source.id, "7000.00"]]);
        expect(parts[1]!.ordered_qty.toFixed(2)).toBe("5000.00");
        expect(parts[1]!.manual_qty.toFixed(2)).toBe("2000.00");
        expect(parts[1]!.manual_reason).toBe("MOQ");
        expect(parts[1]!.allocations.map((piece) => [piece.source_id, piece.allocated_qty.toFixed(2), piece.recommendation_sign_off_id, piece.work_order_priority])).toEqual([[source.id, "3000.00", "so-1", "PRIORITY"]]);
    });

    test("the manual quantity goes to the last parts: three parts with 2 manual give the last part 2 and none to the first", () => {
        const source = allocation({ work_order_id: 7, allocated_qty: D(10) });
        const parts = planDivide(line({ ordered_qty: D(12), manual_qty: D(2), manual_reason: "MOQ", allocations: [source] }), null, [D(5), D(5), D(2)]);

        expect(parts.map((part) => part.manual_qty.toFixed(2))).toEqual(["0.00", "0.00", "2.00"]);
        expect(parts.map((part) => part.manual_reason)).toEqual([null, null, "MOQ"]);
        expect(parts.map((part) => part.allocations.map((piece) => piece.allocated_qty.toFixed(2)))).toEqual([["5.00"], ["5.00"], []]);
    });

    test("a line with several allocations divides them in creation order", () => {
        const second = allocation({ work_order_id: 8, allocated_qty: D(4), created_at: new Date("2026-02-01T00:00:00Z") });
        const first = allocation({ work_order_id: 7, allocated_qty: D(6), created_at: new Date("2026-01-01T00:00:00Z") });
        // The array order is opposite to the creation order (L481).
        const parts = planDivide(line({ ordered_qty: D(10), allocations: [second, first] }), null, [D(7), D(3)]);

        expect(parts[0]!.allocations.map((piece) => [piece.work_order_id, piece.allocated_qty.toFixed(2)])).toEqual([[7, "6.00"], [8, "1.00"]]);
        expect(parts[1]!.allocations.map((piece) => [piece.work_order_id, piece.allocated_qty.toFixed(2)])).toEqual([[8, "3.00"]]);
    });

    test("an item-unit ratio of 2 divides in the line unit and keeps the allocation in the item unit", () => {
        // 10 line units = 20 item units: 3 line units manual (6 item units) + 14 item units allocated (7 line units).
        const source = allocation({ work_order_id: 7, allocated_qty: D(14) });
        const parts = planDivide(line({ ordered_qty: D(10), manual_qty: D(3), manual_reason: "MOQ", allocations: [source] }), { n: 2, d: 1 }, [D(4), D(6)]);

        expect(parts[0]!.allocations.map((piece) => piece.allocated_qty.toFixed(2))).toEqual(["8.00"]);
        expect(parts[0]!.manual_qty.toFixed(2)).toBe("0.00");
        expect(parts[1]!.allocations.map((piece) => piece.allocated_qty.toFixed(2))).toEqual(["6.00"]);
        expect(parts[1]!.manual_qty.toFixed(2)).toBe("3.00");
    });

    test("parts that do not add up to the line quantity refuse with QUANTITY_MISMATCH", () => {
        const source = allocation({ work_order_id: 7, allocated_qty: D(10) });
        expect(() => planDivide(line({ ordered_qty: D(10), allocations: [source] }), null, [D(6), D(3)])).toThrow(expect.objectContaining({
            statusCode: 422, code: "PO_ACTION_BLOCKED", details: { blockers: [expect.objectContaining({ cause: "QUANTITY_MISMATCH" })] },
        }));
    });
});

describe("moveLine (N5)", () => {
    test("a moved line keeps its slug, quantity, manual quantity, manual reason, notes, and allocations with sign-off and Priority", async () => {
        const { supplier, itemId, unitId, wo } = await setup();
        const signOffId = await createSignOff();
        const woId = await wo();
        const origin = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 12, manual: 2, reason: "MOQ", notes: "catatan", price: 2500, allocations: [{ woId, qty: 10, signOffId, priority: "PRIORITY" }] }]);
        const target = await seedDraft(supplier.id, []);
        const before = await plan(origin.lines[0]!.id);

        await inTransaction((tx) => moveLine(tx, { lineId: origin.lines[0]!.id, toPoId: target.poId }));

        const moved = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: origin.lines[0]!.id }, include: { allocations: true } });
        expect(moved.po_id).toBe(target.poId);
        expect(moved.slug).toBe(before.slug);
        expect(moved.ordered_qty.toFixed(2)).toBe("12.00");
        expect(moved.manual_qty.toFixed(2)).toBe("2.00");
        expect(moved.manual_reason).toBe("MOQ");
        expect(moved.notes).toBe("catatan");
        expect(moved.unit_price.toFixed(4)).toBe("2500.0000");
        expect(moved.allocations).toHaveLength(1);
        expect(moved.allocations[0]).toMatchObject({ id: origin.lines[0]!.allocationIds[0], work_order_id: woId, recommendation_sign_off_id: signOffId, work_order_priority: "PRIORITY" });
        expect(moved.allocations[0]!.allocated_qty.toFixed(2)).toBe("10.00");
    });

    test("a line that is not in a draft cannot move, and a missing line answers 404", async () => {
        await expect(inTransaction((tx) => moveLine(tx, { lineId: crypto.randomUUID(), toPoId: crypto.randomUUID() }))).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("writeLineJoins (BR24, D5; one batch for many joins)", () => {
    test("two joins in one call add the quantities on both winners, move the allocation of a WO line, and delete both other lines", async () => {
        const { supplier, itemId, unitId, wo } = await setup();
        const second = await fixture.createItem(`${PREFIX}${crypto.randomUUID().slice(0, 8)}`);
        const signOffId = await createSignOff();
        const woId = await wo();
        const main = await seedDraft(supplier.id, [
            { itemId, unitId, ordered: 3, manual: 3, reason: "tambahan" },
            { itemId: second.id, unitId: second.unitId, ordered: 5, manual: 5, reason: "MOQ" },
        ]);
        const other = await seedDraft(supplier.id, [
            { itemId, unitId, ordered: 10, allocations: [{ woId, qty: 10, signOffId, priority: "PRIORITY" }] },
            { itemId: second.id, unitId: second.unitId, ordered: 2, manual: 2, reason: "stok" },
        ]);
        const pairs = await Promise.all(main.lines.map(async (winner, index) => ({
            winnerId: winner.id, otherId: other.lines[index]!.id, plan: planJoin(await plan(winner.id), await plan(other.lines[index]!.id)),
        })));

        await inTransaction((tx) => writeLineJoins(tx, pairs, ACTOR));

        const winners = await prisma.purchaseOrderItem.findMany({ where: { id: { in: main.lines.map((row) => row.id) } }, include: { allocations: true } });
        const byId = new Map(winners.map((row) => [row.id, row] as const));
        expect(byId.get(main.lines[0]!.id)!.ordered_qty.toFixed(2)).toBe("13.00");
        expect(byId.get(main.lines[0]!.id)!.manual_qty.toFixed(2)).toBe("3.00");
        expect(byId.get(main.lines[0]!.id)!.allocations.map((row) => [row.allocated_qty.toFixed(2), row.recommendation_sign_off_id, row.work_order_priority, row.updated_by])).toEqual([["10.00", signOffId, "PRIORITY", ACTOR]]);
        expect(byId.get(main.lines[1]!.id)!.ordered_qty.toFixed(2)).toBe("7.00");
        expect(byId.get(main.lines[1]!.id)!.manual_qty.toFixed(2)).toBe("7.00");
        expect(await prisma.purchaseOrderItem.count({ where: { id: { in: other.lines.map((row) => row.id) } } })).toBe(0);
    });

    test("an empty list writes nothing", async () => {
        await expect(inTransaction((tx) => writeLineJoins(tx, [], ACTOR))).resolves.toBeUndefined();
    });
});

describe("joinLines (BR24, D5)", () => {
    test("manual + manual adds the quantities on the winner line and deletes the other line", async () => {
        const { supplier, itemId, unitId } = await setup();
        const main = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 10, manual: 10, reason: "MOQ", price: 900, notes: "utama", manualPriority: "PRIORITY" }]);
        const other = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 4, manual: 4, reason: "stok", price: 1100, notes: "lain", manualPriority: "NON_PRIORITY" }]);

        await inTransaction((tx) => joinLines(tx, { winnerId: main.lines[0]!.id, otherId: other.lines[0]!.id, actorEmail: ACTOR }));

        const joined = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: main.lines[0]!.id } });
        expect(joined.ordered_qty.toFixed(2)).toBe("14.00");
        expect(joined.manual_qty.toFixed(2)).toBe("14.00");
        expect(joined.unit_price.toFixed(4)).toBe("900.0000");
        expect(joined.notes).toBe("utama");
        expect(joined.manual_priority).toBe("PRIORITY");
        expect(await prisma.purchaseOrderItem.count({ where: { id: other.lines[0]!.id } })).toBe(0);
    });

    test("manual + WO keeps the WO allocation with its sign-off and Priority and writes the manual quantity on the line", async () => {
        const { supplier, itemId, unitId, wo } = await setup();
        const signOffId = await createSignOff();
        const woId = await wo();
        const main = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 3, manual: 3, reason: "tambahan" }]);
        const other = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 10, allocations: [{ woId, qty: 10, signOffId, priority: "PRIORITY" }] }]);

        await inTransaction((tx) => joinLines(tx, { winnerId: main.lines[0]!.id, otherId: other.lines[0]!.id, actorEmail: ACTOR }));

        const joined = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: main.lines[0]!.id }, include: { allocations: true } });
        expect(joined.ordered_qty.toFixed(2)).toBe("13.00");
        expect(joined.manual_qty.toFixed(2)).toBe("3.00");
        expect(joined.manual_reason).toBe("tambahan");
        expect(joined.allocations.map((row) => [row.id, row.recommendation_sign_off_id, row.work_order_priority, row.allocated_qty.toFixed(2)]))
            .toEqual([[other.lines[0]!.allocationIds[0]!, signOffId, "PRIORITY", "10.00"]]);
    });

    test("two parts of one WO join into one allocation row and keep the WO total (D5, BR12)", async () => {
        const { supplier, itemId, unitId, wo } = await setup();
        const signOffId = await createSignOff();
        const woId = await wo();
        const main = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 6, allocations: [{ woId, qty: 6, signOffId, priority: "PRIORITY" }] }]);
        const other = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 4, allocations: [{ woId, qty: 4, signOffId, priority: "PRIORITY" }] }]);

        await inTransaction((tx) => joinLines(tx, { winnerId: main.lines[0]!.id, otherId: other.lines[0]!.id, actorEmail: ACTOR }));

        const rows = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: woId } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ id: main.lines[0]!.allocationIds[0], po_item_id: main.lines[0]!.id, recommendation_sign_off_id: signOffId, work_order_priority: "PRIORITY" });
        expect(rows[0]!.allocated_qty.toFixed(2)).toBe("10.00");
    });

    test("two parts of one WO with another Priority refuse with SAME_ITEM_OTHER_WO and write nothing", async () => {
        const { supplier, itemId, unitId, wo } = await setup();
        const signOffId = await createSignOff();
        const woId = await wo();
        const main = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 6, allocations: [{ woId, qty: 6, signOffId, priority: "PRIORITY" }] }]);
        const other = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 4, allocations: [{ woId, qty: 4, signOffId, priority: "NON_PRIORITY" }] }]);

        await expect(inTransaction((tx) => joinLines(tx, { winnerId: main.lines[0]!.id, otherId: other.lines[0]!.id, actorEmail: ACTOR })))
            .rejects.toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED" });

        expect(await prisma.purchaseOrderItem.count({ where: { id: { in: [main.lines[0]!.id, other.lines[0]!.id] } } })).toBe(2);
        expect((await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: woId } })).map((row) => row.allocated_qty.toFixed(2)).sort()).toEqual(["4.00", "6.00"]);
    });
});

describe("the allocation key conflict in the line writes (flow → Failure paths)", () => {
    /** Holds a row lock on one allocation row until `release` runs, so a write of another transaction waits on it. */
    async function holdAllocationLock(allocationId: string) {
        let release!: () => void;
        let taken!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM po_work_order_allocations WHERE id = ${allocationId} FOR UPDATE`;
            taken();
            await released;
        }, { timeout: 30_000, maxWait: 10_000 });
        await lockTaken;
        return { release, holder };
    }

    async function waitUntilAllocationWriteWaits(): Promise<void> {
        for (let attempt = 0; attempt < 200; attempt += 1) {
            const rows = await prisma.$queryRaw<Array<{ n: bigint }>>`
                SELECT count(*)::bigint AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%UPDATE po_work_order_allocations AS a%'
            `;
            if ((rows[0]?.n ?? 0n) > 0n) return;
            await Bun.sleep(50);
        }
        throw new Error("The allocation write never waited on the lock");
    }

    test("a join that moves a Recommendation allocation onto a line that gained one meanwhile answers 409 RECOMMENDATION_ALLOCATION_LOCKED", async () => {
        const { supplier, itemId, unitId, wo } = await setup();
        const signOffA = await createSignOff();
        const signOffB = await createSignOff();
        const woA = await wo();
        const woB = await wo();
        const main = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 3, manual: 3, reason: "tambahan" }]);
        const other = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 10, allocations: [{ woId: woA, qty: 10, signOffId: signOffA, priority: "PRIORITY" }] }]);

        const { release, holder } = await holdAllocationLock(other.lines[0]!.allocationIds[0]!);
        const outcome = inTransaction((tx) => joinLines(tx, { winnerId: main.lines[0]!.id, otherId: other.lines[0]!.id, actorEmail: ACTOR })).then(() => null, (error: unknown) => error);
        await waitUntilAllocationWriteWaits();
        // The winner line gains its own Recommendation allocation while the join waits: the move then breaks the partial unique index.
        await prisma.pOWorkOrderAllocation.create({
            data: { work_order_id: woB, po_item_id: main.lines[0]!.id, allocated_qty: 5, created_by: ACTOR, recommendation_sign_off_id: signOffB, work_order_priority: "PRIORITY" },
        });
        release();
        await holder;

        expect(await outcome).toMatchObject({ statusCode: 409, code: "RECOMMENDATION_ALLOCATION_LOCKED" });
        expect(await prisma.purchaseOrderItem.count({ where: { id: { in: [main.lines[0]!.id, other.lines[0]!.id] } } })).toBe(2);
    });
});

describe("divideLine (BR14, AC23, BR12)", () => {
    test("AC23 on the database: part 0 stays on the origin line, part 1 is a new line with the manual quantity and the note", async () => {
        const { supplier, itemId, unitId, wo } = await setup();
        const signOffId = await createSignOff();
        const woId = await wo();
        const origin = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 12000, manual: 2000, reason: "MOQ", notes: "catatan", price: 500, allocations: [{ woId, qty: 10000, signOffId, priority: "PRIORITY" }] }]);
        const target = await seedDraft(supplier.id, []);
        const originLine = origin.lines[0]!;

        await inTransaction((tx) => divideLine(tx, {
            lineId: originLine.id, actorEmail: ACTOR,
            parts: [{ qty: D(7000), poId: origin.poId, slug: originLine.slug }, { qty: D(5000), poId: target.poId, slug: `${PREFIX}new-line`.toLowerCase() }],
        }));

        const first = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: originLine.id }, include: { allocations: true } });
        const second = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { slug: `${PREFIX}new-line`.toLowerCase() }, include: { allocations: true } });
        expect([first.ordered_qty.toFixed(2), first.manual_qty.toFixed(2), first.manual_reason]).toEqual(["7000.00", "0.00", null]);
        expect(first.allocations.map((row) => [row.allocated_qty.toFixed(2), row.recommendation_sign_off_id, row.work_order_priority])).toEqual([["7000.00", signOffId, "PRIORITY"]]);
        expect(second.po_id).toBe(target.poId);
        expect([second.ordered_qty.toFixed(2), second.manual_qty.toFixed(2), second.manual_reason, second.notes, second.unit_price.toFixed(4), second.item_id, second.unit_id])
            .toEqual(["5000.00", "2000.00", "MOQ", "catatan", "500.0000", itemId, unitId]);
        expect(second.line_total?.toFixed(2)).toBe("2500000.00");
        expect(second.allocations.map((row) => [row.work_order_id, row.allocated_qty.toFixed(2), row.recommendation_sign_off_id, row.work_order_priority])).toEqual([[woId, "3000.00", signOffId, "PRIORITY"]]);
        // BR12: the WO total is the same before and after.
        const sum = await prisma.pOWorkOrderAllocation.aggregate({ where: { work_order_id: woId }, _sum: { allocated_qty: true } });
        expect(sum._sum.allocated_qty?.toFixed(2)).toBe("10000.00");
    });

    test("a part with no allocation piece on the origin line deletes the origin allocation row", async () => {
        const { supplier, itemId, unitId, wo } = await setup();
        const woId = await wo();
        const origin = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 10, manual: 6, reason: "MOQ", allocations: [{ woId, qty: 4 }] }]);
        const target = await seedDraft(supplier.id, []);
        // Allocation 4 fills part 0 (qty 4); the manual 6 goes to part 1.
        await inTransaction((tx) => divideLine(tx, {
            lineId: origin.lines[0]!.id, actorEmail: ACTOR,
            parts: [{ qty: D(4), poId: origin.poId, slug: origin.lines[0]!.slug }, { qty: D(6), poId: target.poId, slug: `${PREFIX}new-two`.toLowerCase() }],
        }));

        const second = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { slug: `${PREFIX}new-two`.toLowerCase() }, include: { allocations: true } });
        expect(second.allocations).toHaveLength(0);
        expect(second.manual_qty.toFixed(2)).toBe("6.00");
        expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: woId } })).toBe(1);
    });

    test("part 0 must be the origin line", async () => {
        const { supplier, itemId, unitId } = await setup();
        const origin = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 10, manual: 10, reason: "MOQ" }]);
        const target = await seedDraft(supplier.id, []);

        await expect(inTransaction((tx) => divideLine(tx, {
            lineId: origin.lines[0]!.id, actorEmail: ACTOR,
            parts: [{ qty: D(4), poId: target.poId, slug: "x-one" }, { qty: D(6), poId: target.poId, slug: "x-two" }],
        }))).rejects.toMatchObject({ statusCode: 400 });
    });
});

describe("writePartMoves (draft-move-panel flow.md → Writes of one line)", () => {
    const rowOf = (id: string) => prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id }, include: { allocations: { orderBy: { work_order_id: "asc" } } } });
    const move = async (tx: Prisma.TransactionClient, originLineId: string, moved: number, target: { poId: string; twinId?: string; slug?: string }) => {
        const line = await plan(originLineId);
        const twin = target.twinId === undefined ? null : await plan(target.twinId);
        await writePartMoves(tx, { toPoId: target.poId, actorEmail: ACTOR, moves: [{ lineId: line.id, plan: planPartMove(line, null, D(moved), twin), newSlug: target.slug ?? `${PREFIX}unused`.toLowerCase() }] });
    };

    test("a part with an allocation piece joins the twin line: no line is created, and the pieces of one WO are one row", async () => {
        const { supplier, itemId, unitId, wo } = await setup();
        const signOffId = await createSignOff();
        const woId = await wo();
        const origin = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 2000, price: 900, allocations: [{ woId, qty: 2000, signOffId, priority: "PRIORITY" }] }]);
        const target = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 1000, price: 800, allocations: [{ woId, qty: 1000, signOffId, priority: "PRIORITY" }] }]);

        await inTransaction((tx) => move(tx, origin.lines[0]!.id, 500, { poId: target.poId, twinId: target.lines[0]!.id }));

        const left = await rowOf(origin.lines[0]!.id);
        const twin = await rowOf(target.lines[0]!.id);
        expect([left.ordered_qty.toFixed(2), left.manual_qty.toFixed(2)]).toEqual(["1500.00", "0.00"]);
        expect(left.allocations.map((row) => [row.id, row.allocated_qty.toFixed(2)])).toEqual([[origin.lines[0]!.allocationIds[0]!, "1500.00"]]);
        expect([twin.ordered_qty.toFixed(2), twin.unit_price.toFixed(4)]).toEqual(["1500.00", "800.0000"]);
        expect(twin.allocations.map((row) => [row.id, row.allocated_qty.toFixed(2), row.recommendation_sign_off_id, row.work_order_priority]))
            .toEqual([[target.lines[0]!.allocationIds[0]!, "1500.00", signOffId, "PRIORITY"]]);
        expect(await prisma.purchaseOrderItem.count({ where: { po_id: { in: [origin.poId, target.poId] } } })).toBe(2);
    });

    test("a piece of a WO that the manual twin does not hold comes in as a new allocation row with its sign-off", async () => {
        const { supplier, itemId, unitId, wo } = await setup();
        const signOffId = await createSignOff();
        const woId = await wo();
        const origin = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 2000, allocations: [{ woId, qty: 2000, signOffId, priority: "NON_PRIORITY" }] }]);
        const target = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 1000, manual: 1000, reason: "Stok", manualPriority: "PRIORITY" }]);

        await inTransaction((tx) => move(tx, origin.lines[0]!.id, 500, { poId: target.poId, twinId: target.lines[0]!.id }));

        const twin = await rowOf(target.lines[0]!.id);
        expect([twin.ordered_qty.toFixed(2), twin.manual_qty.toFixed(2), twin.manual_reason, twin.manual_priority]).toEqual(["1500.00", "1000.00", "Stok", null]);
        expect(twin.allocations.map((row) => [row.work_order_id, row.allocated_qty.toFixed(2), row.recommendation_sign_off_id, row.work_order_priority, row.created_by]))
            .toEqual([[woId, "500.00", signOffId, "NON_PRIORITY", ACTOR]]);
        const sum = await prisma.pOWorkOrderAllocation.aggregate({ where: { work_order_id: woId }, _sum: { allocated_qty: true } });
        expect(sum._sum.allocated_qty?.toFixed(2)).toBe("2000.00");
    });

    test("a manual part joins the twin as manual quantity; the allocation stays on the origin line (BR14)", async () => {
        const { supplier, itemId, unitId, wo } = await setup();
        const woId = await wo();
        const origin = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 1200, manual: 200, reason: "MOQ", allocations: [{ woId, qty: 1000 }] }]);
        const target = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 100, allocations: [{ woId, qty: 100 }] }]);

        await inTransaction((tx) => move(tx, origin.lines[0]!.id, 200, { poId: target.poId, twinId: target.lines[0]!.id }));

        const left = await rowOf(origin.lines[0]!.id);
        const twin = await rowOf(target.lines[0]!.id);
        expect([left.ordered_qty.toFixed(2), left.manual_qty.toFixed(2), left.manual_reason, left.allocations[0]!.allocated_qty.toFixed(2)]).toEqual(["1000.00", "0.00", null, "1000.00"]);
        expect([twin.ordered_qty.toFixed(2), twin.manual_qty.toFixed(2), twin.manual_reason]).toEqual(["300.00", "200.00", "MOQ"]);
        expect(twin.allocations.map((row) => row.allocated_qty.toFixed(2))).toEqual(["100.00"]);
    });

    test("without a twin the part becomes a new line with the snapshots of the origin line", async () => {
        const { supplier, itemId, unitId, wo } = await setup();
        const woId = await wo();
        const origin = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 1000, price: 500, notes: "catatan", allocations: [{ woId, qty: 1000 }] }]);
        const target = await seedDraft(supplier.id, []);
        const slug = `${PREFIX}part-new`.toLowerCase();

        await inTransaction((tx) => move(tx, origin.lines[0]!.id, 400, { poId: target.poId, slug }));

        const created = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { slug }, include: { allocations: true } });
        expect([created.po_id, created.item_id, created.unit_id, created.ordered_qty.toFixed(2), created.unit_price.toFixed(4), created.line_total?.toFixed(2), created.notes])
            .toEqual([target.poId, itemId, unitId, "400.00", "500.0000", "200000.00", "catatan"]);
        expect(created.allocations.map((row) => [row.work_order_id, row.allocated_qty.toFixed(2)])).toEqual([[woId, "400.00"]]);
        expect((await rowOf(origin.lines[0]!.id)).allocations.map((row) => row.allocated_qty.toFixed(2))).toEqual(["600.00"]);
    });

    test("another Priority of the same WO refuses the join and names the WO", async () => {
        const line: PlanLine = { id: "a", slug: "a", ordered_qty: D(10), cancelled_qty: D(0), manual_qty: D(0), manual_reason: null, manual_priority: null, unit_price: D(1), notes: null,
            allocations: [allocation({ allocated_qty: D(10), recommendation_sign_off_id: "s", work_order_priority: "PRIORITY" })] };
        const twin: PlanLine = { ...line, id: "b", slug: "b", allocations: [allocation({ allocated_qty: D(10), recommendation_sign_off_id: "s", work_order_priority: "NON_PRIORITY" })] };

        expect(() => planPartMove(line, null, D(4), twin)).toThrow("RM sama dari WO berbeda");
    });
});

describe("recomputeDraft (totals, supplier payable, term amounts)", () => {
    test("the totals, the supplier payable, and the term amounts follow the calculators with the kept percents; the version bumps once", async () => {
        const { supplier, itemId, unitId, wo } = await setup();
        const woId = await wo();
        const draft = await seedDraft(
            supplier.id,
            [{ itemId, unitId, ordered: 3, manual: 3, price: 1234.5678 }],
            { rate: 1, terms: [[30, "2031-01-10"], [70, "2031-02-10"]], percentCharge: 10 },
        );
        // A second line arrives (a merge or a move) after the stored totals were written.
        const second = await fixture.createItem(`${PREFIX}${crypto.randomUUID().slice(0, 8)}`);
        await prisma.purchaseOrderItem.create({
            data: {
                slug: `${PREFIX}line-extra-${crypto.randomUUID().slice(0, 6)}`.toLowerCase(), po_id: draft.poId, item_id: second.id, item_type: "RM", unit_id: second.unitId,
                item_unit_ratio_n: 1, item_unit_ratio_d: 1, rm_code_snapshot: second.sku, rm_name_snapshot: "extra", rm_uom_snapshot: "KG", ordered_qty: 7, manual_qty: 0, unit_price: 99.99,
            },
        });
        await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: woId, po_item_id: (await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: draft.poId, item_id: second.id } })).id, allocated_qty: 7, created_by: ACTOR } });

        const result = await inTransaction((tx) => recomputeDraft(tx, { poId: draft.poId, actorEmail: ACTOR }));

        const expectedTotals = calculatePurchaseOrderTotals(
            [{ orderedQty: D(3), unitPrice: D("1234.5678") }, { orderedQty: D(7), unitPrice: D("99.99") }], D(1),
            [{ label: "Biaya", charge_type: "PERCENT", percent_value: 10, category: { id: (await chargeCategory()).id, treatment: "PERIOD_EXPENSE", billed_by: "SUPPLIER" } }],
        );
        const expectedTerms = calculatePurchaseOrderPaymentTerms(
            { amount: expectedTotals.supplierPayableAmount, amountIdr: expectedTotals.supplierPayableAmountIdr },
            [{ percent_of_total: 30, due_date: new Date("2031-01-10") }, { percent_of_total: 70, due_date: new Date("2031-02-10") }],
        );
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: draft.poId }, include: { payment_terms: { orderBy: { sort_order: "asc" } }, charges: true, items: true } });
        expect(po.subtotal_amount.toFixed(2)).toBe(expectedTotals.subtotalAmount.toFixed(2));
        expect(po.total_amount.toFixed(2)).toBe(expectedTotals.totalAmount.toFixed(2));
        expect(po.total_amount_idr.toFixed(2)).toBe(expectedTotals.totalAmountIdr.toFixed(2));
        expect(po.supplier_payable_amount.toFixed(2)).toBe(expectedTotals.supplierPayableAmount.toFixed(2));
        expect(po.supplier_payable_amount_idr.toFixed(2)).toBe(expectedTotals.supplierPayableAmountIdr.toFixed(2));
        expect(po.charges[0]!.amount.toFixed(2)).toBe(expectedTotals.resolvedCharges[0]!.amount.toFixed(2));
        expect(po.payment_terms.map((term) => [term.percent_of_total.toFixed(2), term.amount.toFixed(2), term.amount_idr.toFixed(2)]))
            .toEqual(expectedTerms.map((term) => [term.percentOfTotal.toFixed(2), term.amount.toFixed(2), term.amountIdr.toFixed(2)]));
        expect(po.payment_terms.map((term) => term.planned_amount.toFixed(2))).toEqual(expectedTerms.map((term) => term.amount.toFixed(2)));
        // The line snapshots follow the stored price and the draft rate.
        expect(po.items.map((row) => row.line_total?.toFixed(2)).sort()).toEqual(["3703.70", "699.93"].sort());
        // One WO line and one manual line: the source reads MIXED.
        expect(po.source).toBe("MIXED");
        expect(po.version).toBe(2);
        expect(result.version).toBe(2);
        expect(po.updated_by).toBe(ACTOR);
    });

    test("a draft created in the same transaction keeps version 1 with bumpVersion false, and the totals still follow the lines", async () => {
        const { supplier, itemId, unitId } = await setup();
        const draft = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 5, manual: 5, price: 100 }], { terms: [[100, "2031-01-10"]] });

        const result = await inTransaction((tx) => recomputeDraft(tx, { poId: draft.poId, actorEmail: ACTOR, bumpVersion: false }));

        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: draft.poId }, include: { payment_terms: true } });
        expect(result.version).toBe(1);
        expect(po.version).toBe(1);
        expect(po.total_amount.toFixed(2)).toBe("500.00");
        expect(po.payment_terms[0]!.amount.toFixed(2)).toBe("500.00");
    });

    test("a line price override is applied before the totals", async () => {
        const { supplier, itemId, unitId } = await setup();
        const draft = await seedDraft(supplier.id, [{ itemId, unitId, ordered: 5, manual: 5, price: 100 }], { terms: [[100, "2031-01-10"]] });

        await inTransaction((tx) => recomputeDraft(tx, { poId: draft.poId, actorEmail: ACTOR, linePrices: new Map([[draft.lines[0]!.slug, D("250.5")]]) }));

        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: draft.poId }, include: { items: true, payment_terms: true } });
        expect(po.items[0]!.unit_price.toFixed(4)).toBe("250.5000");
        expect(po.total_amount.toFixed(2)).toBe("1252.50");
        expect(po.payment_terms[0]!.amount.toFixed(2)).toBe("1252.50");
    });
});
