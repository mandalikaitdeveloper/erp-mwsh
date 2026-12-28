import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { bulkSubmitPurchaseOrders } from "../../../modules/application/purchase/po/approval/approval.service.js";
import { bulkRequestHash } from "../../../modules/application/purchase/po/approval/bulk-submit.shared.js";
import type { RequestPurchaseOrderBulkSubmitDTO } from "@erp/shared/purchase/po/po-draft.schema";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { BULK_ACTOR_EMAIL, bulkSubmitFixture, INHERITED_POLICY_REVISION } from "./po.bulk-submit.fixture.js";

// PU1 T28: races of the bulk key (AB2, plan N12). Held-lock races, not luck (L381, L475).

const fixture = bulkSubmitFixture(`PBR${Date.now().toString(36).slice(-6)}-`);

beforeEach(async () => { await fixture.setup(); });
afterEach(async () => { await fixture.cleanup(); });

type Draft = { slug: string; version: number };
const bodyOf = (drafts: readonly Draft[], key: string = randomUUID()): RequestPurchaseOrderBulkSubmitDTO => ({
    items: drafts.map((draft) => ({ slug: draft.slug, expected_version: draft.version })),
    expected_policy_revision: INHERITED_POLICY_REVISION,
    idempotency_key: key,
});
const holdPo = (slug: string) => holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM purchase_orders WHERE slug = ${slug} FOR UPDATE`; });
type Result = Awaited<ReturnType<typeof bulkSubmitPurchaseOrders>>;
const start = (call: Promise<Result>): { done: Promise<void>; value: () => Result | undefined } => {
    let value: Result | undefined;
    return { done: call.then((result) => { value = result; }), value: () => value };
};

describe("bulk submit races", () => {
    test("AB2: two identical requests in parallel submit each draft once; one answer is the stored result with replayed true", async () => {
        const actor = fixture.actor();
        const drafts = [await fixture.draft("L", true), await fixture.draft("L", true)] as [Draft, Draft];
        const body = bodyOf(drafts);
        const holder = await holdPo(drafts[0].slug);
        const [a, b] = [start(bulkSubmitPurchaseOrders(body, actor, BULK_ACTOR_EMAIL)), start(bulkSubmitPurchaseOrders(body, actor, BULK_ACTOR_EMAIL))];

        // Both requests claim or meet the claim, then run the loop and wait on the first draft.
        await waitForLockWaiters(2);
        await holder.release();
        await Promise.all([a.done, b.done]);

        const [first, second] = [a.value()!, b.value()!];
        expect([first.replayed, second.replayed].sort()).toEqual([false, true]);
        expect({ ...first, replayed: false }).toEqual({ ...second, replayed: false });
        expect([first.submitted_count, first.failed_count]).toEqual([2, 0]);
        for (const draft of drafts) expect(await fixture.stateOf(draft.slug)).toEqual({ status: "PENDING_APPROVAL", version: draft.version + 1, decisions: 1 });
        const rows = await prisma.purchaseOrderBulkRequest.findMany({ where: { idempotency_key: body.idempotency_key } });
        expect(rows).toHaveLength(1);
        expect(rows[0]?.response).not.toBeNull();
    });

    test("AB2: the claim loser runs the loop, loses the conditional response write, and returns the first stored result with replayed true", async () => {
        const actor = fixture.actor();
        const draft = await fixture.draft("L", true);
        const body = bodyOf([draft]);
        // Another run holds the claim (same hash, response null) and will write first.
        const claim = await prisma.purchaseOrderBulkRequest.create({ data: { idempotency_scope: `po-bulk-submit:${actor.id}`, idempotency_key: body.idempotency_key, request_hash: bulkRequestHash(body) } });
        const holder = await holdPo(draft.slug);
        const loser = start(bulkSubmitPurchaseOrders(body, actor, BULK_ACTOR_EMAIL));
        await waitForLockWaiters(1);
        const firstResult: Omit<Result, "replayed"> = { results: [{ slug: draft.slug, po_number: "POL-FIRST", outcome: "PUBLISHED", status: "ORDERED", code: null, missing: [], message: null }], submitted_count: 0, published_count: 1, failed_count: 0 };
        await prisma.purchaseOrderBulkRequest.update({ where: { id: claim.id }, data: { response: firstResult } });
        await holder.release();
        await loser.done;

        expect(loser.value()).toEqual({ ...firstResult, replayed: true });
        // The loop still ran, with one effect for the draft, and the stored response did not change.
        expect(await fixture.stateOf(draft.slug)).toEqual({ status: "PENDING_APPROVAL", version: draft.version + 1, decisions: 1 });
        expect((await prisma.purchaseOrderBulkRequest.findUniqueOrThrow({ where: { id: claim.id } })).response).toEqual(firstResult);
    });

    test("S2-F1: a request with the same key and another body gets 409 while the first holds the claim inside its loop, and changes no draft", async () => {
        const actor = fixture.actor();
        const [one, two] = [await fixture.draft("L", true), await fixture.draft("L", true)] as [Draft, Draft];
        const key = randomUUID();
        const holder = await holdPo(one.slug);
        const requestA = start(bulkSubmitPurchaseOrders(bodyOf([one], key), actor, BULK_ACTOR_EMAIL));
        // A holds the claim and waits inside its loop on the first draft.
        await waitForLockWaiters(1);

        await expect(bulkSubmitPurchaseOrders(bodyOf([one, two], key), actor, BULK_ACTOR_EMAIL)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await fixture.stateOf(two.slug)).toEqual({ status: "DRAFT", version: two.version, decisions: 0 });
        await holder.release();
        await requestA.done;
        expect(requestA.value()).toMatchObject({ replayed: false, submitted_count: 1, failed_count: 0 });
        expect(requestA.value()?.results.map((row) => row.slug)).toEqual([one.slug]);
        expect(await fixture.stateOf(one.slug)).toEqual({ status: "PENDING_APPROVAL", version: one.version + 1, decisions: 1 });
        expect(await fixture.stateOf(two.slug)).toEqual({ status: "DRAFT", version: two.version, decisions: 0 });
    });
});
