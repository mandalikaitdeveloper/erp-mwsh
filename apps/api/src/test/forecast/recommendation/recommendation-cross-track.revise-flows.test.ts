import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseRecommendationPurchaseTotalsSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { loadUnitContent, unitKeyOf, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { SUPPLIER_PREFIX, createSupplier } from "../../fixtures/legacy-move.fixture.js";
import { approveRequestInit, completeDraftForGate } from "../../purchase/po/po-gate.fixture.js";
import { cleanupItemQcPos, seedItemOrderedPo, seedItemReceipt, type ItemQcPo } from "../../purchase/po/po-item-qc.fixture.js";
import { cleanupDeleteFlow, deleteDraftRequest, makeRecommendationDraft } from "../../purchase/po/recommendation-approval/recommendation-approval.delete.fixtures.js";
import { addItem, groupUnitOf, refOf } from "../../purchase/po/recommendation-approval/recommendation-approval.fixtures.js";
import { cleanupCoverage } from "../../qc/incoming/incoming.coverage.fixture.js";
import { discontinueUnit, openQtyOfPoLine, poStatusOfLine } from "../sign-off/recommendation-flow.fixtures.js";
import { createSigner } from "../sign-off/sign-off.fixtures.js";
import { dataOf, postJson, tokenFor } from "../sign-off/sign-off.route-helpers.js";
import { fingerprintNow, lifecycleNow, stageNow, unitBody } from "./recommendation.action.fixtures.js";
import { postRevise, putLineOnItemOf, reviseBody } from "./recommendation.revise.fixtures.js";
import { cancelRemainderResponseForTest } from "../../fixtures/cancel-remainder.js";

// T76 (integration, BE): the revise flows of N17 end to end through the real endpoints on the merged branch (plan T76, PJ6, P1-R7-F2).
// A flow starts from an APPROVED unit (the stage fixture or a real approve), then uses only routes: the revise, the WO save of T24, the submit,
// the approve, the PO cancel, the draft delete, the PO submit, approve, and correction, and the Kandidat read. The fixtures only build the state
// that the routes cannot reach (a PO line that is ORDERED and received). No sleep decides an order. Every unit sits in 2094.
//   M76-1  AC23, AC23d, AC23e   the Draft PO line quantity of the approve        M76-3  AC36   the submitter check of the PO approve
//   M76-2  AC22                  the draft delete                                  M76-4  AC49   the allocated sum of the Kandidat totals
const YEAR = 2094;
const ACTOR = "t76.flows@wosg.test";
const APPROVE_URL = "/api/app/purchase/po/recommendation-approval/approve";
const SUBMIT_URL = "/api/app/forecast/recommendation/submit";
const WORK_ORDER_URL = "/api/app/forecast/rm/workorder";
const groupUnit = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FP_LOCAL", month, year: YEAR });

let ppicToken: string;
let approveToken: string;
let deleteToken: string;
let submitterToken: string;
let correctorToken: string;
let superToken: string;

async function cleanup() {
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { created_by: { in: ["t32.fixture@wosg.test", ACTOR] } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { supplier: { code: { startsWith: "PIQC-S-" } } } } } });
    await cleanupCoverage();
    await cleanupItemQcPos();
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
    await prisma.recommendationUnitEvent.deleteMany({ where: { year: YEAR } });
    await cleanupDeleteFlow();
}
beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: ACTOR });
});
beforeEach(async () => {
    await cleanup();
    const ppic = await createSigner("t76-ppic");
    // The manager has an active signature, so a test can match the signature of the new approval snapshot (T1-R1-F5).
    const manager = await createSigner("t76-manager", { signature: true });
    managerSignatureId = manager.signatureId;
    const purchaser = await createSigner("t76-purchaser");
    const corrector = await createSigner("t76-corrector");
    ppicToken = await tokenFor(ppic, ["forecast:rm:submit", "forecast:rm:workorder-write"]);
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
    deleteToken = await tokenFor(purchaser, ["purchase:po:local:delete"]);
    // The submitter holds the order key and the approve key (AC36); the corrector holds the approve key only.
    submitterToken = await tokenFor(purchaser, ["purchase:po:local:order", "purchase:po:local:approve"]);
    correctorToken = await tokenFor(corrector, ["purchase:po:local:approve"]);
});
afterAll(cleanup);
useApprovalRelease();

type ErrorBody = { code?: string; message?: string; details?: Record<string, unknown> };
const errorOf = async (res: Response) => (await res.json()) as ErrorBody;
const authed = (token: string, body?: unknown) => ({
    headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

let managerSignatureId: string | null = null;

const approverOf = async (unit: SignOffUnit) => prisma.recommendationSignOff.findFirstOrThrow({
    where: { scope: unit.scope, month: unit.month, year: unit.year, role: "APPROVER", ended_at: null },
});
const approverRows = async (unit: SignOffUnit) => prisma.recommendationSignOff.findMany({
    where: { scope: unit.scope, month: unit.month, year: unit.year, role: "APPROVER" }, orderBy: { seq: "asc" },
});

// ---------------------------------------------------------------------------------------------------------------------
// The routes of a revise flow
// ---------------------------------------------------------------------------------------------------------------------

/** The real revise: it ends the two sign-offs of the unit and sets its WOs to DRAFT (BR16). */
const revise = async (unit: SignOffUnit): Promise<Response> => postRevise(reviseBody(unit, (await approverOf(unit)).id), ppicToken);

/** The real WO save of T24 for one item of the unit: the id and the version come from the row as it is now. */
async function saveWorkOrder(unit: SignOffUnit, itemId: string, quantity: number): Promise<Response> {
    const current = await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: itemId, month: unit.month, year: unit.year, source: "GENERAL" }, select: { id: true, version: true } });
    return app.request(WORK_ORDER_URL, {
        method: "PUT", ...authed(ppicToken, { item_id: itemId, month: unit.month, year: unit.year, work_order_quantity: quantity, expected_work_order_id: current.id, expected_version: current.version }),
    });
}

/** The real submit of the unit as it reads now; it returns the id of the new MAKER row. */
async function submitUnit(unit: SignOffUnit): Promise<string> {
    const res = await postJson(SUBMIT_URL, {
        idempotency_key: crypto.randomUUID(), unit: unitBody(unit), fingerprint: await fingerprintNow(unit), lifecycle_id: await lifecycleNow(unit),
    }, ppicToken);
    expect(res.status).toBe(201);
    const data = await dataOf<{ stage: string; maker_sign_off_id: string }>(res);
    expect(data.stage).toBe("WAITING_APPROVAL");
    return data.maker_sign_off_id;
}

/** The real approve of one SIGNED unit. */
async function approveUnit(unit: SignOffUnit, makerId: string): Promise<Response> {
    const entry: RecommendationApproveEntryDTO = { mode: "SIGNED", unit: refOf(unit), fingerprint: (await loadUnitContent(prisma, unit)).fingerprint, maker_sign_off_id: makerId };
    return postJson(APPROVE_URL, { idempotency_key: crypto.randomUUID(), units: [entry] }, approveToken);
}

/** Revise, optionally save the WO of `itemId`, submit, approve: the whole N17 flow. Each step must answer 200. */
async function reviseSubmitApprove(unit: SignOffUnit, save?: { itemId: string; quantity: number }): Promise<void> {
    const revised = await revise(unit);
    expect(revised.status).toBe(200);
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
    if (save) expect((await saveWorkOrder(unit, save.itemId, save.quantity)).status).toBe(200);
    const makerId = await submitUnit(unit);
    expect(await stageNow(unit)).toBe("WAITING_APPROVAL");
    const approved = await approveUnit(unit, makerId);
    expect(approved.status).toBe(200);
    expect(await stageNow(unit)).toBe("APPROVED");
}

// ---------------------------------------------------------------------------------------------------------------------
// The state of an APPROVED unit that is settled on ORDERED POs
// ---------------------------------------------------------------------------------------------------------------------

type LineSpec = { quantity: number; cancel?: number; receive: number; order?: "CANCEL_FIRST" | "RECEIVE_FIRST" };

const cancelRequest = async (po: ItemQcPo, lineIndex: number, workOrderId: number, quantity: number): Promise<Response> => {
    const current = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } });
    // T14 (BR23): the cancel endpoint stores a request; the effect runs through the core of the approve.
    return cancelRemainderResponseForTest(po.po_slug, {
        expected_version: current.version, reason: "Supplier kurang stok",
        cancellations: [{ item_slug: po.po_item_slugs[lineIndex]!, cancel_qty: quantity, manual_cancel_qty: 0, cancel_unit: "LINE", allocation_cancellations: [{ work_order_id: workOrderId, cancel_qty: quantity }] }],
    });
};

/**
 * An APPROVED RM_GROUP unit of one LOCAL supplier. Each entry of `lines` is one WO of that quantity that is allocated in full on its own line of one
 * ORDERED PO. The PO cancel (the real route, with the allocation cancel) and the receipt then bring each line to open quantity 0, in the order
 * that the entry names. A last WO of 30 kg has no allocation. The APPROVER row stamps each allocation, as the approve writes it.
 */
async function settledUnit(month: number, lines: LineSpec[]) {
    const supplier = await createSupplier(`r${month}`, "LOCAL");
    const unit = groupUnit(month);
    const settled: Array<Awaited<ReturnType<typeof addItem>>> = [];
    for (const [index, line] of lines.entries()) {
        settled.push(await addItem(unit, { suffix: `T76A${month}${index}`, quantity: line.quantity, supplierId: supplier.id }));
    }
    const free = await addItem(unit, { suffix: `T76F${month}`, quantity: 30, supplierId: supplier.id });
    const po = await seedItemOrderedPo(lines.map((line) => line.quantity));
    await prisma.purchaseOrderItem.updateMany({ where: { id: { in: po.po_item_ids } }, data: { manual_qty: 0 } });
    const { maker, approver } = await setRecommendationStage(unit, "APPROVED");
    for (const [index, entry] of settled.entries()) {
        await putLineOnItemOf(po.po_item_ids[index]!, entry.workOrder.id);
        await prisma.pOWorkOrderAllocation.create({
            data: {
                work_order_id: entry.workOrder.id, po_item_id: po.po_item_ids[index]!, allocated_qty: lines[index]!.quantity, created_by: ACTOR,
                recommendation_sign_off_id: approver!.id, work_order_priority: "NON_PRIORITY",
            },
        });
    }
    for (const [index, line] of lines.entries()) {
        const cancel = async () => { if (line.cancel) expect((await cancelRequest(po, index, settled[index]!.workOrder.id, line.cancel)).status).toBe(200); };
        const receive = async () => { await seedItemReceipt(po, { item_index: index, qty: line.receive }); };
        if (line.order === "RECEIVE_FIRST") { await receive(); await cancel(); } else { await cancel(); await receive(); }
    }
    // The state that BR15 needs: every linked line at open quantity 0, on a PO that is not CANCELLED (PK5, P3-R8-F3).
    for (const lineId of po.po_item_ids) {
        expect(await openQtyOfPoLine(lineId)).toBe(0);
        expect(await poStatusOfLine(lineId)).not.toBe("CANCELLED");
    }
    expect(unitKeyOf(await groupUnitOf(settled[0]!.workOrder))).toBe(unitKeyOf(unit));
    return { unit, supplier, po, settled, free, maker: maker!, approver: approver! };
}

/** The lines of the Draft POs of the test suppliers (only the approve makes them here), with the allocation of each. */
const draftLines = () => prisma.purchaseOrderItem.findMany({
    where: { po: { status: "DRAFT", supplier: { slug: { startsWith: SUPPLIER_PREFIX } } } },
    include: { allocations: true },
    orderBy: { created_at: "asc" },
});
/** The Draft PO lines that hold an allocation of this WO: the lines that the approve created for it. */
const draftLinesOf = async (workOrderId: number) => (await draftLines()).filter((line) => line.allocations.some((allocation) => allocation.work_order_id === workOrderId));

const workOrdersOf = (unit: SignOffUnit) => prisma.rMWorkOrder.findMany({
    where: { month: unit.month, year: unit.year, item: { sku: { startsWith: "WOSG-" } } },
    select: { id: true, status: true, quantity: true, approved_by: true, approved_at: true, approved_by_name: true, approved_signature_id: true }, orderBy: { id: "asc" },
});

/** After a new approve: every WO of the unit above 0 is APPROVED (BR16), and the unit has the new APPROVER row. */
async function expectUnitApprovedAgain(unit: SignOffUnit, previousApproverId: string) {
    const rows = await workOrdersOf(unit);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.quantity.toNumber() > 0 ? row.status : "APPROVED").toBe("APPROVED");
    const current = await approverOf(unit);
    expect(current.id).not.toBe(previousApproverId);
}

describe("AC23, AC23d, AC23e: the revise, the WO save, the submit, and the approve after the PO lines settled (BR15, BR16)", () => {
    test("AC23 / M76-1: Given a WO of 100 kg with 100 kg allocated and 40 kg cancelled and every PO line at open quantity 0, the revise, the real WO save to 80 kg, the submit, and the approve approve every WO above 0 and create exactly one new Draft PO line of 20 kg for that WO", async () => {
        const state = await settledUnit(1, [{ quantity: 100, cancel: 40, receive: 60, order: "RECEIVE_FIRST" }]);
        const main = state.settled[0]!;
        expect(await draftLines()).toHaveLength(0);

        await reviseSubmitApprove(state.unit, { itemId: main.item.id, quantity: 80 });

        await expectUnitApprovedAgain(state.unit, state.approver.id);
        const rows = await workOrdersOf(state.unit);
        expect(rows.every((row) => row.status === "APPROVED")).toBe(true);
        expect(rows.find((row) => row.id === main.workOrder.id)!.quantity.toNumber()).toBe(80);
        // The new line of the WO is 80 − (100 − 40) = 20 kg: one line, one allocation of 20, and the old allocation is as it was.
        const lines = await draftLinesOf(main.workOrder.id);
        expect(lines).toHaveLength(1);
        expect(lines[0]!.ordered_qty.toNumber()).toBe(20);
        expect(lines[0]!.allocations.map((allocation) => allocation.allocated_qty.toNumber())).toEqual([20]);
        const placed = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: main.workOrder.id }, select: { allocated_qty: true, cancelled_qty: true } });
        expect(placed.map((row) => [row.allocated_qty.toNumber(), row.cancelled_qty.toNumber()]).sort()).toEqual([[100, 40], [20, 0]]);
        // The WO that had no allocation gets its own line of the whole quantity.
        const freeLines = await draftLinesOf((await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: state.free.item.id, month: 1, year: YEAR } })).id);
        expect(freeLines.map((line) => line.ordered_qty.toNumber())).toEqual([30]);
        expect(await draftLines()).toHaveLength(2);
    }, 90_000);

    test("AC23d / M76-1: Given an APPROVED unit whose WOs are all fully allocated on lines of non-CANCELLED POs that are fully received, the revise, the submit with the same quantities, and the approve approve each WO above 0 again with the new APPROVER row and a new approval snapshot, and the count of Draft PO lines is the same as before", async () => {
        const supplier = await createSupplier("r2", "LOCAL");
        const unit = groupUnit(2);
        const first = await addItem(unit, { suffix: "T76D20", quantity: 100, supplierId: supplier.id });
        const second = await addItem(unit, { suffix: "T76D21", quantity: 30, supplierId: supplier.id });
        const po = await seedItemOrderedPo([100, 30]);
        await prisma.purchaseOrderItem.updateMany({ where: { id: { in: po.po_item_ids } }, data: { manual_qty: 0 } });
        const { approver } = await setRecommendationStage(unit, "APPROVED");
        for (const [index, workOrder] of [first.workOrder, second.workOrder].entries()) {
            await putLineOnItemOf(po.po_item_ids[index]!, workOrder.id);
            await prisma.pOWorkOrderAllocation.create({
                data: {
                    work_order_id: workOrder.id, po_item_id: po.po_item_ids[index]!, allocated_qty: workOrder.quantity, created_by: ACTOR,
                    recommendation_sign_off_id: approver!.id, work_order_priority: "NON_PRIORITY",
                },
            });
            await seedItemReceipt(po, { item_index: index, qty: workOrder.quantity.toNumber() });
        }
        for (const lineId of po.po_item_ids) {
            expect(await openQtyOfPoLine(lineId)).toBe(0);
            expect(await poStatusOfLine(lineId)).not.toBe("CANCELLED");
        }
        const before = await workOrdersOf(unit);
        expect(before.every((row) => row.status === "APPROVED")).toBe(true);
        const linesBefore = (await draftLines()).length;

        await reviseSubmitApprove(unit);

        await expectUnitApprovedAgain(unit, approver!.id);
        const after = await workOrdersOf(unit);
        expect(after.map((row) => [row.id, row.status, row.quantity.toNumber()])).toEqual(before.map((row) => [row.id, "APPROVED", row.quantity.toNumber()]));
        // A new approval snapshot: the signer and the time of the new APPROVER row, not the first one.
        for (const [index, row] of after.entries()) {
            expect(row.approved_by).not.toBe(before[index]!.approved_by);
            expect(row.approved_by_name).not.toBe(before[index]!.approved_by_name);
            expect(row.approved_at!.getTime()).toBeGreaterThan(before[index]!.approved_at!.getTime());
        }
        const approvers = await approverRows(unit);
        expect(approvers).toHaveLength(2);
        expect(approvers[0]!.ended_at).not.toBeNull();
        expect(approvers[1]!.ended_at).toBeNull();
        expect(approvers[1]!.signer_email).toBe("t76-manager@wosg.test");
        // The snapshot of each WO is the new APPROVER row: email, name, and signature id (AC23d; T1-R1-F5). The manager has an active signature,
        // so a write of `approved_signature_id` that is dropped leaves null here and fails.
        expect(managerSignatureId).not.toBeNull();
        expect(approvers[1]!.user_signature_id).toBe(managerSignatureId);
        for (const row of after) {
            expect(row.approved_by).toBe(approvers[1]!.signer_email);
            expect(row.approved_by_name).toBe(approvers[1]!.signer_name);
            expect(row.approved_signature_id).toBe(approvers[1]!.user_signature_id);
        }
        // No new Draft PO line, and the two allocations are as they were.
        expect((await draftLines()).length).toBe(linesBefore);
        expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: { in: [first.workOrder.id, second.workOrder.id] } } })).toBe(2);
    }, 90_000);

    test("AC23e / M76-1: Given a WO of 100 kg with 100 kg allocated and 40 kg cancelled on a PO line that then receives the other 60 kg (open quantity 0, the PO is not CANCELLED), the revise, the submit, and the approve create one new Draft PO line of 40 kg", async () => {
        const state = await settledUnit(3, [{ quantity: 100, cancel: 40, receive: 60, order: "CANCEL_FIRST" }]);
        const main = state.settled[0]!;
        expect(await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: state.po.po_item_ids[0]! }, select: { cancelled_qty: true } }).then((row) => row.cancelled_qty.toNumber())).toBe(40);

        await reviseSubmitApprove(state.unit);

        await expectUnitApprovedAgain(state.unit, state.approver.id);
        const lines = await draftLinesOf(main.workOrder.id);
        expect(lines).toHaveLength(1);
        expect(lines[0]!.ordered_qty.toNumber()).toBe(40);
        expect(lines[0]!.allocations.map((allocation) => allocation.allocated_qty.toNumber())).toEqual([40]);
        expect((await workOrdersOf(state.unit)).every((row) => row.status === "APPROVED")).toBe(true);
    }, 90_000);
});

describe("AC22: the revise before and after the draft delete (BR15, BR17)", () => {
    test("AC22 / M76-2, BR12: Given a unit with a Draft PO from a real approve, the revise succeeds with the draft open and counts 1 draft-adjust WO; the draft and its allocation stay; the draft delete with a reason through the route still works in the revision", async () => {
        const unit = discontinueUnit(1, YEAR);
        const draft = await makeRecommendationDraft({ year: YEAR, months: [1], approveToken });
        const approver = await approverOf(unit);

        // BR12: the open draft no longer blocks the revise (before PU3 an open draft refused the revise with 409).
        const revised = await postRevise(reviseBody(unit, approver.id), ppicToken);
        expect(revised.status).toBe(200);
        expect(await dataOf(revised)).toMatchObject({ stage: "REVISION_REQUIRED", linked_work_order_count: 0, draft_adjust_work_order_count: 1 });
        expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
        expect(await prisma.pOWorkOrderAllocation.count({ where: { po_item: { po_id: draft.po.id } } })).toBe(1);

        const deleted = await deleteDraftRequest(draft.po.slug, { expected_version: draft.po.version, reason: "Salah supplier" }, deleteToken);
        expect(deleted.status).toBe(200);
        expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
        expect(await prisma.purchaseOrder.count({ where: { id: draft.po.id } })).toBe(0);
        expect(await prisma.pOWorkOrderAllocation.count({ where: { po_item: { po_id: draft.po.id } } })).toBe(0);
    }, 90_000);
});

describe("AC36: the submitter of a PO cannot approve it, and the PO leaves the unit through correction, delete, and revise (BR17, BR18)", () => {
    test("AC36 / M76-3: Given a Draft PO from a real approve that a Purchase user with the approve key submits, that submitter gets 403 on the approve with no change; then a correction back to DRAFT, the draft delete with a reason, and the revise set the unit to REVISION_REQUIRED", async () => {
        const unit = discontinueUnit(2, YEAR);
        const draft = await makeRecommendationDraft({ year: YEAR, months: [2], approveToken });
        const slug = draft.po.slug;
        await completeDraftForGate(slug);
        const state = () => prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { id: true, status: true, version: true, po_number: true } });
        const decisions = async (poId: string) => ({
            approvals: await prisma.purchaseApproval.findMany({ where: { purchase_order_id: poId }, select: { decision: true, submitted_by: true, decided_by: true } }),
            changes: await prisma.purchaseOrderChange.count({ where: { po_id: poId } }),
        });

        // The submitter submits the Draft PO (the approval flag is on: the PO waits in PENDING_APPROVAL).
        const submitted = await app.request(`/api/app/purchase/po/${slug}/submit`, {
            method: "POST", ...authed(submitterToken, { expected_version: draft.po.version, idempotency_key: crypto.randomUUID() }),
        });
        expect(submitted.status).toBe(200);
        const pending = await state();
        expect(pending).toMatchObject({ status: "PENDING_APPROVAL", version: draft.po.version + 1, po_number: null });
        const decisionsBefore = await decisions(pending.id);
        expect(decisionsBefore.approvals).toHaveLength(1);

        // The same account approves with the current version: 403, and the PO, its approval row, and its change rows stay as they were.
        const selfApprove = await app.request(`/api/app/purchase/po/${slug}/approve`, approveRequestInit(submitterToken, { expected_version: pending.version }));
        expect(selfApprove.status).toBe(403);
        expect((await errorOf(selfApprove)).message).toBe("Pembuat atau pengaju PO tidak dapat menyetujui PO yang sama");
        expect(await state()).toEqual(pending);
        expect(await decisions(pending.id)).toEqual(decisionsBefore);

        // Another approver requests the correction: the PO is back in DRAFT. Then Purchase deletes the draft with a reason.
        const corrected = await app.request(`/api/app/purchase/po/${slug}/request-correction`, {
            method: "POST", ...authed(correctorToken, { expected_version: pending.version, reason: "Perlu revisi", idempotency_key: crypto.randomUUID() }),
        });
        expect(corrected.status).toBe(200);
        const back = await state();
        expect(back).toMatchObject({ status: "DRAFT", version: pending.version + 1 });
        const deleted = await deleteDraftRequest(slug, { expected_version: back.version, reason: "Salah supplier" }, deleteToken);
        expect(deleted.status).toBe(200);

        const revised = await postRevise(reviseBody(unit, (await approverOf(unit)).id), ppicToken);
        expect(revised.status).toBe(200);
        expect((await dataOf<{ stage: string }>(revised)).stage).toBe("REVISION_REQUIRED");
        expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
        expect(await prisma.purchaseOrder.count({ where: { id: pending.id } })).toBe(0);
    }, 90_000);
});

describe("AC49: the Kandidat totals after a real revise (BR21, A19)", () => {
    test("AC49 / M76-4: Given a WO of 100 kg with 100 kg allocated and 40 kg cancelled, after the real revise the Kandidat WO read of a holder of forecast:rm:submit still counts 60 kg as allocated and as approved, and nothing remains", async () => {
        const state = await settledUnit(4, [{ quantity: 100, cancel: 40, receive: 60, order: "CANCEL_FIRST" }]);
        const main = state.settled[0]!;
        // The Kandidat WO read is removed (BR14): the same totals come from `GET unit/purchase-totals` (BR18).
        const read = async () => {
            const res = await app.request(`/api/app/forecast/recommendation/unit/purchase-totals?kind=RM_GROUP&key=FP_LOCAL&month=4&year=${YEAR}`, { headers: { Authorization: `Bearer ${ppicToken}` } });
            expect(res.status).toBe(200);
            const rows = ResponseRecommendationPurchaseTotalsSchema.parse(((await res.json()) as { data: unknown }).data).items;
            return rows.find((row) => row.work_order_id === main.workOrder.id);
        };

        // Before the revise the WO is APPROVED: 100 kg approved, 60 kg placed, 40 kg left.
        expect(await read()).toMatchObject({ status: "APPROVED", quantity: 100, allocated_qty: 60, remaining_qty: 40 });

        expect((await revise(state.unit)).status).toBe(200);
        expect(await stageNow(state.unit)).toBe("REVISION_REQUIRED");
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: main.workOrder.id }, select: { status: true } })).status).toBe("DRAFT");

        // After it the WO is DRAFT with its allocation: the totals keep 60 kg as allocated. The kept totals read counts the WO quantity (100 kg),
        // not the "approved" value of the removed Kandidat read, so the remainder is 100 − 60 = 40 kg.
        expect(await read()).toMatchObject({ status: "DRAFT", quantity: 100, allocated_qty: 60, remaining_qty: 40 });
    }, 90_000);
});
