import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { runLegacyMove } from "../../../../scripts/recommendation-legacy-move.js";
import { loadUnitContent, unitKeyOf, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { resolveDetail } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { SUPPLIER_PREFIX, createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { cleanupItemQcPos, seedItemOrderedPo, seedItemReceipt, type ItemQcPo } from "../../purchase/po/po-item-qc.fixture.js";
import { cleanupDeleteFlow } from "../../purchase/po/recommendation-approval/recommendation-approval.delete.fixtures.js";
import { addItem, groupUnitOf, refOf } from "../../purchase/po/recommendation-approval/recommendation-approval.fixtures.js";
import { cleanupCoverage } from "../../qc/incoming/incoming.coverage.fixture.js";
import { createSigner, releaseUnitsOf, type SignerFixture } from "../sign-off/sign-off.fixtures.js";
import { dataOf, postJson, tokenFor } from "../sign-off/sign-off.route-helpers.js";
import { fingerprintNow, lifecycleNow, stageNow, unitBody } from "./recommendation.action.fixtures.js";
import { putLineOnItemOf } from "./recommendation.revise.fixtures.js";
import { cleanupT27 } from "./recommendation.fixtures.js";

// T16 (be-legacy): the flows after the release move (purchase-estimate README BR11, BR16; AC15, AC16; E1, E2). A real legacy unit is moved
// by `runLegacyMove`; then only routes run: the WO save (PUT), the submit, and the approve. The fixtures build what no route reaches:
// the old APPROVED WOs, the sign-offs of the old flow, an ORDERED PO line with its allocation, and a legacy "Tambah ke PO" draft.
// AC15 follows the text after the DESIGN fix of G2: the ORDERED line with open quantity locks WO A (PU3 BR13, 409), and the floor
// (422) shows once the line is fully received. Every unit sits in 2046 (a year no other file uses).
const YEAR = 2046;
const ACTOR = "t16.flows@wosg.test";
const SUBMIT_URL = "/api/app/forecast/recommendation/submit";
const APPROVE_URL = "/api/app/purchase/po/recommendation-approval/approve";
const WORK_ORDER_URL = "/api/app/forecast/rm/workorder";
const SYSTEM: RequestUser = { id: "t16", role: "system", perms: [], email: ACTOR, is_system: true };

let mover: SignerFixture;
let ppicToken: string;
let approveToken: string;

async function cleanup() {
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { OR: [{ created_by: ACTOR }, { po_item: { po: { supplier: { code: { startsWith: "PIQC-S-" } } } } }] } });
    await cleanupCoverage();
    await cleanupItemQcPos();
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
    await prisma.recommendationUnitEvent.deleteMany({ where: { year: YEAR } });
    await cleanupDeleteFlow();
    await cleanupT27();
}
beforeEach(async () => {
    await cleanup();
    mover = await createSigner("t16-mover");
    const ppic = await createSigner("t16-ppic");
    const manager = await createSigner("t16-manager");
    ppicToken = await tokenFor(ppic, ["forecast:rm:submit", "forecast:rm:workorder-write"]);
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
});
afterAll(cleanup);
useApprovalRelease();

const unitOf = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FP_LOCAL", month, year: YEAR });
const authed = (token: string, body?: unknown) => ({
    headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
type ErrorBody = { code?: string; message?: string; details?: { po_numbers?: string[] } };
const errorOf = async (res: Response) => (await res.json()) as ErrorBody;

const approveColumns = { approved_by: "t16.old@wosg.test", approved_at: new Date("2026-12-01T00:00:00Z"), approved_by_name: "T16 Old" };

/** The old flow: the WO is APPROVED, and the unit is released (old maker and approver sign-offs). */
async function approveInOldFlow(workOrderIds: number[]): Promise<void> {
    await prisma.rMWorkOrder.updateMany({ where: { id: { in: workOrderIds } }, data: { status: "APPROVED", ...approveColumns } });
    await releaseUnitsOf(workOrderIds);
}

const moveUnits = async () => {
    const run = await runLegacyMove(prisma, { actor: mover.email, apply: true });
    expect(run.outcome).toBe("MOVED");
    return run;
};

/** The real WO save of the unit panel: the id and the version come from the row as it is now. */
async function saveWorkOrder(itemId: string, month: number, quantity: number): Promise<Response> {
    const current = await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: itemId, month, year: YEAR, source: "GENERAL" }, select: { id: true, version: true } });
    return app.request(WORK_ORDER_URL, {
        method: "PUT", ...authed(ppicToken, { item_id: itemId, month, year: YEAR, work_order_quantity: quantity, expected_work_order_id: current.id, expected_version: current.version }),
    });
}

/** The real submit of the unit as it reads now. It returns the id of the MAKER row. */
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

/** Every Draft PO line of the test suppliers that holds an allocation of this WO, with its allocations. */
const draftLinesOf = async (workOrderId: number) => (await prisma.purchaseOrderItem.findMany({
    where: { po: { status: "DRAFT", supplier: { slug: { startsWith: SUPPLIER_PREFIX } } } },
    include: { allocations: true },
    orderBy: { created_at: "asc" },
})).filter((line) => line.allocations.some((allocation) => allocation.work_order_id === workOrderId));

/**
 * FP Local, one month. WO A of 1,000 (item A) has an allocation of `allocated` on its own line of an ORDERED PO. WO B of 500 (item B) has
 * none. The old flow approved both. `withB` false leaves the unit with WO A only (the approve flow of AC16).
 */
async function legacyUnitOnOrderedPo(month: number, options: { allocated: number; withB: boolean }) {
    const supplier = await createSupplier(`o${month}`, "LOCAL");
    const unit = unitOf(month);
    const a = await addItem(unit, { suffix: `T16A${month}`, quantity: 1000, supplierId: supplier.id });
    const b = options.withB ? await addItem(unit, { suffix: `T16B${month}`, quantity: 500, supplierId: supplier.id }) : null;
    expect(unitKeyOf(await groupUnitOf(a.workOrder))).toBe(unitKeyOf(unit));
    const po: ItemQcPo = await seedItemOrderedPo([options.allocated]);
    await prisma.purchaseOrderItem.updateMany({ where: { id: { in: po.po_item_ids } }, data: { manual_qty: 0 } });
    await putLineOnItemOf(po.po_item_ids[0]!, a.workOrder.id);
    await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: a.workOrder.id, po_item_id: po.po_item_ids[0]!, allocated_qty: options.allocated, created_by: ACTOR } });
    await approveInOldFlow([a.workOrder.id, ...(b ? [b.workOrder.id] : [])]);
    return { unit, supplier, a, b, po };
}

describe("AC15: a moved unit locks WO A while its PO line has open quantity, then shows the floor (BR11, PU3 BR13, BR16)", () => {
    test("AC15: WO A of 400 on an ORDERED line with open quantity answers 409 for 300 and for 400; WO B of 500 goes to 0; after the line is fully received 300 answers 422 with the floor 400 and 400 saves", async () => {
        const { a, b, po } = await legacyUnitOnOrderedPo(1, { allocated: 400, withB: true });
        await moveUnits();
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: a.workOrder.id } })).status).toBe("DRAFT");

        // The ORDERED PO links WO A: both quantities answer 409 and name the PO number, and the WO stays at 1,000.
        for (const quantity of [300, 400]) {
            const refused = await saveWorkOrder(a.item.id, 1, quantity);
            expect(refused.status).toBe(409);
            const body = await errorOf(refused);
            expect(body.code).toBe("WORK_ORDER_LINKED_TO_PO");
            expect(body.details?.po_numbers).toEqual([po.po_number]);
        }
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: a.workOrder.id } })).quantity.toNumber()).toBe(1000);

        // WO B has no allocation: a stale need goes to 0.
        const lowered = await saveWorkOrder(b!.item.id, 1, 0);
        expect(lowered.status).toBe(200);
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: b!.workOrder.id } })).quantity.toNumber()).toBe(0);

        // The line is fully received: the PO no longer links the WO, and the floor of PU3 BR16 is the 400 PCS held on the PO.
        await seedItemReceipt(po, { qty: 400 });
        const below = await saveWorkOrder(a.item.id, 1, 300);
        expect(below.status).toBe(422);
        const belowBody = await errorOf(below);
        expect(belowBody.code).toBe("WORK_ORDER_BELOW_ALLOCATED");
        expect(belowBody.message).toContain("(400)");
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: a.workOrder.id } })).quantity.toNumber()).toBe(1000);
        const floor = await saveWorkOrder(a.item.id, 1, 400);
        expect(floor.status).toBe(200);
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: a.workOrder.id } })).quantity.toNumber()).toBe(400);
    }, 90_000);
});

describe("AC16: PPIC submits a moved unit, Manager SC approves, and the Draft PO gets the remainder (BR11)", () => {
    test("AC16: WO A of 1,000 with 400 on an ORDERED PO gets one Draft PO line of 600 after the submit and the approve", async () => {
        const { unit, a } = await legacyUnitOnOrderedPo(2, { allocated: 400, withB: false });
        await moveUnits();
        expect(await stageNow(unit)).toBe("DRAFT");
        expect(await draftLinesOf(a.workOrder.id)).toHaveLength(0);

        const makerId = await submitUnit(unit);
        const approved = await approveUnit(unit, makerId);

        expect(approved.status).toBe(200);
        expect(await stageNow(unit)).toBe("APPROVED");
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: a.workOrder.id } })).status).toBe("APPROVED");
        const lines = await draftLinesOf(a.workOrder.id);
        expect(lines).toHaveLength(1);
        expect(lines[0]!.ordered_qty.toNumber()).toBe(600);
        expect(lines[0]!.allocations.map((allocation) => allocation.allocated_qty.toNumber())).toEqual([600]);
        // The 400 on the ORDERED PO stays as the old flow stored it.
        const ordered = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: a.workOrder.id, po_item_id: { not: lines[0]!.id } } });
        expect(ordered.map((allocation) => allocation.allocated_qty.toNumber())).toEqual([400]);
    }, 90_000);
});

/** A legacy "Tambah ke PO" draft: one Draft PO line of 200 with an allocation of WO A, no sign-off stamp. */
async function legacyUnitWithOldDraft(month: number) {
    const supplier = await createSupplier(`d${month}`, "LOCAL");
    const unit = unitOf(month);
    const a = await addItem(unit, { suffix: `T16D${month}`, quantity: 1000, supplierId: supplier.id });
    const draft = await createPoLine({ key: `t16-draft-${month}`, supplierId: supplier.id, currency: "IDR", itemId: a.item.id, allocations: [{ workOrderId: a.workOrder.id, qty: 200 }] });
    await approveInOldFlow([a.workOrder.id]);
    return { unit, supplier, a, draft };
}

describe("E1, BR16: the move keeps a legacy draft allocation; the first approve adjusts it", () => {
    test("E1: a legacy draft allocation of 200 stays at the move, then the approve raises that line to 1,000 and adds no second line", async () => {
        const { unit, a, draft } = await legacyUnitWithOldDraft(3);
        const lineBefore = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: draft.item.id } });
        const allocationBefore = await prisma.pOWorkOrderAllocation.findFirstOrThrow({ where: { po_item_id: draft.item.id } });

        await moveUnits();

        // BR16: the release step leaves the draft, its line, and its allocation as they were.
        expect(await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: draft.item.id } })).toEqual(lineBefore);
        expect(await prisma.pOWorkOrderAllocation.findUniqueOrThrow({ where: { id: allocationBefore.id } })).toEqual(allocationBefore);
        expect(allocationBefore.recommendation_sign_off_id).toBeNull();

        const approved = await approveUnit(unit, await submitUnit(unit));

        expect(approved.status).toBe(200);
        // PU3 BR16 and BR17: the oldest draft line of the WO takes the target; the WO gets no second line.
        const lines = await draftLinesOf(a.workOrder.id);
        expect(lines.map((line) => line.id)).toEqual([draft.item.id]);
        expect(lines[0]!.po_id).toBe(draft.po.id);
        expect(lines[0]!.ordered_qty.toNumber()).toBe(1000);
        expect(lines[0]!.allocations.map((allocation) => allocation.allocated_qty.toNumber())).toEqual([1000]);
        expect(await prisma.purchaseOrderItem.count({ where: { po: { supplier_id: draft.po.supplier_id } } })).toBe(1);
    }, 90_000);
});

describe("E2: a legacy draft is not blocked by 'Menunggu revisi PPIC' while its unit sits in the moved DRAFT stage", () => {
    test("E2: the detail of the legacy draft shows no revision blocker before and after the move; a stamped allocation of the ended APPROVER row would", async () => {
        const { unit, draft } = await legacyUnitWithOldDraft(4);
        const causes = async () => {
            const detail = await resolveDetail(draft.po.slug, SYSTEM, false);
            return { causes: (detail.blockers ?? []).map((row) => row.cause), missing: (detail.completeness_missing ?? []).filter((key) => key.endsWith(".recommendation_revision")) };
        };
        expect(await causes()).toEqual({ causes: expect.not.arrayContaining(["RECOMMENDATION_IN_REVISION"]), missing: [] });

        await moveUnits();
        expect(await stageNow(unit)).toBe("DRAFT");

        expect(await causes()).toEqual({ causes: expect.not.arrayContaining(["RECOMMENDATION_IN_REVISION"]), missing: [] });

        // Positive control: the same unit, with the allocation stamped by an ended APPROVER row (the shape of a revised unit), shows the blocker.
        const ended = await prisma.recommendationSignOff.findFirstOrThrow({ where: { scope: "RM_GROUP", planning_group: "FP_LOCAL", month: 4, year: YEAR, role: "APPROVER", end_reason: "LEGACY_MOVED" } });
        await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item_id: draft.item.id }, data: { recommendation_sign_off_id: ended.id, work_order_priority: "NON_PRIORITY" } });
        const control = await causes();
        expect(control.causes).toContain("RECOMMENDATION_IN_REVISION");
        expect(control.missing).toHaveLength(1);
    }, 90_000);
});
