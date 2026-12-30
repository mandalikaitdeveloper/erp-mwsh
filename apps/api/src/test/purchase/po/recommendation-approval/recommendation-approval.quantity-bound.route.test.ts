import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseRecommendationApproveSchema } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import prisma from "../../../../config/prisma.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { createFlowWorkOrder, discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { itemPlanningFixture } from "../../../forecast/rm/fixtures/item-planning.fixture.js";
import { createSigner, WOSG } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { codeOf, dataOf, postJson, tokenFor } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { createSupplier } from "../../../fixtures/legacy-move.fixture.js";
import { cleanupApproveFlow, signedEntry } from "./recommendation-approval.fixtures.js";

// CODE branch review r3 (T85), R3-F1: a single-unit approve of a unit whose line is above the bound of a PO line answers 422, not 500.
// Discontinue units of 2097, far from the periods of the other files.
const URL = "/api/app/purchase/po/recommendation-approval/approve";
const YEAR = 2097;
const fixture = itemPlanningFixture(WOSG);

let token: string;

beforeEach(async () => {
    await cleanupApproveFlow();
    token = await tokenFor(await createSigner("qb-manager"), ["forecast:rm:approve"]);
});
afterAll(cleanupApproveFlow);

const bodyOf = (units: unknown[]) => ({ idempotency_key: crypto.randomUUID(), units });

/** A WAITING_APPROVAL Discontinue unit with one IDR-linked FG WO of `quantity` PCS, written straight to the table (the contract bound is not in the way). */
const unitOf = async (month: number, suffix: string, quantity: number) => {
    const supplier = await createSupplier(`qbr${suffix}`.toLowerCase(), "LOCAL");
    const item = await fixture.createFg({ sku: `${WOSG}${suffix}`, planPurchase: true });
    await prisma.itemSupplier.create({ data: { item_id: item.id, supplier_id: supplier.id, unit_price: 1, currency: "IDR", is_preferred: true } });
    const wo = await createFlowWorkOrder({ itemId: item.id, quantity, month, year: YEAR, source: "DISCONTINUE", itemType: "FG" });
    const { entry } = await signedEntry(discontinueUnit(month, YEAR));
    return { wo, entry };
};

describe("R3-F1: the single-unit approve of a unit above the PO line bound", () => {
    useApprovalRelease();

    test("Given one unit with a remainder of 1,000,000,001 PCS, then 422, nothing is approved, and no Draft PO line is written", async () => {
        const big = await unitOf(3, "QBR1", 1_000_000_001);

        const res = await postJson(URL, bodyOf([big.entry]), token);

        expect(res.status).toBe(422);
        expect(await codeOf(res.clone())).toBe("VALIDATION_ERROR");
        const body = (await res.json()) as { details?: Array<{ path?: unknown; message?: string }> };
        expect(JSON.stringify(body)).toContain("1.000.000.000");
        // The issue names the field of the Discontinue save, so a form can show it (BR28, R4-F4).
        expect(body.details).toEqual(expect.arrayContaining([expect.objectContaining({ path: ["work_order_quantity"] })]));
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: big.wo.id } })).status).toBe("DRAFT");
        expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: big.wo.id } })).toBe(0);
        expect(await prisma.recommendationActionRequest.count({ where: { idempotency_scope: { startsWith: "recommendation:approve:" } } })).toBe(0);
    });

    test("Given the same unit in a request of two units, then 200: the unit is SKIPPED with QUANTITY_OVER_LIMIT and the other unit is APPROVED", async () => {
        const big = await unitOf(4, "QBR2", 1_000_000_001);
        const normal = await unitOf(5, "QBR3", 5);

        const res = await postJson(URL, bodyOf([big.entry, normal.entry]), token);

        expect(res.status).toBe(200);
        const data = ResponseRecommendationApproveSchema.parse(await dataOf(res));
        expect(data.results.map((row) => [row.unit.month, row.result, row.cause])).toEqual([[4, "SKIPPED", "QUANTITY_OVER_LIMIT"], [5, "APPROVED", null]]);
    });
});
