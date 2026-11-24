import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { hashRequest } from "../../../lib/idempotency.js";
import { createManualDraft } from "../../../modules/application/purchase/po/po.service.js";
import { deleteDraft } from "../../../modules/application/purchase/po/deleted-draft/deleted-draft.service.js";
import { lockDraftRequestKey } from "../../../modules/application/purchase/internal/draft-request.shared.js";
import { makeDiscountFixture } from "./po-discount.fixture.js";

// T2: manual draft create idempotency (docs/modules/purchase/po-draft-idempotency/README.md AC2, AC4, AC6, AC8, BR4, BR6, BR9).
const fx = makeDiscountFixture("pdis");
const scope = `po-draft:${fx.system.id}`;
// One fixed po_date: draftBody() takes new Date() per call, and a replay needs the same body.
const PO_DATE = new Date(new Date().toISOString().slice(0, 10));
// The timeout of the createManualDraft lock transaction (po.service.ts, PO_DRAFT_LOCK_TIMEOUT_MS).
// The test preload lowers it to 2 s, so S22 proves the timeout path without a 30 s wait (AC2).
const LOCK_TX_TIMEOUT_MS = env.PO_DRAFT_LOCK_TIMEOUT_MS;

beforeEach(fx.setup);
afterAll(async () => {
    await fx.cleanup();
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { actor_email: fx.actor } });
});

const request = (key: string, extra: Record<string, unknown> = {}, qty?: number) =>
    ({ ...fx.draftBody({ po_date: PO_DATE, ...extra }, qty), idempotency_key: key }) as never as Parameters<typeof createManualDraft>[0];
const create = (key: string, extra: Record<string, unknown> = {}, qty?: number) =>
    createManualDraft(request(key, extra, qty), fx.system, fx.actor);
const poCount = () => prisma.purchaseOrder.count({ where: { supplier: { code: fx.code } } });
const keyRows = (key: string) => prisma.purchaseCandidateDraftRequest.findMany({
    where: { idempotency_scope: scope, idempotency_key: key },
    select: { request_hash: true, po: { select: { slug: true } } },
});

async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

// Holds the request-key advisory lock in a test transaction until release() (held-lock race, T07).
async function holdRequestKeyLock(key: string, timeout = 20_000): Promise<{ release: () => Promise<void> }> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await lockDraftRequestKey(tx, { scope, key });
        taken();
        await released;
    }, { timeout });
    await lockTaken;
    return { release: async () => { release(); await holder; } };
}

describe("AC2: a replay with the same key and body", () => {
    test("returns the first draft with replayed true; one PO and one key row exist", async () => {
        const key = randomUUID();

        const first = await create(key);
        const second = await create(key);

        expect([first.replayed, second.replayed]).toEqual([false, true]);
        expect(second.data.slug).toBe(first.data.slug);
        expect(await poCount()).toBe(1);
        expect((await keyRows(key)).map((row) => row.po.slug)).toEqual([first.data.slug]);
    });
});

describe("AC4: parallel creates with one key", () => {
    test("give one PO; both calls return its slug", async () => {
        const key = randomUUID();
        const holder = await holdRequestKeyLock(key);

        const calls = Promise.allSettled([create(key), create(key)]);
        await waitUntil(async () => (await lockWaiters()) >= 2);
        await holder.release();
        const results = await calls;

        const values = results.map((result) => (result.status === "fulfilled" ? result.value : result.reason));
        expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
        const created = values as Array<{ data: { slug: string }; replayed: boolean }>;
        expect(created.map((result) => result.replayed).sort()).toEqual([false, true]);
        expect(created[0]?.data.slug).toBe(created[1]?.data.slug);
        expect(await poCount()).toBe(1);
    });
});

describe("S22: a key lock held past the lock transaction timeout", () => {
    test("is 409 PURCHASE_PO_DRAFT_LOCK_TIMEOUT and creates no PO", async () => {
        // The Prisma client is a Proxy, so spyOn cannot shorten the lock timeout; the preload sets it to 2 s.
        const key = randomUUID();
        const holder = await holdRequestKeyLock(key, LOCK_TX_TIMEOUT_MS + 10_000);
        const startedAt = performance.now();

        try {
            const call = create(key).then(() => null, (error: unknown) => error);
            await waitUntil(async () => (await lockWaiters()) >= 1);
            await Bun.sleep(LOCK_TX_TIMEOUT_MS + 1_000);
            await holder.release();

            expect(await call).toMatchObject({ statusCode: 409, code: "PURCHASE_PO_DRAFT_LOCK_TIMEOUT" });
        } finally {
            await holder.release();
        }

        // AC2: the configured timeout still proves the 409 conflict, and the wait stays under 5 s.
        expect(performance.now() - startedAt).toBeLessThan(5_000);
        expect(await poCount()).toBe(0);
        expect(await keyRows(key)).toEqual([]);
    });
});

describe("AC6: a replay after the draft changed", () => {
    test("returns the current draft, not the first response", async () => {
        const key = randomUUID();
        const first = await create(key);
        await fx.replace(first.data.slug, first.data.version, {}, 500);

        const replay = await create(key);

        expect(replay.replayed).toBe(true);
        expect(replay.data.slug).toBe(first.data.slug);
        expect(replay.data.version).toBe(2);
        expect(replay.data.items?.map((item) => item.ordered_qty)).toEqual([500]);
    });
});

describe("AC8: a create that fails inside the transaction", () => {
    test("stores no key; the same key with a fixed body then creates the draft", async () => {
        const key = randomUUID();

        await expect(create(key, { charges: [fx.discount(1_000_001)] })).rejects.toMatchObject({ statusCode: 422, code: "PO_DISCOUNT_EXCEEDS_SUBTOTAL" });
        expect(await keyRows(key)).toEqual([]);
        expect(await poCount()).toBe(0);

        const fixed = await create(key);

        expect(fixed.replayed).toBe(false);
        expect((await keyRows(key)).map((row) => row.po.slug)).toEqual([fixed.data.slug]);
    });
});

describe("BR6: the same key with another body", () => {
    test("is 409 IDEMPOTENCY_CONFLICT and writes nothing", async () => {
        const key = randomUUID();
        const first = await create(key);

        await expect(create(key, {}, 999)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await poCount()).toBe(1);
        expect((await fx.stored(first.data.slug)).version).toBe(1);
        expect((await keyRows(key)).length).toBe(1);
    });
});

describe("BR9: the first draft was deleted", () => {
    test("the key row goes with it; the same key creates a new draft", async () => {
        const key = randomUUID();
        const first = await create(key);
        await deleteDraft(first.data.slug, { expected_version: 1, reason: "Duplikat" }, fx.system, fx.actor);
        expect(await keyRows(key)).toEqual([]);

        const again = await create(key);

        expect(again.replayed).toBe(false);
        expect(again.data.slug).not.toBe(first.data.slug);
        expect(await poCount()).toBe(1);
    });
});

describe("BR4: the request hash", () => {
    test("is hashRequest of the body without idempotency_key; a new key with the same body gives the same hash", async () => {
        const firstKey = randomUUID();
        const secondKey = randomUUID();
        const body = request(firstKey);
        const { idempotency_key: _key, ...payload } = body;

        await createManualDraft(body, fx.system, fx.actor);
        await createManualDraft({ ...body, idempotency_key: secondKey }, fx.system, fx.actor);

        const [firstRow] = await keyRows(firstKey);
        const [secondRow] = await keyRows(secondKey);
        expect(firstRow?.request_hash).toBe(hashRequest(payload));
        expect(secondRow?.request_hash).toBe(firstRow?.request_hash);
    });
});
