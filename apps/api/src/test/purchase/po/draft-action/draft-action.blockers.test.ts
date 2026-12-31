import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { PoActionBlockedDetailsSchema } from "@erp/shared/purchase/po/po-action.schema";
import prisma from "../../../../config/prisma.js";
import {
    assertNoRefusingBlockers,
    mapRecommendationAllocationConflict,
    partitionBlockers,
    poActionBlocker,
    PO_ACTION_BLOCKER_CAUSES,
} from "../../../../modules/application/purchase/po/draft-action/draft-action.blockers.shared.js";
import { poItemFixture } from "../po-item.fixture.js";

// T12 (be-basis, BR20, N5): the cause rows of the PU2 draft actions (api.md → Blockers), the one 422 PO_ACTION_BLOCKED that lists
// every refusing cause at once, and the 409 RECOMMENDATION_ALLOCATION_LOCKED for a P2002 on the one-Recommendation-per-line key.

const PREFIX = "DAB-";
const ACTOR = "draft-action-blockers@test.local";
const SIGNER = "draft-action-blockers-signer@test.local";
const fixture = poItemFixture(PREFIX);
// The sign-offs and Work Orders of this file sit in 2074, far from the periods of the other files.
const YEAR = 2074;

async function cleanup(): Promise<void> {
    await fixture.cleanup();
    await prisma.recommendationSignOff.deleteMany({ where: { signer_email: SIGNER } });
    await prisma.rMWorkOrder.deleteMany({ where: { created_by: ACTOR } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX}S-` } } });
}
beforeAll(cleanup);
afterEach(cleanup);
afterAll(cleanup);

describe("the cause rows (api.md → Blockers)", () => {
    // [cause, refuses, owners, action]: the table of api.md → Blockers, one literal row each.
    const TABLE = [
        ["SUPPLIER_INACTIVE", true, ["PURCHASE_STAFF"], "PICK_ACTIVE_SUPPLIER"],
        ["SUPPLIER_NOT_LINKED", true, ["PURCHASE_STAFF"], "ADD_SUPPLIER_LINK"],
        ["SUPPLIER_PRICE_MISSING", false, ["PURCHASE_STAFF"], "FILL_PRICE"],
        ["CURRENCY_ADJUSTMENT_NEEDED", false, ["PURCHASE_STAFF"], "FILL_PRICE_IN_DRAFT_CURRENCY"],
        ["IN_APPROVAL", true, ["PO_APPROVER"], "VIEW_APPROVAL"],
        ["INCOMPATIBLE_SUPPLIER", true, ["PURCHASE_STAFF"], "PICK_SAME_SUPPLIER"],
        ["CURRENCY_MISMATCH", true, ["PURCHASE_STAFF"], "PICK_SAME_CURRENCY"],
        ["PAID_TERM", true, ["PURCHASE_STAFF"], "REMOVE_DRAFT_FROM_SELECTION"],
        ["LEGACY_LINE", true, ["PURCHASE_STAFF"], "REMOVE_DRAFT_FROM_SELECTION"],
        ["RESULT_OVER_LIMIT", true, ["PURCHASE_STAFF"], "REDUCE_DRAFTS"],
        ["SAME_ITEM_OTHER_MONTH_WO", true, ["PURCHASE_STAFF", "PPIC"], "PPIC_REVISION"],
        ["SAME_ITEM_OTHER_WO", true, ["PURCHASE_STAFF", "PPIC"], "SPLIT_PER_WO"],
        ["UNALLOCATED_QUANTITY", true, ["PURCHASE_STAFF"], "ALLOCATE_ALL_QUANTITY"],
        ["QUANTITY_MISMATCH", true, ["PURCHASE_STAFF"], "MATCH_ORIGINAL_QUANTITY"],
        ["NOT_MIXED_PRIORITY", true, ["PURCHASE_STAFF"], "USE_LINE_SPLIT"],
        ["ONE_ACTIVE_PO_PER_MONTH", true, ["PURCHASE_STAFF"], "MOVE_MANUAL_LINES"],
        // draft-move-panel api.md → Blockers
        ["BELOW_MIN_ORDER_QUANTITY", false, ["PURCHASE_STAFF"], "CHECK_MIN_ORDER_QUANTITY"],
        ["NOTHING_LEFT_IN_ORIGIN", true, ["PURCHASE_STAFF"], "KEEP_QUANTITY_IN_ORIGIN"],
    ] as const;

    test("each cause maps to the owners and the action of the table, and only the price, currency, and MOQ causes are warnings", () => {
        for (const [cause, refuses, owners, action] of TABLE) {
            const row = poActionBlocker(cause);
            expect(row).toEqual({ cause, owners: [...owners], action, item_slugs: [], details: null });
            expect(partitionBlockers([row])).toEqual(refuses ? { blockers: [row], warnings: [] } : { blockers: [], warnings: [row] });
        }
        expect(PO_ACTION_BLOCKER_CAUSES.slice().sort()).toEqual(TABLE.map(([cause]) => cause).sort());
    });

    test("the two RM-sama causes carry PURCHASE_STAFF and PPIC (BR22)", () => {
        expect(poActionBlocker("SAME_ITEM_OTHER_WO").owners).toEqual(["PURCHASE_STAFF", "PPIC"]);
        expect(poActionBlocker("SAME_ITEM_OTHER_MONTH_WO").owners).toEqual(["PURCHASE_STAFF", "PPIC"]);
    });

    test("the row carries the item slugs and the details that the caller gives", () => {
        const row = poActionBlocker("RESULT_OVER_LIMIT", { itemSlugs: ["a", "b"], details: { count: 101 } });

        expect(row).toMatchObject({ item_slugs: ["a", "b"], details: { count: 101 } });
        expect(PoActionBlockedDetailsSchema.safeParse({ blockers: [row] }).success).toBe(true);
    });
});

describe("assertNoRefusingBlockers (BR20)", () => {
    test("a warning never refuses", () => {
        const warnings = [poActionBlocker("SUPPLIER_PRICE_MISSING", { itemSlugs: ["a"] }), poActionBlocker("CURRENCY_ADJUSTMENT_NEEDED", { itemSlugs: ["b"] })];

        expect(() => assertNoRefusingBlockers(warnings)).not.toThrow();
        expect(() => assertNoRefusingBlockers([])).not.toThrow();
    });

    test("one call collects every refusing cause and throws one 422 PO_ACTION_BLOCKED; the warnings stay out of the list", () => {
        const refusing = [poActionBlocker("SUPPLIER_INACTIVE"), poActionBlocker("INCOMPATIBLE_SUPPLIER"), poActionBlocker("RESULT_OVER_LIMIT", { details: { count: 120 } })];
        const mixed = [refusing[0]!, poActionBlocker("SUPPLIER_PRICE_MISSING", { itemSlugs: ["a"] }), refusing[1]!, refusing[2]!];

        let thrown: unknown;
        try {
            assertNoRefusingBlockers(mixed);
        } catch (error) {
            thrown = error;
        }

        expect(thrown).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED" });
        const details = PoActionBlockedDetailsSchema.parse((thrown as { details: unknown }).details);
        expect(details.blockers).toEqual(refusing);
    });
});

let signOffMonth = 0;
async function createSignOff(): Promise<string> {
    signOffMonth = (signOffMonth % 12) + 1;
    const row = await prisma.recommendationSignOff.create({
        data: {
            scope: "RM_GROUP", planning_group: "FFO", month: signOffMonth, year: YEAR, fingerprint: "f".repeat(64), signer_account_id: "dab-signer",
            signer_email: SIGNER, signer_name: "DAB signer", role: "APPROVER", ended_at: new Date(), ended_by: SIGNER, end_reason: "REVOKED",
        },
    });
    return row.id;
}

describe("mapRecommendationAllocationConflict (flow.md → Failure paths)", () => {
    async function twoRecommendationAllocationsOnOneLine(): Promise<unknown> {
        const tag = crypto.randomUUID().slice(0, 8);
        const supplier = await fixture.createSupplier(tag);
        const item = await fixture.createItem(`${PREFIX}${tag}`);
        const po = await prisma.purchaseOrder.create({
            data: {
                slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplier.id, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, version: 1,
                po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
                items: { create: [{
                    slug: `${PREFIX}line-${tag}`.toLowerCase(), item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                    rm_code_snapshot: item.sku, rm_name_snapshot: `${PREFIX}${tag}`, rm_uom_snapshot: "KG", ordered_qty: 10, cancelled_qty: 0, manual_qty: 0, unit_price: 1000,
                }] },
            },
            include: { items: { select: { id: true } } },
        });
        const lineId = po.items[0]!.id;
        const workOrders = await Promise.all([1, 2].map((month) => prisma.rMWorkOrder.create({
            data: { item_id: item.id, item_type: "RM", month, year: YEAR, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
        })));
        const signOffId = await createSignOff();
        const allocate = (woId: number) => prisma.pOWorkOrderAllocation.create({
            data: { work_order_id: woId, po_item_id: lineId, allocated_qty: 5, created_by: ACTOR, recommendation_sign_off_id: signOffId, work_order_priority: "PRIORITY" },
        });
        await allocate(workOrders[0]!.id);
        return allocate(workOrders[1]!.id).then(() => null, (error: unknown) => error);
    }

    test("a P2002 on po_work_order_allocations_line_recommendation_key answers 409 RECOMMENDATION_ALLOCATION_LOCKED", async () => {
        const error = await twoRecommendationAllocationsOnOneLine();

        expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
        expect(() => { throw mapRecommendationAllocationConflict(error); }).toThrow(expect.objectContaining({ statusCode: 409, code: "RECOMMENDATION_ALLOCATION_LOCKED" }));
    });

    test("any other error comes back unchanged", () => {
        const other = new Error("boom");

        expect(mapRecommendationAllocationConflict(other)).toBe(other);
    });
});
