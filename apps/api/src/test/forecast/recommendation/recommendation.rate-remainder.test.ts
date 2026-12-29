import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseRecommendationUnitSchema, ResponseRecommendationUnitsSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ResponseRecommendationApprovePreviewSchema } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import prisma from "../../../config/prisma.js";
import { approveRecommendation, previewApproval } from "../../../modules/application/purchase/po/recommendation-approval/recommendation-approval.service.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { cleanupRecommendationStages, deleteSignOffRows } from "../../fixtures/recommendation-units.js";
import { cleanupDecidedPos, markPoLinked, signedEntry } from "../../purchase/po/recommendation-approval/recommendation-approval.fixtures.js";
import { cleanupPurchaseProdev, createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { itemPlanningFixture } from "../rm/fixtures/item-planning.fixture.js";
import { createFlowWorkOrder, discontinueUnit } from "../sign-off/recommendation-flow.fixtures.js";
import { WOSG } from "../sign-off/sign-off.fixtures.js";
import { KEY, cleanupT27, dataOf, get, tokenWith, unitUrl, unitsUrl, withoutValidRateSnapshot } from "./recommendation.fixtures.js";

// CODE branch review r2 (T85), BE-R2-F2 = FE-R2-F1 (BR8, BR16, BR24): the unit read (detail and list), the preview, and the approve
// take the remainder of a WO from one function, with the precision of the item unit. An FG remainder under 1 PCS makes no Draft PO
// line, so it never needs a rate. Discontinue units of 2098, far from the periods of the other files.
const YEAR = 2098;
const ACTOR = { id: "wosg-rate-remainder-actor", email: "manager.sc.rr@wosg.test" };
const fixture = itemPlanningFixture(WOSG);

let token: string;
beforeAll(async () => {
    await cleanupT27();
    token = await tokenWith([KEY.read, KEY.approve]);
});
const cleanup = async () => {
    await cleanupDecidedPos();
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:approve:" } } });
    await deleteSignOffRows({ signer_email: ACTOR.email });
    await cleanupRecommendationStages();
    await cleanupPurchaseProdev();
    await cleanupT27();
    await prisma.exchangeRateHistory.deleteMany({ where: { work_orders: { none: {} }, purchase_orders: { none: {} } } });
};
beforeEach(cleanup);
afterAll(cleanup);

useApprovalRelease();

/** A WAITING_APPROVAL Discontinue unit with an FG WO of 10 PCS on a USD link, of which `allocated` PCS a PO reserves. */
async function usdFgUnit(month: number, key: string, allocated: number) {
    const supplier = await createSupplier(key, "IMPORT");
    const item = await fixture.createFg({ sku: `${WOSG}${key.toUpperCase()}`, planPurchase: true });
    await prisma.itemSupplier.create({ data: { item_id: item.id, supplier_id: supplier.id, unit_price: 10, currency: "USD", is_preferred: true } });
    const unit = discontinueUnit(month, YEAR);
    const order = await createFlowWorkOrder({ itemId: item.id, quantity: 10, month, year: YEAR, source: "DISCONTINUE", itemType: "FG" });
    const { po } = await createPoLine({ key, supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [{ workOrderId: order.id, qty: allocated }] });
    // A linked allocation (PU3 BR13) keeps its quantity, so the remainder rule is under test; a draft allocation would be adjusted (BR16).
    await markPoLinked(po.id);
    const { entry } = await signedEntry(unit);
    return { unit, item, entry };
}

const readDetail = async (unit: ReturnType<typeof discontinueUnit>) => {
    const res = await get(unitUrl(unit), token);
    expect(res.status).toBe(200);
    return ResponseRecommendationUnitSchema.parse(await dataOf(res));
};
const readRow = async (unit: ReturnType<typeof discontinueUnit>) => {
    const res = await get(unitsUrl(`${unit.month}-${unit.year}`), token);
    expect(res.status).toBe(200);
    const data = ResponseRecommendationUnitsSchema.parse(await dataOf(res));
    return data.units.find((row) => row.unit.kind === "DISCONTINUE" && row.unit.month === unit.month)!;
};

describe("BE-R2-F2: an FG remainder under 1 PCS makes no line, so it needs no rate", () => {
    test("Given 10 PCS with 9.5 PCS reserved, USD link, and no valid rate, then the detail and the list show no RATE_MISSING and the unit is ready", async () => {
        const { unit } = await usdFgUnit(1, "rr05", 9.5);

        const detail = await withoutValidRateSnapshot(() => readDetail(unit));
        const row = await withoutValidRateSnapshot(() => readRow(unit));

        expect(detail.blockers.map((blocker) => blocker.cause)).not.toContain("RATE_MISSING");
        expect(row.blockers.map((blocker) => blocker.cause)).not.toContain("RATE_MISSING");
        expect(row.ready).toBe(true);
    });

    test("Given the same unit, then the preview counts it with no Draft PO and the approve approves it with no Draft PO", async () => {
        const { entry } = await usdFgUnit(2, "rr05b", 9.5);

        const preview = await withoutValidRateSnapshot(async () => ResponseRecommendationApprovePreviewSchema.parse(await previewApproval({ units: [entry] })));
        const outcome = await withoutValidRateSnapshot(() => approveRecommendation({ entries: [entry], actor: ACTOR }));

        expect(preview).toMatchObject({ unit_count: 1, skipped: [], merge_po_count: 0, separate_po_count: 0 });
        expect(outcome.results[0]).toMatchObject({ result: "APPROVED", cause: null, draft_pos: [] });
    });

    test("Given 10 PCS with 8.5 PCS reserved (a remainder of 1.5 PCS, a line of 1 PCS), USD link, and no valid rate, then the detail and the list show RATE_MISSING", async () => {
        const { unit, item } = await usdFgUnit(3, "rr15", 8.5);

        const detail = await withoutValidRateSnapshot(() => readDetail(unit));
        const row = await withoutValidRateSnapshot(() => readRow(unit));

        expect(detail.blockers.find((blocker) => blocker.cause === "RATE_MISSING")?.rows?.map((entry) => entry.item_id)).toEqual([item.id]);
        expect(row.blockers.map((blocker) => blocker.cause)).toContain("RATE_MISSING");
        expect(row.ready).toBe(false);
    });

    test("Given the same unit, then the preview and the approve skip it with RATE_MISSING", async () => {
        const { entry } = await usdFgUnit(4, "rr15b", 8.5);

        const preview = await withoutValidRateSnapshot(async () => ResponseRecommendationApprovePreviewSchema.parse(await previewApproval({ units: [entry] })));
        const outcome = await withoutValidRateSnapshot(() => approveRecommendation({ entries: [entry], actor: ACTOR }));

        expect(preview).toMatchObject({ unit_count: 0, skipped: [{ cause: "RATE_MISSING" }] });
        expect(outcome.results[0]).toMatchObject({ result: "SKIPPED", cause: "RATE_MISSING" });
    });
});
