import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import prisma from "../../../../config/prisma.js";
import { approveRecommendation, previewApproval } from "../../../../modules/application/purchase/po/recommendation-approval/recommendation-approval.service.js";
import { cleanupRecommendationStages, deleteSignOffRows } from "../../../fixtures/recommendation-units.js";
import { cleanupRecommendationFlow, createFlowWorkOrder, discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { itemPlanningFixture } from "../../../forecast/rm/fixtures/item-planning.fixture.js";
import { WOSG } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupPurchaseProdev, createPoLine, createSupplier } from "../../../fixtures/legacy-move.fixture.js";
import { cleanupDecidedPos, markPoLinked, refOf, signedEntry } from "./recommendation-approval.fixtures.js";

// Discontinue units of 2098, far from the other files.
const YEAR = 2098;
const ACTOR = { id: "wosg-qbound-actor", email: "manager.sc.qbound@wosg.test" };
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

// CODE branch review r2 (T85), BE-R2-F3: a WO above the bound of a PO line (written before the bound, or by a save that skipped it)
// never reaches the Draft PO write. The unit is skipped with its own cause and the other units of the batch go on.
describe("BE-R2-F3: the approve skips a unit whose line would pass the PO line bound", () => {
    /** An IDR-linked FG WO of `quantity` PCS written straight to the table (the contract bound is not in the way) in a WAITING_APPROVAL unit. */
    const overBoundUnit = async (month: number, suffix: string, quantity: number) => {
        const supplier = await createSupplier(`bnd${suffix}`.toLowerCase(), "LOCAL");
        const item = await fixture.createFg({ sku: `${WOSG}${suffix}`, planPurchase: true });
        await prisma.itemSupplier.create({ data: { item_id: item.id, supplier_id: supplier.id, unit_price: 1, currency: "IDR", is_preferred: true } });
        const wo = await createFlowWorkOrder({ itemId: item.id, quantity, month, year: YEAR, source: "DISCONTINUE", itemType: "FG" });
        const unit = discontinueUnit(month, YEAR);
        const { entry } = await signedEntry(unit);
        return { unit, wo, entry };
    };

    test("Given one unit with a remainder of 1,000,000,001 PCS and one normal unit, then the first is SKIPPED with QUANTITY_OVER_LIMIT, no PO line is written for it, and the second is APPROVED", async () => {
        const big = await overBoundUnit(3, "BND1", 1_000_000_001);
        const normal = await overBoundUnit(4, "BND2", 5);

        const outcome = await approve([big.entry, normal.entry]);

        expect(outcome.results.map((result) => [result.unit.month, result.result, result.cause])).toEqual([[3, "SKIPPED", "QUANTITY_OVER_LIMIT"], [4, "APPROVED", null]]);
        expect(outcome).toMatchObject({ approved_count: 1, skipped_count: 1, draft_po_count: 1 });
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: big.wo.id } })).status).toBe("DRAFT");
        expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: big.wo.id } })).toBe(0);
    });

    test("Given the same unit, then the preview lists it as skipped with the same cause", async () => {
        const big = await overBoundUnit(5, "BND3", 1_000_000_001);

        const preview = await previewApproval({ units: [big.entry] });

        expect(preview.skipped).toMatchObject([{ unit: refOf(big.unit), cause: "QUANTITY_OVER_LIMIT" }]);
    });

    test("Given a WO of 1,000,000,001 with 1 allocated (a remainder of exactly 1,000,000,000), then the unit is APPROVED with a line at the bound", async () => {
        const supplier = await createSupplier("bndedge", "LOCAL");
        const item = await fixture.createFg({ sku: `${WOSG}BND4`, planPurchase: true });
        await prisma.itemSupplier.create({ data: { item_id: item.id, supplier_id: supplier.id, unit_price: 1, currency: "IDR", is_preferred: true } });
        const wo = await createFlowWorkOrder({ itemId: item.id, quantity: 1_000_000_001, month: 6, year: YEAR, source: "DISCONTINUE", itemType: "FG" });
        const { po } = await createPoLine({ key: "bndedge", supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [{ workOrderId: wo.id, qty: 1 }] });
        // A linked allocation (BR13) keeps its quantity and the approve makes a line for the remainder; a draft allocation would be adjusted (BR16).
        await markPoLinked(po.id);
        const { entry } = await signedEntry(discontinueUnit(6, YEAR));

        const outcome = await approve([entry]);

        expect(outcome.results[0]).toMatchObject({ result: "APPROVED", cause: null });
        expect(outcome.draft_po_count).toBe(1);
    });
});
