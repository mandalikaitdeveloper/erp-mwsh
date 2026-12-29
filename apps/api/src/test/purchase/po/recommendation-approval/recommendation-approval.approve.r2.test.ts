import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { PurchaseQuantitySchema } from "@erp/shared/purchase/po/po.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { approveRecommendation } from "../../../../modules/application/purchase/po/recommendation-approval/recommendation-approval.service.js";
import { RECOMMENDATION_SYSTEM_ACTOR } from "../../../../modules/application/purchase/po/recommendation-approval/recommendation-approval.write.shared.js";
import { cleanupRecommendationStages, deleteSignOffRows } from "../../../fixtures/recommendation-units.js";
import { cleanupRecommendationFlow, discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { itemPlanningFixture } from "../../../forecast/rm/fixtures/item-planning.fixture.js";
import { WOSG } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupPurchaseProdev, createSupplier } from "../../../fixtures/legacy-move.fixture.js";
import { tokenWith } from "../../../forecast/recommendation/recommendation.fixtures.js";
import { addItem, cleanupDecidedPos, coveredUnit, only, signedEntry } from "./recommendation-approval.fixtures.js";

// CODE branch review r1 (T85), slice B2: B2-R1-F1 (the remainder is floored to the precision of the item unit) and B2-R1-F2
// (a WO at the PO line bound makes a line that the replace contract accepts). Discontinue units of 2093, far from the other files.
const YEAR = 2093;
const ACTOR = { id: "wosg-approve-r2-actor", email: "manager.sc.r2@wosg.test" };
const fixture = itemPlanningFixture(WOSG);

const cleanup = async () => {
    await cleanupDecidedPos();
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:approve:" } } });
    await deleteSignOffRows({ signer_email: ACTOR.email });
    await cleanupRecommendationStages();
    await cleanupPurchaseProdev();
    await cleanupRecommendationFlow();
    await prisma.exchangeRateHistory.deleteMany({ where: { work_orders: { none: {} }, purchase_orders: { none: {} } } });
};
beforeEach(cleanup);
afterAll(cleanup);

const approve = (entries: RecommendationApproveEntryDTO[]) => approveRecommendation({ entries, actor: ACTOR });

/** An FG item (item unit PCS: whole units) with a preferred supplier link. */
const createFgItem = async (suffix: string, supplierId: number) => {
    const item = await fixture.createFg({ sku: `${WOSG}${suffix}`, planPurchase: true });
    await prisma.itemSupplier.create({ data: { item_id: item.id, supplier_id: supplierId, unit_price: 10, currency: "IDR", is_preferred: true } });
    return item;
};

describe("B2-R1-F1: the remainder of a WO is floored to the precision of the item unit", () => {
    test("Given an FG WO of 10 PCS with 9.5 PCS allocated (a D9 close left the fraction), then the unit is APPROVED with no Draft PO and no 422", async () => {
        const a = await createSupplier("a", "LOCAL");
        const item = await createFgItem("FGR1", a.id);
        const { wo, entry } = await coveredUnit(discontinueUnit(1, YEAR), "FGR1", a.id, { quantity: 10, allocated: 9.5, item });

        const outcome = await approve([entry]);

        expect(outcome.results[0]).toMatchObject({ result: "APPROVED", cause: null, draft_pos: [] });
        expect(outcome).toMatchObject({ approved_count: 1, draft_po_count: 0 });
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } })).status).toBe("APPROVED");
        expect(await prisma.purchaseOrder.count({ where: { created_by: RECOMMENDATION_SYSTEM_ACTOR } })).toBe(0);
    });

    test("Given an FG WO of 10 PCS with 8.5 PCS allocated, then the Draft PO line holds 1 PCS (the floor of 1.5), not 1.5", async () => {
        const a = await createSupplier("a", "LOCAL");
        const item = await createFgItem("FGR2", a.id);
        const { wo, entry } = await coveredUnit(discontinueUnit(2, YEAR), "FGR2", a.id, { quantity: 10, allocated: 8.5, item });

        const outcome = await approve([entry]);

        expect(outcome).toMatchObject({ approved_count: 1, draft_po_count: 1 });
        const added = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: wo.id, created_by: RECOMMENDATION_SYSTEM_ACTOR } });
        expect(added.map((row) => row.allocated_qty.toNumber())).toEqual([1]);
    });

    test("Given an RM WO of 10 KG with 4.25 KG allocated, then the line holds 5.75 (an RM item keeps 2 decimals)", async () => {
        const a = await createSupplier("a", "LOCAL");
        const { entry, wo } = await coveredUnit(discontinueUnit(3, YEAR), "RMR1", a.id, { quantity: 10, allocated: 4.25 });

        await approve([entry]);

        const added = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: wo.id, created_by: RECOMMENDATION_SYSTEM_ACTOR } });
        expect(added.map((row) => row.allocated_qty.toNumber())).toEqual([5.75]);
    });
});

describe("B2-R1-F2: a WO at the bound of a PO line makes a line that the replace contract accepts", () => {
    test("Given a WO of 1,000,000,000 and a price of 1, then the approve stores a line and an allocation that PurchaseQuantitySchema accepts", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(4, YEAR);
        const { item } = await addItem(unit, { suffix: "BND1", quantity: 1_000_000_000, supplierId: a.id, price: 1 });
        const { entry } = await signedEntry(unit);

        const outcome = await approve([entry]);

        expect(outcome).toMatchObject({ approved_count: 1, draft_po_count: 1 });
        const line = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { item_id: item.id, po: { created_by: RECOMMENDATION_SYSTEM_ACTOR } }, include: { allocations: true } });
        expect(PurchaseQuantitySchema.safeParse(line.ordered_qty.toNumber()).success).toBe(true);
        expect(PurchaseQuantitySchema.safeParse(only(line.allocations).allocated_qty.toNumber()).success).toBe(true);
    });
});

describe("B2-R1-F2: the WO save route refuses a quantity above the bound", () => {
    test("Given PUT /forecast/rm/workorder with 1,000,000,001, then 400 and no WO is written; the schema accepts 1,000,000,000 (shared test)", async () => {
        const token = await tokenWith(["forecast:rm:workorder-write"]);
        const before = await prisma.rMWorkOrder.count();

        const res = await app.request("/api/app/forecast/rm/workorder", {
            method: "PUT",
            headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ item_id: crypto.randomUUID(), month: 1, year: YEAR, work_order_quantity: 1_000_000_001, expected_work_order_id: null, expected_version: 0 }),
        });

        expect(res.status).toBe(400);
        expect(await prisma.rMWorkOrder.count()).toBe(before);
    });
});
