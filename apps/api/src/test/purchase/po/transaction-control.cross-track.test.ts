import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { findLinkedPoNumbers } from "../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import { fetchItemWorkOrderUnboughtMap, OPEN_PO_STATUS } from "../../../modules/application/forecast/rm/internal/rm-open-po.shared.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { signedFile } from "../../fixtures/signed-document.js";
import { stageNow } from "../../forecast/recommendation/recommendation.action.fixtures.js";
import { KEY, cleanupT27, tokenWith } from "../../forecast/recommendation/recommendation.fixtures.js";
import { approvedUnit, postRevise, reviseBody } from "../../forecast/recommendation/recommendation.revise.fixtures.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";
import { raceBehindPoLock } from "../../qc/incoming/incoming.coverage.fixture.js";
import { QC_INCOMING_KEYS } from "../../qc/incoming/incoming.fixture.js";
import { BASE as INCOMING_BASE, receivePayload, sendReceive } from "../../qc/incoming/incoming.routes.fixture.js";
import { cleanupQcItemFixture, seedItemQcContext, shipToQc } from "../../qc/qc-item.fixture.js";
import { cleanupQcRows } from "../../qc/qc.fixture.js";
import { cleanupTracking } from "../tracking/tracking.fixture.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { approveForm as approveFixtureForm, completeDraftForGate, submitRequestInit } from "./po-gate.fixture.js";
import { RETURN_ACTOR, cleanupReturnFixtures, seedReturnDraft } from "./work-order-return/work-order-return.fixture.js";
import { cleanupItemQcPos, seedItemOrderedPo, type ItemQcPo } from "./po-item-qc.fixture.js";
import { cleanupApproveFlow } from "./recommendation-approval/recommendation-approval.fixtures.js";
import { poItemFixture } from "./po-item.fixture.js";
import { createSupplier } from "../../fixtures/legacy-move.fixture.js";
import { cleanupRecipientAccounts, seedRecipientAccount } from "./payment/payment.fixture.js";
import { addItem, signedEntry } from "./recommendation-approval/recommendation-approval.fixtures.js";
import { createSigner } from "../../forecast/sign-off/sign-off.fixtures.js";
import { dataOf as unitDataOf, postJson, tokenFor } from "../../forecast/sign-off/sign-off.route-helpers.js";
import { fingerprintNow, lifecycleNow, unitBody } from "../../forecast/recommendation/recommendation.action.fixtures.js";

// T73 (be-integration, BE; BR15, BR16, BR17, BR21, BR22, BR27; AC22, AC37, AC40, AC43, AB6, AB7; PU2 BR25 to BR27): the cross-track
// proofs of the transaction control slice that no single track shows alone. Every case goes through the HTTP routes of the merged
// branch (`app.request`), so the middleware, the validators, the locks, and the logs run as in production. The race cases hold the PO
// row from a second connection, start the first request (it queues), then the second, then release the lock, so the lock queue
// decides the order (L379, L679). The service rules and the single-track reads have their own files in the track folders.
// bun test --serial src/test/purchase/po/transaction-control.cross-track.test.ts

const PO = "/api/app/purchase/po";
const REQUESTER = "txc-requester@test.local";
const APPROVER = "txc-approver@test.local";
const SUBMITTER = "txc-submitter@test.local";
const RECEIVER = "txc-receiver@test.local";
const ACTORS = [REQUESTER, APPROVER, SUBMITTER, RECEIVER];
const REASON = "Revisi lintas track";
const mine = { po: { supplier: { code: { startsWith: "PIQC-S-" } } } };
const fixture = poItemFixture("PIQC-");

const staff = (perms: string[], email: string) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const tokens = { requester: "", approver: "", submitter: "", receiver: "", revise: "" };
beforeAll(async () => {
    tokens.requester = await staff([PERMISSIONS.purchase.localAmend, PERMISSIONS.purchase.localOrder, PERMISSIONS.purchase.localRead], REQUESTER);
    tokens.approver = await staff([PERMISSIONS.purchase.localApprove, PERMISSIONS.purchase.localRead], APPROVER);
    tokens.submitter = await staff([PERMISSIONS.purchase.localOrder, PERMISSIONS.purchase.localRead], SUBMITTER);
    tokens.receiver = await staff([...QC_INCOMING_KEYS, PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReceive], RECEIVER);
    tokens.revise = await tokenWith([KEY.submit]);
});

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: mine });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: mine });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: mine });
    await prisma.purchaseOrderChange.deleteMany({ where: mine });
    await prisma.purchaseOrderRevision.deleteMany({ where: mine });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: mine } });
    await prisma.purchaseOrderCharge.deleteMany({ where: mine });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: mine });
    await cleanupQcRows();
    await cleanupTracking();
    await cleanupQcItemFixture();
    await cleanupItemQcPos();
    await cleanupApproveFlow();
    await cleanupT27();
    await cleanupUnitFixtures();
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
    await cleanupReturnFixtures();
    await prisma.rMWorkOrderChange.deleteMany({ where: { created_by: { in: [...ACTORS, "recommendation.t27@wosg.test"] } } });
    await prisma.loggingActivity.deleteMany({ where: { OR: [{ email: { in: [...ACTORS, RETURN_ACTOR] } }, { description: { startsWith: "Revise Recommendation unit" } }] } });
}
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

const key = () => crypto.randomUUID();
const auth = (token: string): Record<string, string> => ({ Authorization: `Bearer ${token}` });
const json = (token: string, method: string, path: string, body: unknown) =>
    app.request(path, { method, headers: { "content-type": "application/json", ...auth(token) }, body: JSON.stringify(body) });
const approveForm = async (token: string, poSlug: string, revisionSlug: string, approveKey: string = key(), withB = false): Promise<Response> => {
    const form = new FormData();
    form.append("idempotency_key", approveKey);
    form.append("document", signedFile("pdf", { size: 200 }));
    if (withB) form.append("document_b", signedFile("pdf", { size: 220 }));
    return app.request(`${PO}/${poSlug}/revisions/${revisionSlug}/approve`, { method: "POST", headers: auth(token), body: form });
};
const dataOf = async <T>(res: Response, status = 200): Promise<T> => {
    const text = await res.text();
    expect(`${res.status} ${res.status === status ? "" : text}`.trim()).toBe(`${status}`);
    return (JSON.parse(text) as { data: T }).data;
};
const codeOf = async (res: Response): Promise<string | undefined> => ((await res.json()) as { code?: string }).code;

/** An ORDERED item PO of one line: 1,000 at 10,000 (total 10,000,000), ETA 2027-02-01, with an optional list of terms. */
async function seed(terms: Array<{ percent: number; amount: number; due: string }> = []): Promise<ItemQcPo> {
    const po = await seedItemOrderedPo([1000]);
    await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { unit_price: 10000, unit_price_idr: 10000, line_total: 10_000_000, line_total_idr: 10_000_000 } });
    await prisma.purchaseOrder.update({
        where: { id: po.po_id },
        data: {
            subtotal_amount: 10_000_000, subtotal_amount_idr: 10_000_000, total_amount: 10_000_000, total_amount_idr: 10_000_000,
            supplier_payable_amount: 10_000_000, supplier_payable_amount_idr: 10_000_000, expected_delivery_date: new Date("2027-02-01T00:00:00.000Z"),
        },
    });
    for (const [index, term] of terms.entries()) {
        await prisma.purchaseOrderPaymentTerm.create({ data: {
            slug: `txc-term-${index}-${crypto.randomUUID().slice(0, 6)}`, po_id: po.po_id, percent_of_total: term.percent, due_date: new Date(`${term.due}T00:00:00.000Z`),
            amount: term.amount, amount_idr: term.amount, sort_order: index, planned_amount: term.amount, planned_amount_idr: term.amount,
        } });
    }
    return po;
}
const poRow = (poId: string) => prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { version: true, revision_no: true, status: true, expected_delivery_date: true, supplier_payable_amount: true } });
const lineRow = (po: ItemQcPo) => prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[0]! }, select: { unit_price: true, ordered_qty: true } });
const version = async (poId: string) => (await poRow(poId)).version;
// A replay sends the same body: the expected version of a key is the one that the first request of that key read.
const versionOfKey = new Map<string, number>();
const expectedVersionFor = async (po: ItemQcPo, requestKey: string): Promise<number> => {
    const known = versionOfKey.get(requestKey);
    if (known !== undefined) return known;
    const current = await version(po.po_id);
    versionOfKey.set(requestKey, current);
    return current;
};
const amendBody = async (po: ItemQcPo, extra: Record<string, unknown>, amendKey: string = key()) => ({ expected_version: await expectedVersionFor(po, amendKey), reason: REASON, idempotency_key: amendKey, ...extra });
const priceChange = (po: ItemQcPo, price: number) => ({ items: [{ item_slug: po.po_item_slugs[0]!, unit_price: price }] });
const amend = async (po: ItemQcPo, extra: Record<string, unknown>, amendKey?: string) => json(tokens.requester, "PATCH", `${PO}/${po.po_slug}/amend`, await amendBody(po, extra, amendKey));
/** The request of the requester through the route; returns the slug of the waiting revision. */
async function request(po: ItemQcPo, extra: Record<string, unknown>): Promise<string> {
    const data = await dataOf<{ revision_outcome: { revision_slug: string; status: string } }>(await amend(po, extra));
    expect(data.revision_outcome.status).toBe("PENDING");
    return data.revision_outcome.revision_slug;
}

// ---------------------------------------------------------------------------------------------------------------------
// AB6: the revise of a unit against the submit of a Draft PO with a line of that unit (BR13, BR15)
// ---------------------------------------------------------------------------------------------------------------------

const YEAR_AB6 = 2080;
const unitOf = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FFO", month, year: YEAR_AB6 });

async function seedDraftOfUnit(unit: SignOffUnit) {
    const seeded = await approvedUnit(unit, { quantities: [100], lines: [{ wo: 0, quantity: 100, settled: false }] });
    const line = seeded.poLines[0]!;
    // The PO date sits in the month of the WO (the PO date rule); the fixture PO has today's date.
    await prisma.purchaseOrder.update({ where: { id: line.po.id }, data: { po_date: new Date(Date.UTC(unit.year, unit.month - 1, 15)) } });
    await completeDraftForGate(line.po.slug);
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: line.po.id }, select: { id: true, slug: true, version: true } });
    return { po, approver: seeded.approver, workOrderId: seeded.seeded[0]!.order.id };
}
const submitRoute = async (po: { slug: string; version: number }) => app.request(`${PO}/${po.slug}/submit`, await submitRequestInit(tokens.submitter, { expected_version: po.version, idempotency_key: key() }));
const reviseRoute = (unit: SignOffUnit, approverId: string) => postRevise(reviseBody(unit, approverId), tokens.revise);
const statusOf = (settled: { ok: true; value: Response } | { ok: false; error: unknown }): number => {
    if (!settled.ok) throw settled.error;
    return settled.value.status;
};

describe("AB6: POST /:slug/submit against POST /forecast/recommendation/revise", () => {
    useApprovalRelease();

    test("the submit gets the PO lock first: the PO is submitted, the revise answers 200, and the WO of the line is locked by the PO (BR13)", async () => {
        const unit = unitOf(7);
        const { po, approver, workOrderId } = await seedDraftOfUnit(unit);

        const [submit, revise] = await raceBehindPoLock(po.id, () => submitRoute(po), () => reviseRoute(unit, approver.id));

        expect([statusOf(submit), statusOf(revise)]).toEqual([200, 200]);
        expect((await poRow(po.id)).status).toBe("PENDING_APPROVAL");
        expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
        expect([...(await findLinkedPoNumbers(prisma, [workOrderId])).keys()]).toEqual([workOrderId]);
    }, 30_000);

    test("the revise gets the PO lock first: the submit answers 422 PO_INCOMPLETE, the PO stays a draft, and the WO is not locked (BR15)", async () => {
        const unit = unitOf(8);
        const { po, approver, workOrderId } = await seedDraftOfUnit(unit);

        const [revise, submit] = await raceBehindPoLock(po.id, () => reviseRoute(unit, approver.id), () => submitRoute(po));

        expect(statusOf(revise)).toBe(200);
        expect(statusOf(submit)).toBe(422);
        expect(await codeOf((submit as { ok: true; value: Response }).value)).toBe("PO_INCOMPLETE");
        expect((await poRow(po.id)).status).toBe("DRAFT");
        expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
        expect((await findLinkedPoNumbers(prisma, [workOrderId])).size).toBe(0);
    }, 30_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// AB7: a receipt against the approve of a quantity-lowering revision (BR22)
// ---------------------------------------------------------------------------------------------------------------------

describe("AB7: the QC receive of a PO against POST …/revisions/:revision_slug/approve of a lower quantity", () => {
    /** An item PO of 1,000 with a shipment of 700 waiting at QC, and a waiting revision that lowers the line to 800 (the floor is 700). */
    async function seedLowering() {
        const ctx = await seedItemQcContext({ ordered: [1000] });
        const incoming = await shipToQc(ctx, 700);
        const po: ItemQcPo = ctx.po;
        const revisionSlug = await request(po, { items: [{ item_slug: po.po_item_slugs[0]!, ordered_qty: 800 }] });
        return { ctx, po, incoming, revisionSlug };
    }
    const receivedOf = async (poId: string): Promise<number> =>
        Number((await prisma.qCIncomingItem.aggregate({ where: { po_id: poId, incoming: { status: { not: "AWAITING_RECEIPT" } } }, _sum: { received_qty: true } }))._sum.received_qty ?? 0);
    const receiveRoute = async (s: Awaited<ReturnType<typeof seedLowering>>, qty: number): Promise<Response> =>
        // A quantity above the shipped 700 needs a reason, and above 110% it needs the confirmation (receive-quantity-difference BR1 to BR3).
        sendReceive(tokens.receiver, `${INCOMING_BASE}/${s.incoming.slug}/receive`, receivePayload(s.incoming, s.ctx, qty, {
            items: [{ po_item_slug: s.ctx.po.po_item_slugs[0], received_qty: qty, over_receipt_reason: "Supplier kirim lebih", confirm_over_tolerance: true }],
        }));

    test("the receive of 900 gets the lock first: the approve answers 409 PO_REVISION_GUARD_FAILED and the line stays 1,000, above the received 900", async () => {
        const s = await seedLowering();

        const [receive, approve] = await raceBehindPoLock(s.po.po_id, () => receiveRoute(s, 900), () => approveForm(tokens.approver, s.po.po_slug, s.revisionSlug));

        expect(statusOf(receive)).toBe(201);
        expect(statusOf(approve)).toBe(409);
        expect(await codeOf((approve as { ok: true; value: Response }).value)).toBe("PO_REVISION_GUARD_FAILED");
        expect(Number((await lineRow(s.po)).ordered_qty)).toBe(1000);
        expect(await receivedOf(s.po.po_id)).toBe(900);
        expect((await prisma.purchaseOrderRevision.findUniqueOrThrow({ where: { slug: s.revisionSlug } })).status).toBe("PENDING");
    }, 30_000);

    test("the approve gets the lock first: the line is 800 and the receive of 900 is refused; the received quantity never passes the ordered quantity", async () => {
        const s = await seedLowering();

        const [approve, receive] = await raceBehindPoLock(s.po.po_id, () => approveForm(tokens.approver, s.po.po_slug, s.revisionSlug), () => receiveRoute(s, 900));

        expect(statusOf(approve)).toBe(200);
        expect(statusOf(receive)).toBeGreaterThanOrEqual(400);
        expect(Number((await lineRow(s.po)).ordered_qty)).toBe(800);
        expect(await receivedOf(s.po.po_id)).toBeLessThanOrEqual(800);
    }, 30_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// AC40, AC43: the newer value wins, through the amend route, the approve with a document, and the detail read (BR21, BR22)
// ---------------------------------------------------------------------------------------------------------------------

type DetailDTO = {
    revision_no: number | null;
    expected_delivery_date: string | null;
    supplier_payable_amount: number | string;
    payment_terms?: Array<{ percent_of_total: number | string; amount: number | string; due_date: string }>;
    items?: Array<{ unit_price: number | string }>;
    signed_document?: { revision_no: number } | null;
    pending_revision?: unknown;
};
const detail = async (po: ItemQcPo) => dataOf<DetailDTO>(await app.request(`${PO}/${po.po_slug}`, { headers: auth(tokens.approver) }));

describe("AC40 and AC43: an immediate change during the wait, then the approve with a document", () => {
    test("AC40: the ETA 2027-02-10 stays when the price 9,500 is approved; the detail shows Rev 2, the price, the ETA, and the new document", async () => {
        const po = await seed();
        const revisionSlug = await request(po, priceChange(po, 9500));
        const eta = await dataOf<{ revision_outcome: { status: string; revision_no: number } }>(await amend(po, { expected_delivery_date: "2027-02-10" }));
        expect(eta.revision_outcome).toMatchObject({ status: "APPLIED", revision_no: 1 });
        expect((await detail(po)).pending_revision).toBeTruthy();

        const approved = await approveForm(tokens.approver, po.po_slug, revisionSlug);

        expect(approved.status).toBe(200);
        const read = await detail(po);
        expect(Number(read.items![0]!.unit_price)).toBe(9500);
        expect(read.expected_delivery_date?.slice(0, 10)).toBe("2027-02-10");
        expect(read.revision_no).toBe(2);
        expect(read.signed_document).toMatchObject({ revision_no: 2 });
        expect(read.pending_revision ?? null).toBeNull();
    }, 30_000);

    test("AC43: the newer terms 50% and 50% at 45 days stay, and the unpaid terms are re-planned for the new payable", async () => {
        const po = await seed([{ percent: 40, amount: 4_000_000, due: "2027-03-01" }, { percent: 60, amount: 6_000_000, due: "2027-03-31" }]);
        const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.po_id }, orderBy: { sort_order: "asc" } });
        const revisionSlug = await request(po, {
            ...priceChange(po, 9500),
            payment_terms: [{ slug: terms[0]!.slug, amount: 3_800_000, due_date: "2027-03-01" }, { slug: terms[1]!.slug, amount: 5_700_000, due_date: "2027-03-31" }],
        });
        // The newer terms keep the payable, so the change applies at once (BR20).
        const immediate = await dataOf<{ revision_outcome: { status: string } }>(await amend(po, {
            payment_terms: [{ slug: terms[0]!.slug, amount: 5_000_000, due_date: "2027-03-01" }, { slug: terms[1]!.slug, amount: 5_000_000, due_date: "2027-04-15" }],
        }));
        expect(immediate.revision_outcome.status).toBe("APPLIED");

        expect((await approveForm(tokens.approver, po.po_slug, revisionSlug)).status).toBe(200);

        const read = await detail(po);
        expect(Number(read.supplier_payable_amount)).toBe(9_500_000);
        expect(read.payment_terms!.map((term) => [Number(term.percent_of_total), Number(term.amount), term.due_date.slice(0, 10)])).toEqual([
            [50, 4_750_000, "2027-03-01"], [50, 4_750_000, "2027-04-15"],
        ]);
    }, 30_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// AC37: each write route of the slice writes one history row and one activity log row; a replay writes none (BR27)
// ---------------------------------------------------------------------------------------------------------------------

describe("AC37: the write routes of the slice", () => {
    const history = (po: ItemQcPo) => prisma.purchaseOrderChange.count({ where: { po_id: po.po_id } });
    const logs = (email: string) => prisma.loggingActivity.count({ where: { email } });
    type Probe = { name: string; actor: string; prepare: (po: ItemQcPo) => Promise<void | string>; send: (po: ItemQcPo, prepared: string | void, requestKey: string) => Promise<Response> };
    const cancelBody = (po: ItemQcPo, requestKey: string, version: number) => ({
        expected_version: version, reason: REASON, idempotency_key: requestKey,
        cancellations: [{ item_slug: po.po_item_slugs[0]!, cancel_qty: 300, manual_cancel_qty: 300, allocation_cancellations: [], cancel_unit: "LINE" }],
    });
    const probes: Probe[] = [
        { name: "PATCH /:slug/amend (a waiting price revision)", actor: REQUESTER, prepare: async () => {}, send: async (po, _p, k) => amend(po, priceChange(po, 9500), k) },
        { name: "PATCH /:slug/amend (an immediate ETA change)", actor: REQUESTER, prepare: async () => {}, send: async (po, _p, k) => amend(po, { expected_delivery_date: "2027-02-10" }, k) },
        { name: "PATCH /:slug/amend (a Split A/B request)", actor: REQUESTER, prepare: async () => {}, send: async (po, _p, k) => amend(po, { split_lines: [{ item_slug: po.po_item_slugs[0]!, quantity: 400 }] }, k) },
        { name: "PATCH /:slug/cancel (a request)", actor: REQUESTER, prepare: async () => {}, send: async (po, _p, k) => json(tokens.requester, "PATCH", `${PO}/${po.po_slug}/cancel`, cancelBody(po, k, await expectedVersionFor(po, k))) },
        { name: "POST …/revisions/:revision_slug/approve", actor: APPROVER, prepare: async (po) => request(po, priceChange(po, 9500)), send: async (po, p, k) => approveForm(tokens.approver, po.po_slug, p as string, k) },
        {
            name: "POST …/revisions/:revision_slug/return", actor: APPROVER, prepare: async (po) => request(po, priceChange(po, 9500)),
            send: async (po, p, k) => json(tokens.approver, "POST", `${PO}/${po.po_slug}/revisions/${p as string}/return`, { reason: "Harga belum sesuai", idempotency_key: k }),
        },
        {
            name: "POST …/revisions/:revision_slug/withdraw", actor: REQUESTER, prepare: async (po) => request(po, priceChange(po, 9500)),
            send: async (po, p, k) => json(tokens.requester, "POST", `${PO}/${po.po_slug}/revisions/${p as string}/withdraw`, { reason: "Salah input", idempotency_key: k }),
        },
    ];

    for (const probe of probes) {
        test(`${probe.name}: one history row and one activity log row, and a replay with the same key writes none`, async () => {
            const po = await seed();
            const prepared = await probe.prepare(po);
            const historyBefore = await history(po);
            const logsBefore = await logs(probe.actor);
            const requestKey = key();

            const first = await probe.send(po, prepared, requestKey);
            expect(first.status).toBe(200);

            expect(await history(po)).toBe(historyBefore + 1);
            expect(await logs(probe.actor)).toBe(logsBefore + 1);
            const versionAfter = await version(po.po_id);

            const replay = await probe.send(po, prepared, requestKey);
            expect(replay.status).toBe(200);

            expect(await history(po)).toBe(historyBefore + 1);
            expect(await logs(probe.actor)).toBe(logsBefore + 1);
            expect(await version(po.po_id)).toBe(versionAfter);
        }, 30_000);
    }
});

describe("AC37: the draft-side write routes of the slice", () => {
    useApprovalRelease();
    const poHistory = (poId: string) => prisma.purchaseOrderChange.count({ where: { po_id: poId } });
    const logs = (email: string) => prisma.loggingActivity.count({ where: { email } });

    test("POST /:slug/work-order-returns: one history row and one activity log row, and a replay writes none", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50 }]);
        const token = await encryptAccess({ sub: TEST_STAFF_ID, email: RETURN_ACTOR, role: "staff", is_system: false, perms: ["purchase:po:local:delete", "purchase:po:local:write"] });
        const body = { expected_version: 1, work_order_ids: [draft.lines[0]!.workOrderId], reason: "Qty berubah", idempotency_key: key() };
        const historyBefore = await poHistory(draft.poId);
        const logsBefore = await logs(RETURN_ACTOR);

        expect((await json(token, "POST", `${PO}/${draft.slug}/work-order-returns`, body)).status).toBe(200);
        expect([await poHistory(draft.poId), await logs(RETURN_ACTOR)]).toEqual([historyBefore + 1, logsBefore + 1]);

        expect((await json(token, "POST", `${PO}/${draft.slug}/work-order-returns`, body)).status).toBe(200);
        expect([await poHistory(draft.poId), await logs(RETURN_ACTOR)]).toEqual([historyBefore + 1, logsBefore + 1]);
        await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_key: body.idempotency_key } });
    }, 30_000);

    test("POST /forecast/recommendation/revise: one RESET row and one activity log row, and a replay writes none", async () => {
        const unit = unitOf(9);
        const { approver, workOrderId } = await seedDraftOfUnit(unit);
        const body = reviseBody(unit, approver.id);
        const resets = () => prisma.rMWorkOrderChange.count({ where: { work_order_id: workOrderId, type: "RESET" } });
        const revises = () => prisma.loggingActivity.count({ where: { description: { startsWith: `Revise Recommendation unit RM_GROUP FFO 9/${YEAR_AB6}` } } });

        expect((await postRevise(body, tokens.revise)).status).toBe(200);
        expect([await resets(), await revises()]).toEqual([1, 1]);

        expect((await postRevise(body, tokens.revise)).status).toBe(200);
        expect([await resets(), await revises()]).toEqual([1, 1]);
    }, 30_000);

    test("POST /:slug/submit and POST /:slug/approve: one history row and one activity log row each, and a replay writes none", async () => {
        const unit = unitOf(10);
        const { po } = await seedDraftOfUnit(unit);
        const submitBody = { expected_version: po.version, idempotency_key: key() };
        const submit = () => app.request(`${PO}/${po.slug}/submit`, { method: "POST", headers: { "content-type": "application/json", ...auth(tokens.submitter) }, body: JSON.stringify(submitBody) });
        const historyBefore = await poHistory(po.id);
        const logsBefore = await logs(SUBMITTER);

        expect((await submit()).status).toBe(200);
        expect([await poHistory(po.id), await logs(SUBMITTER)]).toEqual([historyBefore + 1, logsBefore + 1]);
        expect((await submit()).status).toBe(200);
        expect([await poHistory(po.id), await logs(SUBMITTER)]).toEqual([historyBefore + 1, logsBefore + 1]);

        // The approve checks the terms again (PO_INCOMPLETE → payment_terms): one term of the whole payable.
        const total = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { supplier_payable_amount: true, supplier_payable_amount_idr: true } }));
        await prisma.purchaseOrderPaymentTerm.create({ data: {
            slug: `txc-term-${crypto.randomUUID().slice(0, 8)}`, po_id: po.id, percent_of_total: 100, due_date: new Date("2027-03-01T00:00:00.000Z"),
            amount: total.supplier_payable_amount, amount_idr: total.supplier_payable_amount_idr, planned_amount: total.supplier_payable_amount, planned_amount_idr: total.supplier_payable_amount_idr, sort_order: 0,
        } });
        const approveBody = { expected_version: (await poRow(po.id)).version, idempotency_key: key() };
        const approve = () => app.request(`${PO}/${po.slug}/approve`, { method: "POST", headers: auth(tokens.approver), body: approveFixtureForm(approveBody) });
        const approveHistoryBefore = await poHistory(po.id);
        const approveLogsBefore = await logs(APPROVER);
        expect((await approve()).status).toBe(200);
        expect([await poHistory(po.id), await logs(APPROVER)]).toEqual([approveHistoryBefore + 1, approveLogsBefore + 1]);
        expect((await approve()).status).toBe(200);
        expect([await poHistory(po.id), await logs(APPROVER)]).toEqual([approveHistoryBefore + 1, approveLogsBefore + 1]);
    }, 30_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// PU2 BR25 to BR27: PU3 adds no PO status, so the "bought" set of the Recommendation read does not change
// ---------------------------------------------------------------------------------------------------------------------

describe("PU2 BR25 to BR27: the ordered set of rm-open-po.shared.ts", () => {
    // The WO period sits before the current business month and inside the 24-month window (fetchItemWorkOrderUnboughtMap).
    const periodBack = ((): { month: number; year: number } => {
        const now = new Date();
        const index = now.getUTCFullYear() * 12 + now.getUTCMonth() - 3;
        return { year: Math.floor(index / 12), month: (index % 12) + 1 };
    })();
    const anchor = ((): { month: number; year: number } => ({ year: new Date().getUTCFullYear(), month: new Date().getUTCMonth() + 1 }))();

    /** An approved General WO of 1,000 in the past period, and one allocation of 1,000 on an item PO of the given status. */
    async function boughtOn(status: "ORDERED" | "PENDING_APPROVAL", mutate?: (po: ItemQcPo) => Promise<void>) {
        const po = await seedItemOrderedPo([1000]);
        const wo = await fixture.createWorkOrder(po.item_ids[0]!, periodBack.month, periodBack.year, 1000);
        await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: wo.id, po_item_id: po.po_item_ids[0]!, allocated_qty: new Prisma.Decimal(1000), created_by: REQUESTER } });
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status } });
        if (mutate) await mutate(po);
        const map = await fetchItemWorkOrderUnboughtMap(prisma, [po.item_ids[0]!], anchor.year, anchor.month);
        return map.get(po.item_ids[0]!) ?? [];
    }

    test("the Open PO status set is still ORDERED and PARTIALLY_RECEIVED", () => {
        expect(OPEN_PO_STATUS.sql).toBe("po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')");
    });

    test("a PO with a waiting revision counts as bought", async () => {
        const unbought = await boughtOn("ORDERED", async (po) => { await request(po, priceChange(po, 9500)); });
        expect(unbought).toEqual([]);
    });

    test("PO B of a Split A/B counts as bought, and its WO allocation moves with the quantity", async () => {
        const unbought = await boughtOn("ORDERED", async (po) => {
            const revisionSlug = await request(po, { split_lines: [{ item_slug: po.po_item_slugs[0]!, quantity: 400 }] });
            expect((await approveForm(tokens.approver, po.po_slug, revisionSlug, key(), true)).status).toBe(200);
            const family = await prisma.purchaseOrder.findMany({ where: { OR: [{ id: po.po_id }, { split_from_po_id: po.po_id }] }, select: { status: true } });
            expect(family.map((row) => row.status)).toEqual(["ORDERED", "ORDERED"]);
        });
        expect(unbought).toEqual([]);
    });

    test("a PENDING_APPROVAL PO does not count as bought: the WO shows the whole difference", async () => {
        const unbought = await boughtOn("PENDING_APPROVAL");
        expect(unbought).toEqual([{ year: periodBack.year, month: periodBack.month, work_order_quantity: 1000, po_quantity: 0 }]);
    });
});

// ---------------------------------------------------------------------------------------------------------------------
// AC22: a PU2 split of a Recommendation draft, a revise, a WO change, and the Recommendation approve (BR16, BR17, BR27)
// ---------------------------------------------------------------------------------------------------------------------

describe("AC22: the Recommendation approve cuts the newest draft line after a PU2 split", () => {
    useApprovalRelease();
    const YEAR_AC22 = 2092;
    const HOLDER_PREFIX = "txhold";
    const unit: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", month: 1, year: YEAR_AC22 };
    const WORK_ORDER_URL = "/api/app/forecast/rm/workorder";
    const UNIT_BASE = "/api/app/forecast/recommendation";
    const split = (token: string, slug: string, body: unknown) => json(token, "POST", `${PO}/${slug}/split`, body);

    // The holder prefix differs from the signer names ("txc22-…"): the account cleanup matches by prefix and would delete a signer too.
    afterEach(async () => {
        const events = await prisma.recommendationUnitEvent.findMany({ where: { year: YEAR_AC22 }, select: { id: true } });
        await prisma.notification.deleteMany({ where: { unit_event_id: { in: events.map((event) => event.id) } } });
        await cleanupRecipientAccounts(HOLDER_PREFIX);
    });

    test("WO-001 of 150 split 100 and 50, revised to 120: L5 goes from 50 to 20, L1 stays 100, and the history row and the bell exist", async () => {
        const ppic = await createSigner("txc22-ppic");
        const manager = await createSigner("txc22-manager", { signature: true });
        const ppicToken = await tokenFor(ppic, ["forecast:rm:submit", "forecast:rm:workorder-write"]);
        const approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
        const writeToken = await staff([PERMISSIONS.purchase.localWrite, PERMISSIONS.purchase.localRead], SUBMITTER);
        const holder = await seedRecipientAccount(HOLDER_PREFIX, "holder", ["purchase:po:local:order"]);
        const supplier = await createSupplier("t73", "LOCAL");
        const { items, entry } = await (async () => {
            const world = await addItem(unit, { suffix: "T73AC22", quantity: 150, supplierId: supplier.id, price: 10 });
            const signed = await signedEntry(unit);
            return { items: [world], entry: signed.entry };
        })();
        const wo = items[0]!.workOrder;
        const approveUrl = `${PO}/recommendation-approval/approve`;

        // 1. The first approve makes one Draft PO line of 150 for the WO (BR10 of the recommendation).
        expect((await postJson(approveUrl, { idempotency_key: key(), units: [entry] }, approveToken)).status).toBe(200);
        const [origin] = await prisma.purchaseOrderItem.findMany({ where: { allocations: { some: { work_order_id: wo.id } } }, include: { po: { select: { slug: true, version: true } } } });
        expect(Number(origin!.ordered_qty)).toBe(150);

        // 2. The PU2 split moves 50 to a new draft: L1 keeps 100 (older), L5 holds 50 (newer).
        const splitResult = await dataOf<{ created: Array<{ slug: string }> }>(await split(writeToken, origin!.po.slug, {
            expected_version: origin!.po.version, kind: "LINES", reason: null, idempotency_key: key(),
            keep: [{ line_slug: origin!.slug, quantity: 100 }], parts: [{ lines: [{ line_slug: origin!.slug, quantity: 50 }] }],
        }));
        const lines = await prisma.purchaseOrderItem.findMany({
            where: { allocations: { some: { work_order_id: wo.id } } }, include: { allocations: true, po: { select: { slug: true } } }, orderBy: [{ created_at: "asc" }, { id: "asc" }],
        });
        expect(lines.map((line) => Number(line.allocations[0]!.allocated_qty))).toEqual([100, 50]);
        const [l1, l5] = lines as [typeof lines[number], typeof lines[number]];
        expect(l5.po.slug).toBe(splitResult.created[0]!.slug);

        // 3. PPIC revises the unit, saves the WO at 120, and submits; Manager SC approves.
        const approver = await prisma.recommendationSignOff.findFirstOrThrow({ where: { scope: unit.scope, planning_group: unit.group, month: unit.month, year: unit.year, role: "APPROVER", ended_at: null } });
        expect((await postRevise(reviseBody(unit, approver.id), ppicToken)).status).toBe(200);
        const current = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id }, select: { id: true, version: true } });
        const save = await app.request(WORK_ORDER_URL, {
            method: "PUT", headers: { "content-type": "application/json", ...auth(ppicToken) },
            body: JSON.stringify({ item_id: items[0]!.item.id, month: unit.month, year: unit.year, work_order_quantity: 120, expected_work_order_id: current.id, expected_version: current.version }),
        });
        expect(save.status).toBe(200);
        const submit = await postJson(`${UNIT_BASE}/submit`, { idempotency_key: key(), unit: unitBody(unit), fingerprint: await fingerprintNow(unit), lifecycle_id: await lifecycleNow(unit) }, ppicToken);
        expect(submit.status).toBe(201);
        const makerId = (await unitDataOf<{ maker_sign_off_id: string }>(submit)).maker_sign_off_id;
        const second = await postJson(approveUrl, { idempotency_key: key(), units: [{ ...entry, fingerprint: await fingerprintNow(unit), maker_sign_off_id: makerId }] }, approveToken);
        expect(second.status).toBe(200);

        // 4. L5 is 20, L1 stays 100 (the total is 120, BR17), and the draft of L5 carries the history row and the bell.
        const after = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: wo.id }, include: { po_item: { select: { slug: true, ordered_qty: true } } } });
        const qty = (slug: string) => Number(after.find((row) => row.po_item.slug === slug)!.allocated_qty);
        expect([qty(l1.slug), qty(l5.slug)]).toEqual([100, 20]);
        expect(after.reduce((sum, row) => sum + Number(row.allocated_qty), 0)).toBe(120);
        expect(Number(after.find((row) => row.po_item.slug === l5.slug)!.po_item.ordered_qty)).toBe(20);
        const history = await dataOf<{ items: Array<{ type: string; reason: string | null }> }>(await app.request(`${PO}/${l5.po.slug}/history?take=100`, { headers: auth(writeToken) }));
        expect(history.items.filter((row) => row.type === "DRAFT_ADJUSTED")).toHaveLength(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po: { slug: l1.po.slug }, type: "DRAFT_ADJUSTED" } })).toBe(0);
        const event = await prisma.recommendationUnitEvent.findFirstOrThrow({ where: { event_type: "DRAFT_PO_ADJUSTED", year: YEAR_AC22 } });
        expect(event.po_slug).toBe(l5.po.slug);
        const bells = await prisma.notification.findMany({ where: { unit_event_id: event.id } });
        expect(bells.map((bell) => bell.account_id)).toContain(holder.id);
        expect(bells.every((bell) => bell.type === "DRAFT_PO_ADJUSTED")).toBe(true);
    }, 120_000);
});
