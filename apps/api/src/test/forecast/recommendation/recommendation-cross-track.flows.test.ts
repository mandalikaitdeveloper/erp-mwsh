import { afterAll, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { ResponseApproversSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import {
    ResponseRecommendationDraftPoListSchema, ResponseRecommendationHistoryListSchema, ResponseRecommendationUnitSchema,
    type ResponseRecommendationHistoryRowDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import * as s3Lib from "../../../lib/s3.js";
import { loadUnitContent, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { loadApprovers } from "../../../modules/application/forecast/internal/sign-off/sign-off.shared.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { markLegacyUnits, unitShape } from "../../fixtures/recommendation-units.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { approveRequestInit, completeDraftForGate } from "../../purchase/po/po-gate.fixture.js";
import { cleanupDeleteFlow, deleteDraftRequest, makeRecommendationDraft } from "../../purchase/po/recommendation-approval/recommendation-approval.delete.fixtures.js";
import { draftPosOf, only, refOf, waitingUnit } from "../../purchase/po/recommendation-approval/recommendation-approval.fixtures.js";
import { cleanupCoverage } from "../../qc/incoming/incoming.coverage.fixture.js";
import { discontinueUnit, openQtyOfPoLine } from "../sign-off/recommendation-flow.fixtures.js";
import {
    approve as approveWorkOrderRow, createItemRm, createSigner, createWorkOrder, submitUnitsOf, type SignerFixture,
} from "../sign-off/sign-off.fixtures.js";
import { dataOf, getJson, postJson, tokenFor } from "../sign-off/sign-off.route-helpers.js";
import { stageNow, unitBody } from "./recommendation.action.fixtures.js";
import { postRevise, reviseBody } from "./recommendation.revise.fixtures.js";
import { BASE, unitUrl } from "./recommendation.fixtures.js";
import { cancelRemainderResponseForTest } from "../../fixtures/cancel-remainder.js";

// T77 (integration, BE): the other flows of N17 end to end through the real endpoints on the merged branch (plan T77, PJ5, PJ6).
// Each flow starts from a real approve or from the fixtures of the legacy units, then uses only routes. No sleep decides an order.
// The new-flow units are Discontinue units of 2078; the legacy units sit in 2077 (the main RM group FP_LOCAL and Discontinue).
//   M77-1  AC47            the creation row of the replace            M77-5  legacy approve identity (PO4)   both approve routes
//   M77-2  AC41 history    the deleted rows of the history            M77-6  AC8b approve clause             the fingerprint check
//   M77-3  AC15c           the Priority of the draft-pos read         M77-7  AC8b reject clause              the reject fingerprint
//   M77-4  AC27e           the two boxes and the approver filter
const YEAR = 2078;
const LEGACY_YEAR = 2077;
const APPROVE_URL = "/api/app/purchase/po/recommendation-approval/approve";
const SUBMIT_URL = `${BASE}/submit`;

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
afterAll(() => mock.restore());

let ppicToken: string;
let approveToken: string;
let deleteToken: string;
let writeToken: string;
let submitterToken: string;
let correctorToken: string;
let readToken: string;
let superToken: string;

async function cleanup() {
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
    await prisma.recommendationUnitEvent.deleteMany({ where: { year: { in: [YEAR, LEGACY_YEAR] } } });
    await cleanupCoverage();
    await cleanupDeleteFlow();
}
beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: "t77.flows@wosg.test" });
});
beforeEach(async () => {
    await cleanup();
    const ppic = await createSigner("t77-ppic");
    const manager = await createSigner("t77-manager");
    const purchaser = await createSigner("t77-purchaser");
    const corrector = await createSigner("t77-corrector");
    const reader = await createSigner("t77-reader");
    ppicToken = await tokenFor(ppic, ["forecast:rm:submit", "forecast:rm:workorder-write", "forecast:rm:read", "prodev:read"]);
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
    deleteToken = await tokenFor(purchaser, ["purchase:po:local:delete"]);
    writeToken = await tokenFor(purchaser, ["purchase:po:local:write"]);
    // The submitter holds the order key and the approve key; the corrector holds the approve key only (as in T76).
    submitterToken = await tokenFor(purchaser, ["purchase:po:local:order", "purchase:po:local:approve"]);
    correctorToken = await tokenFor(corrector, ["purchase:po:local:approve", "purchase:po:local:read"]);
    readToken = await tokenFor(reader, ["forecast:rm:read", "prodev:read", "purchase:po:local:read"]);
});
afterAll(cleanup);

const authed = (token: string, body?: unknown) => ({
    headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
type ErrorBody = { code?: string; message?: string; details?: Record<string, unknown> };
const errorOf = async (res: Response) => (await res.json()) as ErrorBody;

/** The path of the Recommendation reads for one unit (`GET unit`, `GET unit/history`, `GET unit/draft-pos`). */
const readUrl = (path: "unit" | "unit/history" | "unit/draft-pos", unit: SignOffUnit): string => unitUrl(unit).replace(`${BASE}/unit`, `${BASE}/${path}`);

async function historyOf(unit: SignOffUnit): Promise<ResponseRecommendationHistoryRowDTO[]> {
    const res = await getJson(`${readUrl("unit/history", unit)}&take=100`, readToken);
    expect(res.status).toBe(200);
    return ResponseRecommendationHistoryListSchema.parse(await dataOf(res)).items;
}
async function draftPosRead(unit: SignOffUnit) {
    const res = await getJson(`${readUrl("unit/draft-pos", unit)}&take=100`, readToken);
    expect(res.status).toBe(200);
    return ResponseRecommendationDraftPoListSchema.parse(await dataOf(res)).items;
}
const creationRows = (poSlug: string) => prisma.recommendationUnitEvent.findMany({ where: { event_type: "DRAFT_PO_CREATED", po_slug: poSlug }, orderBy: { id: "asc" } });

/** The stored draft as a replace body that keeps every line and allocation (the shape of the T40 replace tests). */
async function keepBody(poId: string) {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({
        where: { id: poId },
        include: { supplier: { select: { slug: true } }, items: { include: { allocations: true }, orderBy: { created_at: "asc" } } },
    });
    return {
        supplier_slug: po.supplier.slug, po_date: po.po_date.toISOString().slice(0, 10), expected_version: po.version,
        items: po.items.map((line) => ({
            item_id: line.item_id as string, unit_id: line.unit_id as number, ordered_qty: line.ordered_qty.toNumber(), manual_qty: line.manual_qty.toNumber(),
            ...(line.manual_reason === null ? {} : { manual_reason: line.manual_reason }), unit_price: line.unit_price.toNumber(),
            allocations: line.allocations.map((allocation) => ({ work_order_id: allocation.work_order_id, allocated_qty: allocation.allocated_qty.toNumber() })),
        })),
    };
}
const replaceRequest = (slug: string, body: unknown) => app.request(`/api/app/purchase/po/${slug}`, { method: "PUT", ...authed(writeToken, body) });
const storedAllocations = async (poId: string) => (await prisma.pOWorkOrderAllocation.findMany({
    where: { po_item: { po_id: poId } }, orderBy: [{ work_order_id: "asc" }, { id: "asc" }],
    select: { work_order_id: true, allocated_qty: true, recommendation_sign_off_id: true, work_order_priority: true },
})).map((row) => ({ ...row, allocated_qty: row.allocated_qty.toNumber() }));
const currentVersion = async (poId: string) => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { version: true } })).version;

// ---------------------------------------------------------------------------------------------------------------------
// AC47 and AC41: the Draft PO history of a unit
// ---------------------------------------------------------------------------------------------------------------------

describe("AC47: the history of a Draft PO that the approve made, Purchase replaced, and Purchase deleted (BR12, BR17, BR22)", () => {
    useApprovalRelease();

    test("AC47 / M77-1: Given an approve that made a Draft PO, a replace that keeps the allocation, and a delete with a reason, the history shows one 'Draft PO dibuat' row with the original time and one 'Draft PO dihapus' row with the sent reason", async () => {
        const draft = await makeRecommendationDraft({ year: YEAR, months: [1], approveToken });
        const unit = discontinueUnit(1, YEAR);
        const created = only(await creationRows(draft.po.slug));
        const allocationsBefore = await storedAllocations(draft.po.id);
        expect(allocationsBefore).toHaveLength(1);

        // The replace keeps the allocation: 200, the same WO, quantity, APPROVER link, and Priority (the row id is new), and no new or changed creation row.
        const replaced = await replaceRequest(draft.po.slug, await keepBody(draft.po.id));
        expect(replaced.status).toBe(200);
        expect(await storedAllocations(draft.po.id)).toEqual(allocationsBefore);
        const afterReplace = await creationRows(draft.po.slug);
        expect(afterReplace).toHaveLength(1);
        expect(afterReplace[0]!.occurred_at.getTime()).toBe(created.occurred_at.getTime());

        // The delete with a reason (route), at the version that the replace left.
        const deleted = await deleteDraftRequest(draft.po.slug, { expected_version: await currentVersion(draft.po.id), reason: "Salah supplier" }, deleteToken);
        expect(deleted.status).toBe(200);
        expect(await prisma.purchaseOrder.count({ where: { id: draft.po.id } })).toBe(0);

        const history = await historyOf(unit);
        const createdRows = history.filter((row) => row.event === "DRAFT_PO_CREATED");
        const deletedRows = history.filter((row) => row.event === "DRAFT_PO_DELETED");
        expect(createdRows).toHaveLength(1);
        expect(createdRows[0]!.occurred_at.getTime()).toBe(created.occurred_at.getTime());
        expect(createdRows[0]!).toMatchObject({ po_slug: draft.po.slug, note: null });
        expect(deletedRows).toHaveLength(1);
        expect(deletedRows[0]!).toMatchObject({ po_slug: draft.po.slug, note: "Salah supplier" });
        expect(deletedRows[0]!.occurred_at.getTime()).toBeGreaterThan(created.occurred_at.getTime());
        // The creation row in the table is as the approve wrote it.
        const stored = only(await creationRows(draft.po.slug));
        expect(stored.id).toBe(created.id);
        expect(stored.occurred_at.getTime()).toBe(created.occurred_at.getTime());
    }, 90_000);
});

describe("AC41: the history after the real delete of a Recommendation Draft PO (BR17, BR22, BR28)", () => {
    useApprovalRelease();

    test("AC41 history clause / M77-2: Given a Draft PO of two units, a replace that drops the allocation answers 409 and the history shows no deleted row; after the real delete with a reason, the history of each unit shows the deleted draft with its reason", async () => {
        const draft = await makeRecommendationDraft({ year: YEAR, months: [2, 3], approveToken });
        const months = [2, 3];
        const supplierName = draft.supplier.name;

        // The first clause of AC41: the replace that drops the Recommendation allocation is refused, and nothing is deleted.
        const kept = await keepBody(draft.po.id);
        const dropped = await replaceRequest(draft.po.slug, {
            ...kept, items: kept.items.map((line) => ({ ...line, manual_qty: line.ordered_qty, manual_reason: "Tanpa alokasi", allocations: [] })),
        });
        expect(dropped.status).toBe(409);
        expect((await errorOf(dropped)).code).toBe("RECOMMENDATION_ALLOCATION_LOCKED");
        expect(await prisma.purchaseOrder.count({ where: { id: draft.po.id } })).toBe(1);
        for (const month of months) {
            expect((await historyOf(discontinueUnit(month, YEAR))).filter((row) => row.event === "DRAFT_PO_DELETED")).toEqual([]);
        }

        // The real delete with a reason: one deleted row per unit, with the reason, the slug, and the supplier name.
        const deleted = await deleteDraftRequest(draft.po.slug, { expected_version: await currentVersion(draft.po.id), reason: "Supplier berubah" }, deleteToken);
        expect(deleted.status).toBe(200);
        for (const month of months) {
            const rows = (await historyOf(discontinueUnit(month, YEAR))).filter((row) => row.event === "DRAFT_PO_DELETED");
            expect(rows).toHaveLength(1);
            expect(rows[0]!).toMatchObject({ po_slug: draft.po.slug, note: "Supplier berubah", supplier_name: supplierName });
        }
        expect(await prisma.recommendationUnitEvent.count({ where: { event_type: "DRAFT_PO_DELETED", po_slug: draft.po.slug } })).toBe(2);
    }, 90_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// AC15c: the Priority snapshot after the real PO close, the revise, and a Priority write
// ---------------------------------------------------------------------------------------------------------------------

describe("AC15c: the line keeps PRIORITY after the PO closes, the unit is revised, and PPIC sets the WO to NON_PRIORITY (BR11)", () => {
    useApprovalRelease();

    test("AC15c / M77-3: Given a Draft PO of a PRIORITY WO that Purchase submits, approves, and cancels in full, after the revise and a real Priority write, GET unit/draft-pos and the PO detail still show PRIORITY", async () => {
        const supplier = await createSupplier("p77", "LOCAL");
        const unit = discontinueUnit(4, YEAR);
        const waiting = await waitingUnit(unit, [{ suffix: "T77P", quantity: 5, supplierId: supplier.id, priority: "PRIORITY" }]);
        const workOrder = waiting.items[0]!.workOrder;

        // The approve creates the Draft PO; its allocation stores the Priority of the WO now.
        const approved = await postJson(APPROVE_URL, { idempotency_key: crypto.randomUUID(), grouping: "MERGE", units: [waiting.entry] }, approveToken);
        expect(approved.status).toBe(200);
        const po = only(await draftPosOf(supplier.id));
        const line = only(po.items);
        expect(line.allocations.map((allocation) => allocation.work_order_priority)).toEqual(["PRIORITY"]);

        // Purchase submits the draft, a second account approves it, and the full open quantity is cancelled through the route.
        await completeDraftForGate(po.slug);
        const submitted = await app.request(`/api/app/purchase/po/${po.slug}/submit`, { method: "POST", ...authed(submitterToken, { expected_version: po.version, idempotency_key: crypto.randomUUID() }) });
        expect(submitted.status).toBe(200);
        const pending = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true, status: true } });
        expect(pending.status).toBe("PENDING_APPROVAL");
        const ordered = await app.request(`/api/app/purchase/po/${po.slug}/approve`, approveRequestInit(correctorToken, { expected_version: pending.version }));
        expect(ordered.status).toBe(200);
        const open = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true, status: true } });
        expect(open.status).not.toBe("DRAFT");
        // T14 (BR23): the cancel endpoint stores a request; the effect runs through the core of the approve.
        const cancelled = await cancelRemainderResponseForTest(po.slug, {
            expected_version: open.version, reason: "Supplier kurang stok",
            cancellations: [{ item_slug: line.slug, cancel_qty: 5, manual_cancel_qty: 0, cancel_unit: "LINE", allocation_cancellations: [{ work_order_id: workOrder.id, cancel_qty: 5 }] }],
        });
        expect(cancelled.status).toBe(200);
        expect(await openQtyOfPoLine(line.id)).toBe(0);
        const stamped = only(await prisma.pOWorkOrderAllocation.findMany({ where: { po_item_id: line.id } }));
        expect(stamped).toMatchObject({ work_order_id: workOrder.id, work_order_priority: "PRIORITY" });
        expect(stamped.cancelled_qty.toNumber()).toBe(5);

        // The Priority write on an APPROVED unit answers 409 (flow.md → Stages): the control before the revise.
        const priorityBody = async (priority: "PRIORITY" | "NON_PRIORITY") => ({
            unit: unitBody(unit), priority,
            rows: [{ work_order_id: workOrder.id, expected_version: (await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id }, select: { version: true } })).version }],
        });
        const refused = await app.request(`${BASE}/work-orders/priority`, { method: "PATCH", ...authed(ppicToken, await priorityBody("NON_PRIORITY")) });
        expect(refused.status).toBe(409);
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id } })).priority).toBe("PRIORITY");

        // The revise (the PO is closed), then the real Priority write to NON_PRIORITY.
        const approver = await prisma.recommendationSignOff.findFirstOrThrow({ where: { ...unitShape(unit), role: "APPROVER", ended_at: null } });
        const revised = await postRevise(reviseBody(unit, approver.id), ppicToken);
        expect(revised.status).toBe(200);
        expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
        const written = await app.request(`${BASE}/work-orders/priority`, { method: "PATCH", ...authed(ppicToken, await priorityBody("NON_PRIORITY")) });
        expect(written.status).toBe(200);
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id } })).priority).toBe("NON_PRIORITY");

        // The draft-pos read and the PO detail show the snapshot, not the Priority of the WO now.
        const rows = await draftPosRead(unit);
        expect(rows.map((row) => [row.work_order_id, row.work_order_priority, row.allocated_qty, row.po_slug])).toEqual([[workOrder.id, "PRIORITY", 5, po.slug]]);
        const detail = await app.request(`/api/app/purchase/po/${po.slug}`, { headers: { Authorization: `Bearer ${readToken}` } });
        expect(detail.status).toBe(200);
        const detailBody = await dataOf<{ recommendation_lines?: Record<string, { priority: string }> }>(detail);
        expect(detailBody.recommendation_lines?.[line.slug]?.priority).toBe("PRIORITY");
        expect((await prisma.pOWorkOrderAllocation.findUniqueOrThrow({ where: { id: stamped.id } })).work_order_priority).toBe("PRIORITY");
    }, 120_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// AC27e: the approvers read and the unit read for the same finished and unfinished legacy units
// ---------------------------------------------------------------------------------------------------------------------

const MONTH = 11;
const APPROVERS_URL = `/api/app/purchase/po/candidates/general/local/approvers?month=${MONTH}&year=${LEGACY_YEAR}`;
const MAIN: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", month: MONTH, year: LEGACY_YEAR };
const SHOWN = discontinueUnit(MONTH, LEGACY_YEAR);

/** The MAKER and APPROVER rows of the main unit, signed on its current content, each with its own signature row (the fixture of T48, PQ4). */
async function signMain(maker: SignerFixture, approver: SignerFixture): Promise<void> {
    await markLegacyUnits([MAIN]);
    const { fingerprint } = await loadUnitContent(prisma, MAIN);
    const base = { ...unitShape(MAIN), fingerprint };
    const makerRow = await prisma.recommendationSignOff.create({
        data: { ...base, role: "MAKER", signer_account_id: maker.accountId, signer_email: maker.email, signer_name: maker.name, user_signature_id: maker.signatureId },
    });
    await prisma.recommendationSignOff.create({
        data: { ...base, role: "APPROVER", maker_sign_off_id: makerRow.id, signer_account_id: approver.accountId, signer_email: approver.email, signer_name: approver.name, user_signature_id: approver.signatureId },
    });
}

/**
 * Main RM group A (FP_LOCAL) with a WO that `filtered` approved, and open legacy unit B (Discontinue) with a WO that `shown` approved. The two
 * approvers are two accounts. Unit A holds the box rows of `maker` and `approver`, each with an active signature (PQ4).
 */
async function legacyScenario() {
    const who = {
        maker: await createSigner("BoxMaker", { signature: true }),
        approver: await createSigner("BoxApprover", { signature: true }),
        shown: await createSigner("ApprovedShown", { signature: true }),
        filtered: await createSigner("ApprovedFiltered", { signature: true }),
    };
    const itemA = await createItemRm("T77A", "FP_LOCAL");
    const itemB = await createItemRm("T77B", "FP_LOCAL");
    const period = { month: MONTH, year: LEGACY_YEAR };
    const woA = await approveWorkOrderRow((await createWorkOrder(itemA.id, 100, { period })).id, who.filtered);
    const woB = await approveWorkOrderRow((await createWorkOrder(itemB.id, 100, { period, source: "DISCONTINUE" })).id, who.shown);
    await signMain(who.maker, who.approver);
    await submitUnitsOf([woB.id]);
    return { who, itemA, itemB, woA, woB };
}

let lineCounter = 0;
/** Allocates the whole WO of an item on a PO line of its preferred supplier: the legacy unit of the WO is then finished (BR27). */
async function finishUnitOf(itemId: string, workOrderId: number): Promise<void> {
    const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId, is_preferred: true } });
    lineCounter += 1;
    await createPoLine({ key: `t77f${lineCounter}`, supplierId: link.supplier_id, currency: "IDR", itemId, allocations: [{ workOrderId, qty: 100 }] });
}

const approversRead = (token: string) => app.request(APPROVERS_URL, { headers: { Authorization: `Bearer ${token}` } });
async function approversOf(token: string) {
    const res = await approversRead(token);
    expect(res.status).toBe(200);
    const text = await res.text();
    return { data: ResponseApproversSchema.parse((JSON.parse(text) as { data: unknown }).data), text };
}
async function unitRead(unit: SignOffUnit) {
    const res = await getJson(readUrl("unit", unit), readToken);
    expect(res.status).toBe(200);
    return ResponseRecommendationUnitSchema.parse(await dataOf(res));
}

describe("AC27e: the approvers read and the unit read for the same legacy units (BR20, BR27)", () => {
    useApprovalRelease();

    test("AC27e / M77-4: Given main RM group A and unit B are unfinished legacy units, then both boxes hold the names and the URLs of A, both approvers show, and GET unit answers legacy_finished false for both", async () => {
        const { who, woA, woB } = await legacyScenario();
        // The two WOs have two approved_by accounts, and an unfiltered call holds both before the route assertion (PR3).
        const both = await prisma.$transaction((tx) => loadApprovers(tx, [woA.id, woB.id]));
        expect(both.map((row) => row.email).sort()).toEqual([who.filtered.email, who.shown.email].sort());

        const token = await tokenFor(who.shown, ["purchase:po:local:read"]);
        const { data } = await approversOf(token);

        expect(data.sign_off).toMatchObject({ status: "VALID", signer_name: who.maker.name, signature_url: `https://cdn.test/${who.maker.signatureKey}` });
        expect(data.approver_sign_off).toMatchObject({ signer_name: who.approver.name, signature_url: `https://cdn.test/${who.approver.signatureKey}` });
        expect(data.approvers.map((row) => row.email).sort()).toEqual([who.filtered.email, who.shown.email].sort());
        expect(data.units.map((unit) => unit.key).sort()).toEqual(["DISCONTINUE", "FP_LOCAL"]);
        expect(await unitRead(MAIN)).toMatchObject({ flow: "LEGACY", legacy_finished: false });
        expect(await unitRead(SHOWN)).toMatchObject({ flow: "LEGACY", legacy_finished: false });
    }, 90_000);

    test("AC27e / M77-4: Given A is open and then finished, the two reads differ: A open fills both boxes, A finished empties both boxes and drops its approver, the entry of open unit B stays, and GET unit says legacy_finished true for A and false for B", async () => {
        const { who, itemA, woA, woB } = await legacyScenario();
        const token = await tokenFor(who.shown, ["purchase:po:local:read"]);
        const names = [who.maker.name, who.approver.name, who.maker.signatureKey ?? "", who.approver.signatureKey ?? ""];

        // Read 1: A open. Both boxes hold the signers and the URLs of A.
        const first = await approversOf(token);
        expect(first.data.sign_off).toMatchObject({ status: "VALID", signer_name: who.maker.name });
        expect(first.data.approver_sign_off).toMatchObject({ signer_name: who.approver.name });
        expect(first.data.approvers.map((row) => row.email).sort()).toEqual([who.filtered.email, who.shown.email].sort());
        expect(await unitRead(MAIN)).toMatchObject({ flow: "LEGACY", legacy_finished: false });

        // A is finished: every WO of A is fully allocated.
        await finishUnitOf(itemA.id, woA.id);

        // Read 2: both boxes lose A, the approver of the WO of A is absent, the entry of open unit B stays (PU3, P4-R18-F1).
        const second = await approversOf(token);
        expect(second.data.sign_off).toMatchObject({ status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null });
        expect(second.data.approver_sign_off).toBeNull();
        expect(second.data.units.map((unit) => unit.key)).toEqual(["DISCONTINUE"]);
        expect(second.data.approvers.map((row) => row.email)).toEqual([who.shown.email]);
        for (const text of names.filter((text) => text !== "")) expect(second.text).not.toContain(text);
        expect(second.text).not.toContain(who.filtered.name);
        expect(second.text).not.toContain(who.filtered.email);
        expect(await unitRead(MAIN)).toMatchObject({ flow: "LEGACY", legacy_finished: true });
        expect(await unitRead(SHOWN)).toMatchObject({ flow: "LEGACY", legacy_finished: false });
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: woB.id } })).status).toBe("APPROVED");
    }, 90_000);

    test("AC27e: Given main group A is a unit of the new flow with an active MAKER and APPROVER row, then A is absent from approvers and units, no signer name or URL of A appears, the approver of its WO is absent, and GET unit reads the new flow", async () => {
        const { who } = await legacyScenario();
        await prisma.recommendationLegacyUnit.deleteMany({ where: unitShape(MAIN) });
        const token = await tokenFor(who.shown, ["purchase:po:local:read"]);

        const { data, text } = await approversOf(token);

        expect(data.sign_off).toMatchObject({ status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null });
        expect(data.approver_sign_off).toBeNull();
        expect(data.units.map((unit) => unit.key)).toEqual(["DISCONTINUE"]);
        expect(data.approvers.map((row) => row.email)).toEqual([who.shown.email]);
        for (const value of [who.maker.name, who.approver.name, who.maker.signatureKey ?? "", who.approver.signatureKey ?? "", who.filtered.name]) expect(text).not.toContain(value);
        expect(await unitRead(MAIN)).toMatchObject({ flow: "RECOMMENDATION", legacy_finished: null });
        expect(await unitRead(SHOWN)).toMatchObject({ flow: "LEGACY", legacy_finished: false });
    }, 90_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// The single legacy approve through both routes (PO4)
// ---------------------------------------------------------------------------------------------------------------------

describe("the legacy single approve stores the APPROVED row with the unit identity through both routes (BR20, BR22, A29, PO4)", () => {
    useApprovalRelease();

    /** A DRAFT General WO of a FP_LOCAL item in a DIAJUKAN legacy unit of `month`. */
    async function submittedLegacyWorkOrder(key: string, month: number) {
        const item = await createItemRm(key, "FP_LOCAL");
        const workOrder = await createWorkOrder(item.id, 100, { period: { month, year: LEGACY_YEAR } });
        await submitUnitsOf([workOrder.id]);
        return { item, workOrder };
    }
    const approvedRow = (workOrderId: number) => prisma.rMWorkOrderChange.findFirstOrThrow({ where: { work_order_id: workOrderId, type: "APPROVED" } });
    const IDENTITY = { unit_scope: "RM_GROUP", unit_planning_group: "FP_LOCAL", unit_prodev_projection_id: null };

    test("PO4 / M77-5: Given a DIAJUKAN legacy unit, the Kandidat WO single approve answers 200 and its APPROVED row holds the unit identity of the main RM group", async () => {
        const approver = await createSigner("t77-cand-approver", { signature: true });
        const token = await tokenFor(approver, ["purchase:po:local:candidate-approve"]);
        const { item, workOrder } = await submittedLegacyWorkOrder("T77K", 1);

        const res = await postJson(`/api/app/purchase/po/candidates/general/local/${item.id}/work-order/approve`, {
            month: 1, year: LEGACY_YEAR, work_order_id: workOrder.id, expected_version: workOrder.version,
        }, token);

        expect(res.status).toBe(200);
        expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id } })).toMatchObject({ status: "APPROVED", approved_by: approver.email });
        expect(await approvedRow(workOrder.id)).toMatchObject({ ...IDENTITY, month: 1, year: LEGACY_YEAR });
    }, 90_000);

    test("PO4 / M77-5: Given a DIAJUKAN legacy unit, the Forecast RM approve answers 200 and its APPROVED row holds the unit identity of the main RM group", async () => {
        const approver = await createSigner("t77-rm-approver", { signature: true });
        const token = await tokenFor(approver, ["purchase:po:local:candidate-approve"]);
        const { item, workOrder } = await submittedLegacyWorkOrder("T77R", 2);

        const res = await postJson(`/api/app/forecast/rm/workorder/${item.id}/approve`, {
            month: 2, year: LEGACY_YEAR, work_order_id: workOrder.id, expected_version: workOrder.version,
        }, token);

        expect(res.status).toBe(200);
        expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id } })).toMatchObject({ status: "APPROVED", approved_by: approver.email });
        expect(await approvedRow(workOrder.id)).toMatchObject({ ...IDENTITY, month: 2, year: LEGACY_YEAR });
    }, 90_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// AC8b: a unit that changed under the lock, the approve refused, then the reject
// ---------------------------------------------------------------------------------------------------------------------

describe("AC8b: the approve and the reject of one unit whose content changed after level 1 (BR7, BR13)", () => {
    useApprovalRelease();

    test("AC8b / M77-6, M77-7: Given a WAITING_APPROVAL unit whose WO a direct update changed, the approve with the current fingerprint answers 409 SIGN_OFF_STALE and stores nothing; the reject with the same fingerprint sets the unit to REVISION_REQUIRED", async () => {
        const supplier = await createSupplier("c77", "LOCAL");
        const unit = discontinueUnit(5, YEAR);
        const waiting = await waitingUnit(unit, [{ suffix: "T77C", quantity: 5, supplierId: supplier.id }]);
        const workOrder = waiting.items[0]!.workOrder;
        expect(await stageNow(unit)).toBe("WAITING_APPROVAL");

        // A path that ignores the lock changes the WO: the content now differs from the MAKER fingerprint.
        await prisma.rMWorkOrder.update({ where: { id: workOrder.id }, data: { quantity: 7, version: { increment: 1 } } });
        const fingerprintNow = (await loadUnitContent(prisma, unit)).fingerprint;
        expect(fingerprintNow).not.toBe(waiting.fingerprint);
        const before = {
            signOffs: await prisma.recommendationSignOff.findMany({ where: unitShape(unit), orderBy: { seq: "asc" } }),
            workOrder: await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id } }),
            pos: await prisma.purchaseOrder.count({ where: { supplier_id: supplier.id } }),
            allocations: await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: workOrder.id } }),
            events: await prisma.recommendationUnitEvent.count({ where: { year: YEAR } }),
            changes: await prisma.rMWorkOrderChange.count({ where: { work_order_id: workOrder.id } }),
        };

        // The approve with the current fingerprint (a reload) is stale: the MAKER fingerprint differs from the unit now.
        const entry: RecommendationApproveEntryDTO = { mode: "SIGNED", unit: refOf(unit), fingerprint: fingerprintNow, maker_sign_off_id: waiting.makerId };
        const refused = await postJson(APPROVE_URL, { idempotency_key: crypto.randomUUID(), grouping: "MERGE", units: [entry] }, approveToken);
        expect(refused.status).toBe(409);
        expect((await errorOf(refused)).code).toBe("SIGN_OFF_STALE");
        expect(await prisma.recommendationSignOff.findMany({ where: unitShape(unit), orderBy: { seq: "asc" } })).toEqual(before.signOffs);
        expect(await prisma.recommendationSignOff.count({ where: { ...unitShape(unit), role: "APPROVER" } })).toBe(0);
        expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id } })).toEqual(before.workOrder);
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplier.id } })).toBe(before.pos);
        expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: workOrder.id } })).toBe(before.allocations);
        expect(await prisma.recommendationUnitEvent.count({ where: { year: YEAR } })).toBe(before.events);
        expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: workOrder.id } })).toBe(before.changes);
        expect(await stageNow(unit)).toBe("WAITING_APPROVAL");

        // The reject with the same fingerprint does not need the MAKER fingerprint: the unit goes to REVISION_REQUIRED (BR13).
        const rejected = await postJson(`${BASE}/reject`, {
            idempotency_key: crypto.randomUUID(), reason: "Qty berubah setelah diajukan",
            units: [{ unit: unitBody(unit), fingerprint: fingerprintNow, maker_sign_off_id: waiting.makerId }],
        }, approveToken);
        expect(rejected.status).toBe(200);
        expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
        const maker = await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: waiting.makerId } });
        expect(maker).toMatchObject({ end_reason: "REJECTED", end_note: "Qty berubah setelah diajukan" });
        expect(maker.ended_at).not.toBeNull();
        expect(await prisma.recommendationSignOff.count({ where: { ...unitShape(unit), role: "APPROVER" } })).toBe(0);
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplier.id } })).toBe(0);
    }, 90_000);
});
