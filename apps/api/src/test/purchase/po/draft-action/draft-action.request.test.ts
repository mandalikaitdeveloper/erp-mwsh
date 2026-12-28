import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { waitForLockWaiters } from "../../../fixtures/race.js";
import {
    canonicalPoActionRequest,
    poActionRequestKey,
    runPoAction,
} from "../../../../modules/application/purchase/po/draft-action/draft-action.request.shared.js";

// T10 (be-basis, N5, BR18, S11): the request hash, the replay lookup before every state read, the key row inserted first in the
// action transaction, the P2002 re-read, and the response write (flow.md → Idempotency in the action transaction).
// The held-lock tests keep the first transaction open with a deferred promise (L475) and prove the wait from pg_stat_activity.

const ACTOR_ID = "po-action-request-test-actor";
const SCOPE_PREFIX = "po-merge:";
const scopeOf = (actorId: string): string => `${SCOPE_PREFIX}${actorId}`;

const cleanup = () => prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: scopeOf(ACTOR_ID) } } });
beforeEach(cleanup);
afterAll(cleanup);

const mergeBody = (extra: Record<string, unknown> = {}) => ({
    drafts: [{ slug: "b-draft", expected_version: 2 }, { slug: "a-draft", expected_version: 1 }],
    main_slug: "a-draft",
    reason: "Satu supplier",
    ...extra,
});
const keyOf = (idempotencyKey: string, body: unknown = mergeBody(), actorId = ACTOR_ID) =>
    poActionRequestKey({ action: "merge", actorId, idempotencyKey, request: body });
const parseResult = (stored: unknown) => stored as { slug: string };
const row = (key: string) => prisma.purchaseOrderActionRequest.findFirst({ where: { idempotency_scope: scopeOf(ACTOR_ID), idempotency_key: key } });

describe("the canonical request and the key (api.md → Idempotency and resend)", () => {
    test("keys sort, `drafts` and `line_slugs` sort by slug, and `idempotency_key` stays out of the hash", () => {
        const first = keyOf(randomUUID(), mergeBody());
        const second = keyOf(randomUUID(), {
            reason: "Satu supplier", main_slug: "a-draft", idempotency_key: randomUUID(),
            drafts: [{ expected_version: 1, slug: "a-draft" }, { expected_version: 2, slug: "b-draft" }],
        });
        expect(second.requestHash).toBe(first.requestHash);
        expect(first.requestHash).toMatch(/^[0-9a-f]{64}$/);

        const lines = (slugs: string[]) => keyOf(randomUUID(), { expected_version: 3, supplier_slug: "s", line_slugs: slugs, note: "n" }).requestHash;
        expect(lines(["l2", "l1", "l3"])).toBe(lines(["l1", "l2", "l3"]));
    });

    test("an absent optional field and null hash the same; another value hashes differently", () => {
        const base = { expected_version: 3, supplier_slug: "s", note: "n" };
        expect(keyOf(randomUUID(), { ...base, line_slugs: null }).requestHash).toBe(keyOf(randomUUID(), base).requestHash);
        expect(keyOf(randomUUID(), { ...base, target: undefined }).requestHash).toBe(keyOf(randomUUID(), base).requestHash);
        expect(keyOf(randomUUID(), { ...base, line_slugs: ["l1"] }).requestHash).not.toBe(keyOf(randomUUID(), base).requestHash);
        expect(keyOf(randomUUID(), { ...base, note: "m" }).requestHash).not.toBe(keyOf(randomUUID(), base).requestHash);
    });

    test("parts keep the request order (the first part is the first result)", () => {
        const part = (slug: string) => ({ lines: [{ line_slug: slug, quantity: 1 }] });
        const split = (parts: unknown[]) => keyOf(randomUUID(), { expected_version: 1, kind: "LINES", parts, keep: [], reason: null }).requestHash;
        expect(split([part("l1"), part("l2")])).not.toBe(split([part("l2"), part("l1")]));
        expect(canonicalPoActionRequest({ b: 1, a: { d: null, c: 2 } })).toEqual({ a: { c: 2 }, b: 1 });
    });

    test("the key is lowercased once; the scope holds the action and the actor id", () => {
        const upper = randomUUID().toUpperCase();
        const key = keyOf(upper);
        expect(key.key).toBe(upper.toLowerCase());
        expect(key.scope).toBe(`po-merge:${ACTOR_ID}`);
        expect(poActionRequestKey({ action: "supplier-change", actorId: "x", idempotencyKey: upper, request: {} }).scope).toBe("po-supplier-change:x");
        expect(poActionRequestKey({ action: "split", actorId: "x", idempotencyKey: upper, request: {} }).scope).toBe("po-split:x");
    });
});

describe("runPoAction: first run, replay, and conflict", () => {
    test("the key row is the first write: it exists with a null response inside the run and holds the response after the commit", async () => {
        const request = keyOf(randomUUID());
        let insideRow: unknown = "unread";
        let visibleOutside: unknown = "unread";
        const outcome = await runPoAction(prisma, {
            request, parse: parseResult,
            run: async (tx) => {
                insideRow = await tx.purchaseOrderActionRequest.findFirst({ where: { idempotency_key: request.key } });
                visibleOutside = await row(request.key);
                return { slug: "main" };
            },
        });

        expect(outcome).toEqual({ result: { slug: "main" }, replayed: false });
        expect(insideRow).toMatchObject({ response: null, request_hash: request.requestHash });
        expect(visibleOutside).toBeNull();
        expect(await row(request.key)).toMatchObject({ response: { slug: "main" }, request_hash: request.requestHash });
    });

    test("a stored row with the same hash returns its response with replayed true before any state read", async () => {
        const request = keyOf(randomUUID());
        await runPoAction(prisma, { request, parse: parseResult, run: async () => ({ slug: "first" }) });
        let ran = 0;
        const replay = await runPoAction(prisma, { request, parse: parseResult, run: async () => { ran += 1; return { slug: "second" }; } });

        expect(replay).toEqual({ result: { slug: "first" }, replayed: true });
        expect(ran).toBe(0);
    });

    test("the same key with another hash answers 409 IDEMPOTENCY_CONFLICT and runs nothing", async () => {
        const key = randomUUID();
        await runPoAction(prisma, { request: keyOf(key), parse: parseResult, run: async () => ({ slug: "first" }) });
        let ran = 0;
        const other = keyOf(key, mergeBody({ reason: "Alasan lain" }));

        await expect(runPoAction(prisma, { request: other, parse: parseResult, run: async () => { ran += 1; return { slug: "x" }; } }))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(ran).toBe(0);
    });

    test("another actor with the same key is a new request (the scope holds the actor id)", async () => {
        const key = randomUUID();
        await runPoAction(prisma, { request: keyOf(key), parse: parseResult, run: async () => ({ slug: "first" }) });
        const other = await runPoAction(prisma, { request: keyOf(key, mergeBody(), `${ACTOR_ID}-2`), parse: parseResult, run: async () => ({ slug: "second" }) });

        expect(other).toEqual({ result: { slug: "second" }, replayed: false });
        await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_scope: scopeOf(`${ACTOR_ID}-2`) } });
    });

    test("a refusal in run rolls the key row back, so a resend runs the checks again", async () => {
        const request = keyOf(randomUUID());
        await expect(runPoAction(prisma, { request, parse: parseResult, run: async () => { throw new Error("refused"); } })).rejects.toThrow("refused");
        expect(await row(request.key)).toBeNull();

        const resend = await runPoAction(prisma, { request, parse: parseResult, run: async () => ({ slug: "after" }) });
        expect(resend.replayed).toBe(false);
    });
});

describe("runPoAction: parallel first requests with one key (L475, L393)", () => {
    /** Starts A, holds its transaction open inside `run`, starts B, and waits until B waits on the unique index. */
    async function withHeldFirst(bodyOfB: unknown) {
        const key = randomUUID();
        let release!: () => void;
        const held = new Promise<void>((resolve) => { release = resolve; });
        let started!: () => void;
        const aStarted = new Promise<void>((resolve) => { started = resolve; });
        let ranB = 0;
        const a = runPoAction(prisma, { request: keyOf(key), parse: parseResult, run: async () => { started(); await held; return { slug: "from-a" }; } })
            .then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
        await aStarted;
        const b = runPoAction(prisma, { request: keyOf(key, bodyOfB), parse: parseResult, run: async () => { ranB += 1; return { slug: "from-b" }; } })
            .then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
        await waitForLockWaiters(1);
        return { key, release, a, b, ranB: () => ranB };
    }

    test("B waits while A holds its transaction, then replays A's response with replayed true", async () => {
        const held = await withHeldFirst(mergeBody());
        expect(held.ranB()).toBe(0);
        held.release();
        const [a, b] = await Promise.all([held.a, held.b]);

        expect(a).toEqual({ ok: true, value: { result: { slug: "from-a" }, replayed: false } });
        expect(b).toEqual({ ok: true, value: { result: { slug: "from-a" }, replayed: true } });
        expect(held.ranB()).toBe(0);
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_scope: scopeOf(ACTOR_ID), idempotency_key: held.key } })).toBe(1);
    });

    test("with another body B gets 409 IDEMPOTENCY_CONFLICT after A commits", async () => {
        const held = await withHeldFirst(mergeBody({ reason: "Alasan lain" }));
        held.release();
        const [a, b] = await Promise.all([held.a, held.b]);

        expect(a.ok).toBe(true);
        expect(b).toMatchObject({ ok: false, error: { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" } });
        expect(held.ranB()).toBe(0);
    });

    test("when A rolls back, B runs as the first request", async () => {
        const key = randomUUID();
        let release!: () => void;
        const held = new Promise<void>((resolve) => { release = resolve; });
        let started!: () => void;
        const aStarted = new Promise<void>((resolve) => { started = resolve; });
        const a = runPoAction(prisma, { request: keyOf(key), parse: parseResult, run: async () => { started(); await held; throw new Error("refused"); } })
            .then(() => "ok", (error: unknown) => (error as Error).message);
        await aStarted;
        const b = runPoAction(prisma, { request: keyOf(key), parse: parseResult, run: async () => ({ slug: "from-b" }) });
        await waitForLockWaiters(1);
        release();

        expect(await a).toBe("refused");
        expect(await b).toEqual({ result: { slug: "from-b" }, replayed: false });
    });
});
