import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { loadUnitContent } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { SUPPLIER_PREFIX, cleanupPurchaseProdev, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { cleanupItemQcPos, seedItemOrderedPo, seedItemReceipt } from "../../purchase/po/po-item-qc.fixture.js";
import { cleanupDecidedPos, refOf } from "../../purchase/po/recommendation-approval/recommendation-approval.fixtures.js";
import { cleanupCoverage } from "../../qc/incoming/incoming.coverage.fixture.js";
import { itemPlanningFixture } from "../rm/fixtures/item-planning.fixture.js";
import { cleanupRecommendationFlow, createFlowWorkOrder, discontinueUnit, openQtyOfPoLine } from "../sign-off/recommendation-flow.fixtures.js";
import { WOSG, createSigner } from "../sign-off/sign-off.fixtures.js";
import { dataOf, postJson, tokenFor } from "../sign-off/sign-off.route-helpers.js";
import { fingerprintNow, lifecycleNow, stageNow, unitBody } from "./recommendation.action.fixtures.js";
import { postRevise, reviseBody } from "./recommendation.revise.fixtures.js";
import { cancelRemainderResponseForTest } from "../../fixtures/cancel-remainder.js";

// CODE branch review r2 (T85), BE-R2-F4 (BR16, BR29; round 1 B2-R1-F1): the 11 PCS case of the finding through the real routes.
// An FG Draft PO line of 11 PCS holds an allocation of 10 PCS (the WO) and a manual part of 1 PCS. 10 PCS are received. A manual cancel of
// 0.5 PCS and then a close of the last 0.5 PCS leave 9.5 PCS allocated (D9 charges the close to the allocation) and an open quantity of 0.
// The revise runs, the WO stays 10 PCS, and the approve must approve the unit again with no new Draft PO and no 422. The unit sits in 2089.
const YEAR = 2089;
const ACTOR = "d9fraction.flows@wosg.test";
const APPROVE_URL = "/api/app/purchase/po/recommendation-approval/approve";
const SUBMIT_URL = "/api/app/forecast/recommendation/submit";
const fixture = itemPlanningFixture(WOSG);

let ppicToken: string;
let approveToken: string;
let superToken: string;

async function cleanup() {
    await cleanupDecidedPos();
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { created_by: ACTOR } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { supplier: { code: { startsWith: "PIQC-S-" } } } } } });
    await cleanupCoverage();
    await cleanupItemQcPos();
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
    await prisma.recommendationUnitEvent.deleteMany({ where: { year: YEAR } });
    await cleanupPurchaseProdev();
    await cleanupRecommendationFlow();
}
beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: ACTOR });
});
beforeEach(async () => {
    await cleanup();
    const ppic = await createSigner("d9f-ppic");
    const manager = await createSigner("d9f-manager", { signature: true });
    ppicToken = await tokenFor(ppic, ["forecast:rm:submit", "forecast:rm:workorder-write"]);
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
});
afterAll(cleanup);
useApprovalRelease();

const authed = (token: string, body: unknown) => ({ headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });

/** One cancel through the real route; `quantity` is the cancel of the line, `manual` the part that comes from the manual bucket. */
const cancelLine = async (po: { po_id: string; po_slug: string; po_item_slugs: string[] }, quantity: number, manual: number): Promise<Response> => {
    const current = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } });
    // T14 (BR23): the cancel endpoint stores a request; the effect runs through the core of the approve.
    return cancelRemainderResponseForTest(po.po_slug, {
        expected_version: current.version, reason: "Supplier kurang stok",
        cancellations: [{ item_slug: po.po_item_slugs[0]!, cancel_qty: quantity, manual_cancel_qty: manual, cancel_unit: "LINE", allocation_cancellations: [] }],
    });
};

describe("BE-R2-F4: a D9 close leaves 9.5 PCS on an FG allocation, and the revise and the approve go through", () => {
    test("Given an FG line of 11 PCS (10 PCS allocated, 1 PCS manual), 10 PCS received, a manual cancel of 0.5 and a close of the last 0.5, then the allocation holds 9.5 effective, the revise runs, and the approve of the WO of 10 PCS approves the unit again with no new Draft PO", async () => {
        const supplier = await createSupplier("d9f", "LOCAL");
        const item = await fixture.createFg({ sku: `${WOSG}D9F1`, planPurchase: true });
        await prisma.itemSupplier.create({ data: { item_id: item.id, supplier_id: supplier.id, unit_price: 10, currency: "IDR", is_preferred: true } });
        const unit = discontinueUnit(1, YEAR);
        const wo = await createFlowWorkOrder({ itemId: item.id, quantity: 10, month: 1, year: YEAR, source: "DISCONTINUE", itemType: "FG" });
        const { approver } = await setRecommendationStage(unit, "APPROVED");

        // The ORDERED PO line of 11 PCS on the item of the WO, with 10 PCS allocated (stamped by the APPROVER row) and 1 PCS manual.
        const po = await seedItemOrderedPo([11]);
        const lineId = po.po_item_ids[0]!;
        // The FK is on (item_id, item_type), so the item, its type, and its unit move together (`putLineOnItemOf` moves the item only).
        const itemRow = await prisma.item.findUniqueOrThrow({ where: { id: item.id }, select: { unit_id: true } });
        await prisma.purchaseOrderItem.update({ where: { id: lineId }, data: { item_id: item.id, item_type: "FG", unit_id: itemRow.unit_id, manual_qty: 1 } });
        expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: lineId } })).item_id).toBe(wo.item_id);
        const allocation = await prisma.pOWorkOrderAllocation.create({
            data: { work_order_id: wo.id, po_item_id: lineId, allocated_qty: 10, created_by: ACTOR, recommendation_sign_off_id: approver!.id, work_order_priority: "NON_PRIORITY" },
        });
        await seedItemReceipt(po, { qty: 10 });
        expect(await openQtyOfPoLine(lineId)).toBe(1);

        // A manual cancel of 0.5 PCS, then the close of the last 0.5 PCS (the whole open quantity, an empty split).
        expect((await cancelLine(po, 0.5, 0.5)).status).toBe(200);
        expect(await openQtyOfPoLine(lineId)).toBe(0.5);
        expect((await cancelLine(po, 0.5, 0)).status).toBe(200);
        expect(await openQtyOfPoLine(lineId)).toBe(0);
        const closed = await prisma.pOWorkOrderAllocation.findUniqueOrThrow({ where: { id: allocation.id } });
        expect(closed.allocated_qty.sub(closed.cancelled_qty).toNumber()).toBe(9.5);

        const revised = await postRevise(reviseBody(unit, approver!.id), ppicToken);
        expect(revised.status).toBe(200);
        expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
        const draftLinesBefore = await prisma.purchaseOrderItem.count({ where: { po: { status: "DRAFT", supplier: { slug: { startsWith: SUPPLIER_PREFIX } } } } });

        const submitted = await postJson(SUBMIT_URL, {
            idempotency_key: crypto.randomUUID(), unit: unitBody(unit), fingerprint: await fingerprintNow(unit), lifecycle_id: await lifecycleNow(unit),
        }, ppicToken);
        expect(submitted.status).toBe(201);
        const { maker_sign_off_id: makerId } = await dataOf<{ maker_sign_off_id: string }>(submitted);
        const entry: RecommendationApproveEntryDTO = { mode: "SIGNED", unit: refOf(unit), fingerprint: (await loadUnitContent(prisma, unit)).fingerprint, maker_sign_off_id: makerId };
        const approved = await postJson(APPROVE_URL, { idempotency_key: crypto.randomUUID(), units: [entry] }, approveToken);

        expect(approved.status).toBe(200);
        const outcome = await dataOf<{ results: Array<{ result: string; cause: string | null; draft_pos: unknown[] }>; draft_po_count: number }>(approved);
        expect(outcome.results[0]).toMatchObject({ result: "APPROVED", cause: null, draft_pos: [] });
        expect(outcome.draft_po_count).toBe(0);
        expect(await stageNow(unit)).toBe("APPROVED");
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } })).quantity.toNumber()).toBe(10);
        expect(await prisma.purchaseOrderItem.count({ where: { po: { status: "DRAFT", supplier: { slug: { startsWith: SUPPLIER_PREFIX } } } } })).toBe(draftLinesBefore);
        const after = await prisma.pOWorkOrderAllocation.findUniqueOrThrow({ where: { id: allocation.id } });
        expect(after.allocated_qty.sub(after.cancelled_qty).toNumber()).toBe(9.5);
    }, 120_000);
});
