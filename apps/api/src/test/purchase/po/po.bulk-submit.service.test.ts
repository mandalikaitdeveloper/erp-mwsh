import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import * as policyShared from "../../../modules/application/purchase/internal/purchase-approval-policy.shared.js";
import { ServiceUnavailableError } from "../../../lib/errors.js";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { bulkSubmitPurchaseOrders, submitPurchaseOrder } from "../../../modules/application/purchase/po/approval/approval.service.js";
import { bulkRequestHash } from "../../../modules/application/purchase/po/approval/bulk-submit.shared.js";
import type { RequestPurchaseOrderBulkSubmitDTO } from "@erp/shared/purchase/po/po-draft.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { BULK_ACTOR_EMAIL, bulkSubmitFixture, INHERITED_POLICY_REVISION } from "./po.bulk-submit.fixture.js";

// PU1 T28: the service of the bulk "Ajukan Persetujuan" (BR12; AC14, AC15, AB3, AB11; N12 claim order).

const fixture = bulkSubmitFixture(`PBS${Date.now().toString(36).slice(-6)}-`);

beforeEach(async () => { await fixture.setup(); });
afterEach(async () => { await fixture.cleanup(); });

type Draft = { slug: string; version: number };
const bodyOf = (drafts: readonly Draft[], key: string = randomUUID()): RequestPurchaseOrderBulkSubmitDTO => ({
    items: drafts.map((draft) => ({ slug: draft.slug, expected_version: draft.version })),
    expected_policy_revision: INHERITED_POLICY_REVISION,
    idempotency_key: key,
});

describe("bulkSubmitPurchaseOrders", () => {
    test("AC14: five drafts, two incomplete, approval on: three move to PENDING_APPROVAL, two stay DRAFT with their missing keys", async () => {
        const actor = fixture.actor();
        const drafts = [await fixture.draft("L", true), await fixture.draft("L", false), await fixture.draft("L", true), await fixture.draft("L", false), await fixture.draft("L", true)];

        const result = await bulkSubmitPurchaseOrders(bodyOf(drafts), actor, BULK_ACTOR_EMAIL);

        expect(result.replayed).toBe(false);
        expect([result.submitted_count, result.published_count, result.failed_count]).toEqual([3, 0, 2]);
        expect(result.results.map((row) => row.slug)).toEqual(drafts.map((draft) => draft.slug));
        expect(result.results.map((row) => row.outcome)).toEqual(["SUBMITTED", "FAILED", "SUBMITTED", "FAILED", "SUBMITTED"]);
        for (const index of [0, 2, 4]) expect(result.results[index]).toMatchObject({ status: "PENDING_APPROVAL", code: null, missing: [], po_number: null });
        for (const index of [1, 3]) {
            expect(result.results[index]).toMatchObject({ status: "DRAFT", code: "PO_INCOMPLETE" });
            expect(result.results[index]?.missing).toEqual(["expected_delivery_date", "payment_terms"]);
        }
        expect((await fixture.stateOf(drafts[1]!.slug)).status).toBe("DRAFT");
        expect((await fixture.stateOf(drafts[0]!.slug)).status).toBe("PENDING_APPROVAL");
        expect(await prisma.purchaseOrderBulkRequest.count({ where: { idempotency_scope: `po-bulk-submit:${actor.id}` } })).toBe(1);
    });

    test("AC15: the same key and body twice: one effect per draft, the second answer is the stored result", async () => {
        const actor = fixture.actor();
        const drafts = [await fixture.draft("L", true), await fixture.draft("L", false)];
        const body = bodyOf(drafts);

        const first = await bulkSubmitPurchaseOrders(body, actor, BULK_ACTOR_EMAIL);
        const afterFirst = await Promise.all(drafts.map((draft) => fixture.stateOf(draft.slug)));
        const second = await bulkSubmitPurchaseOrders(body, actor, BULK_ACTOR_EMAIL);

        expect(first.replayed).toBe(false);
        expect(second.replayed).toBe(true);
        expect({ ...second, replayed: false }).toEqual(first);
        expect(await Promise.all(drafts.map((draft) => fixture.stateOf(draft.slug)))).toEqual(afterFirst);
        expect(afterFirst[0]).toMatchObject({ status: "PENDING_APPROVAL", decisions: 1 });
    });

    test("AC15: the stored result survives a later change of the drafts", async () => {
        const actor = fixture.actor();
        const draft = await fixture.draft("L", true);
        const body = bodyOf([draft]);
        const first = await bulkSubmitPurchaseOrders(body, actor, BULK_ACTOR_EMAIL);
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { status: "CANCELLED" } });

        const second = await bulkSubmitPurchaseOrders(body, actor, BULK_ACTOR_EMAIL);

        expect(second.results).toEqual(first.results);
    });

    test("the same key with another body gives 409 IDEMPOTENCY_CONFLICT and changes no draft", async () => {
        const actor = fixture.actor();
        const [one, two] = [await fixture.draft("L", true), await fixture.draft("L", true)] as [Draft, Draft];
        const key = randomUUID();
        await bulkSubmitPurchaseOrders(bodyOf([one], key), actor, BULK_ACTOR_EMAIL);

        await expect(bulkSubmitPurchaseOrders(bodyOf([one, two], key), actor, BULK_ACTOR_EMAIL)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await fixture.stateOf(two.slug)).toEqual({ status: "DRAFT", version: two.version, decisions: 0 });
    });

    test("the request hash ignores the item order and depends on the version and the policy revision", () => {
        const base = bodyOf([{ slug: "a", version: 1 }, { slug: "b", version: 2 }]);
        const reordered = { ...base, items: [...base.items].reverse() };
        expect(bulkRequestHash(reordered)).toBe(bulkRequestHash(base));
        expect(bulkRequestHash({ ...base, items: [{ slug: "a", expected_version: 9 }, ...base.items.slice(1)] })).not.toBe(bulkRequestHash(base));
        expect(bulkRequestHash({ ...base, expected_policy_revision: "persisted:3" })).not.toBe(bulkRequestHash(base));
        expect(bulkRequestHash(base)).toHaveLength(64);
    });

    test("AB3: a draft of a category without :order fails FORBIDDEN, an unreadable PO fails NOT_FOUND, the others go on", async () => {
        // The buyer reads and orders LOCAL, reads IMPORT (no :order), and cannot read FRAGRANCE.
        const actor = fixture.actor([PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localOrder, PERMISSIONS.purchase.importRead]);
        const ok = await fixture.draft("L", true);
        const foreign = await fixture.draft("I", true);
        const hidden = await fixture.draft("F", true);
        const ok2 = await fixture.draft("L", true);

        const result = await bulkSubmitPurchaseOrders(bodyOf([ok, foreign, hidden, ok2, { slug: "po-does-not-exist", version: 1 }]), actor, BULK_ACTOR_EMAIL);

        expect(result.results.map((row) => [row.outcome, row.code, row.status])).toEqual([
            ["SUBMITTED", null, "PENDING_APPROVAL"],
            ["FAILED", "FORBIDDEN", "DRAFT"],
            ["FAILED", "NOT_FOUND", null],
            ["SUBMITTED", null, "PENDING_APPROVAL"],
            ["FAILED", "NOT_FOUND", null],
        ]);
        expect(await fixture.stateOf(foreign.slug)).toEqual({ status: "DRAFT", version: foreign.version, decisions: 0 });
        expect(await fixture.stateOf(hidden.slug)).toEqual({ status: "DRAFT", version: hidden.version, decisions: 0 });
    });

    test("a stale version and a non-draft status fail on their own and the others go on", async () => {
        const actor = fixture.actor();
        const stale = await fixture.draft("L", true);
        const submitted = await fixture.draft("L", true);
        const ok = await fixture.draft("L", true);
        await prisma.purchaseOrder.update({ where: { slug: submitted.slug }, data: { status: "PENDING_APPROVAL" } });

        const result = await bulkSubmitPurchaseOrders(bodyOf([{ slug: stale.slug, version: stale.version + 5 }, submitted, ok]), actor, BULK_ACTOR_EMAIL);

        expect(result.results.map((row) => [row.outcome, row.code])).toEqual([["FAILED", "STALE_PURCHASE_ORDER_VERSION"], ["FAILED", "PURCHASE_ORDER_INVALID_STATUS"], ["SUBMITTED", null]]);
    });

    test("BR12: another AppError of the submit path fails that draft with SUBMIT_REJECTED and its message; the others submit and the counts match", async () => {
        const actor = fixture.actor();
        const rejected = await fixture.draft("L", true);
        const ok = await fixture.draft("L", true);
        const incomplete = await fixture.draft("L", false);
        // A total above the document bound: `assertPurchaseTotalsWithinBounds` refuses it after the gate (a ValidationError outside the bulk codes).
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug: rejected.slug } }, data: { ordered_qty: "1000000000000000", manual_qty: "1000000000000000" } });

        const result = await bulkSubmitPurchaseOrders(bodyOf([rejected, ok, incomplete]), actor, BULK_ACTOR_EMAIL);

        expect(result.results.map((row) => [row.outcome, row.code, row.status, row.message])).toEqual([
            ["FAILED", "SUBMIT_REJECTED", "DRAFT", "Total Purchase Order melebihi batas yang diizinkan"],
            ["SUBMITTED", null, "PENDING_APPROVAL", null],
            ["FAILED", "PO_INCOMPLETE", "DRAFT", null],
        ]);
        expect([result.submitted_count, result.published_count, result.failed_count]).toEqual([1, 0, 2]);
        expect((await fixture.stateOf(rejected.slug)).decisions).toBe(0);
    });

    test("a server failure (AppError 5xx) stops the request, stores no result, and a resend with the same key runs the draft again", async () => {
        const actor = fixture.actor();
        const draft = await fixture.draft("L", true);
        const body = bodyOf([draft]);
        const spy = spyOn(policyShared, "readEffectiveApprovalPolicy").mockRejectedValueOnce(new ServiceUnavailableError());

        await expect(bulkSubmitPurchaseOrders(body, actor, BULK_ACTOR_EMAIL)).rejects.toMatchObject({ statusCode: 503 });
        spy.mockRestore();

        // A transient failure is not a verdict of the draft: the claim keeps `response` null, so the resend decides.
        expect((await prisma.purchaseOrderBulkRequest.findFirstOrThrow({ where: { idempotency_key: body.idempotency_key } })).response).toBeNull();
        const resend = await bulkSubmitPurchaseOrders(body, actor, BULK_ACTOR_EMAIL);
        expect(resend).toMatchObject({ replayed: false, submitted_count: 1, failed_count: 0 });
    });

    test("a stale policy revision fails each draft with STALE_PURCHASE_APPROVAL_POLICY_REVISION", async () => {
        const actor = fixture.actor();
        const draft = await fixture.draft("L", true);

        const result = await bulkSubmitPurchaseOrders({ ...bodyOf([draft]), expected_policy_revision: "inherited:disabled" }, actor, BULK_ACTOR_EMAIL);

        expect(result.results[0]).toMatchObject({ outcome: "FAILED", code: "STALE_PURCHASE_APPROVAL_POLICY_REVISION", status: "DRAFT" });
        expect((await fixture.stateOf(draft.slug)).decisions).toBe(0);
    });

    test("AB11: actor B with the key of actor A runs as a new request under B and never gets A's stored result", async () => {
        const actorA = fixture.actor();
        const actorB = fixture.actor();
        const draft = await fixture.draft("L", true);
        const other = await fixture.draft("L", true);
        const key = randomUUID();
        const first = await bulkSubmitPurchaseOrders(bodyOf([draft], key), actorA, BULK_ACTOR_EMAIL);

        const second = await bulkSubmitPurchaseOrders(bodyOf([other], key), actorB, BULK_ACTOR_EMAIL);

        expect(first.replayed).toBe(false);
        expect(second.replayed).toBe(false);
        expect(second.results.map((row) => row.slug)).toEqual([other.slug]);
        expect((await fixture.stateOf(other.slug)).status).toBe("PENDING_APPROVAL");
        expect(await prisma.purchaseOrderBulkRequest.count({ where: { idempotency_key: key } })).toBe(2);
    });

    test("crash after the claim: a resend with the same key and body replays the submitted drafts, runs the gate for the others, and stores the response", async () => {
        const actor = fixture.actor();
        const submittedBefore = await fixture.draft("L", true);
        const pending = await fixture.draft("L", true);
        const incomplete = await fixture.draft("L", false);
        const body = bodyOf([submittedBefore, pending, incomplete]);
        // The first run claimed the key and submitted one draft through its decision row; then the process stopped.
        await prisma.purchaseOrderBulkRequest.create({ data: { idempotency_scope: `po-bulk-submit:${actor.id}`, idempotency_key: body.idempotency_key, request_hash: bulkRequestHash(body) } });
        await submitOne(submittedBefore, body, actor);
        const decisionsBefore = (await fixture.stateOf(submittedBefore.slug)).decisions;

        const result = await bulkSubmitPurchaseOrders(body, actor, BULK_ACTOR_EMAIL);

        expect(result.replayed).toBe(false);
        expect(result.results.map((row) => [row.outcome, row.code])).toEqual([["SUBMITTED", null], ["SUBMITTED", null], ["FAILED", "PO_INCOMPLETE"]]);
        expect((await fixture.stateOf(submittedBefore.slug)).decisions).toBe(decisionsBefore);
        const stored = await prisma.purchaseOrderBulkRequest.findFirstOrThrow({ where: { idempotency_key: body.idempotency_key } });
        expect(stored.response).not.toBeNull();
        expect(await bulkSubmitPurchaseOrders(body, actor, BULK_ACTOR_EMAIL)).toMatchObject({ replayed: true, submitted_count: 2, failed_count: 1 });
    });

    test("crash after the claim: a resend with another body gets 409 and changes nothing", async () => {
        const actor = fixture.actor();
        const claimed = await fixture.draft("L", true);
        const extra = await fixture.draft("L", true);
        const body = bodyOf([claimed]);
        await prisma.purchaseOrderBulkRequest.create({ data: { idempotency_scope: `po-bulk-submit:${actor.id}`, idempotency_key: body.idempotency_key, request_hash: bulkRequestHash(body) } });

        await expect(bulkSubmitPurchaseOrders(bodyOf([claimed, extra], body.idempotency_key), actor, BULK_ACTOR_EMAIL)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await fixture.stateOf(claimed.slug)).toEqual({ status: "DRAFT", version: claimed.version, decisions: 0 });
        expect(await fixture.stateOf(extra.slug)).toEqual({ status: "DRAFT", version: extra.version, decisions: 0 });
        expect((await prisma.purchaseOrderBulkRequest.findFirstOrThrow({ where: { idempotency_key: body.idempotency_key } })).response).toBeNull();
    });

    test("held lock: a bulk draft waits on its PO row lock while a single submit commits, then fails with PURCHASE_ORDER_INVALID_STATUS and the others go on", async () => {
        const actor = fixture.actor();
        const contested = await fixture.draft("L", true);
        const other = await fixture.draft("L", true);
        // The holder is the single submit of the same draft: it locks the row and writes the new status; its commit is the release.
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM purchase_orders WHERE slug = ${contested.slug} FOR UPDATE`;
            await tx.purchaseOrder.update({ where: { slug: contested.slug }, data: { status: "PENDING_APPROVAL", version: contested.version + 1 } });
        });
        let outcome: Awaited<ReturnType<typeof bulkSubmitPurchaseOrders>> | undefined;
        const call = bulkSubmitPurchaseOrders(bodyOf([contested, other]), actor, BULK_ACTOR_EMAIL).then((value) => { outcome = value; });

        await waitForLockWaiters(1);
        expect(outcome).toBeUndefined();
        await holder.release();
        await call;

        expect(outcome?.results.map((row) => [row.outcome, row.code, row.status])).toEqual([["FAILED", "PURCHASE_ORDER_INVALID_STATUS", "PENDING_APPROVAL"], ["SUBMITTED", null, "PENDING_APPROVAL"]]);
    });

    test("the drafts run one at a time in request order", async () => {
        const actor = fixture.actor();
        const drafts = [await fixture.draft("L", true), await fixture.draft("L", true), await fixture.draft("L", true)];

        await bulkSubmitPurchaseOrders(bodyOf(drafts), actor, BULK_ACTOR_EMAIL);

        const decisions = await prisma.purchaseOrderDecisionRequest.findMany({ where: { po: { slug: { in: drafts.map((draft) => draft.slug) } } }, select: { created_at: true, po: { select: { slug: true } } }, orderBy: { created_at: "asc" } });
        expect(decisions.map((row) => row.po.slug)).toEqual(drafts.map((draft) => draft.slug));
    });
});

/** One single-submit with the bulk key, exactly as the bulk loop sends it (the decision row of a draft run before the crash). */
async function submitOne(draft: Draft, body: RequestPurchaseOrderBulkSubmitDTO, actor: ReturnType<typeof fixture.actor>): Promise<void> {
    await submitPurchaseOrder(draft.slug, { expected_version: draft.version, idempotency_key: body.idempotency_key, expected_policy_revision: body.expected_policy_revision }, actor, BULK_ACTOR_EMAIL);
}
