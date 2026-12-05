import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as ledger from "../../../../lib/item-stock-ledger.js";
import { reverse } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import {
    GFG_SLUG,
    REJECT_ACTOR,
    REVERSAL_NOW,
    balanceQty,
    cleanupRejects,
    holdDocumentLock,
    movementsOf,
    newRejectFixture,
    postNovemberReject,
    reverseBody,
    settle,
    waitUntilLockWaiters,
    type RejectFixture,
} from "./condition.fixture.js";

// Races of the FG reject reverse (api.md → Behavior rules; flow.md → Lock order, Reject and reverse (S7b), reverse checks 1–6;
// README AB21, AB22). The reverse takes the document row FOR UPDATE first (N3). A held-lock case proves the wait first (L381).
// The second reverse of one document sends the same `expected_version` as the first. The first reverse raises the version to 2,
// so the loser answers 409 STALE_VERSION: assertReversible checks the version before the reversed state (flow.md → reverse checks 3, 5).

let fixture: RejectFixture;
let original: { slug: string; id: string };

beforeEach(async () => {
    setSystemTime(REVERSAL_NOW);
    fixture = await newRejectFixture();
    original = await postNovemberReject(fixture, 4);
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
});

// True while the racer has not settled after a short wait. A racer that waits on a held lock stays pending.
async function stillPending(racer: Promise<unknown>): Promise<boolean> {
    const first = await Promise.race([racer.then(() => "settled"), Bun.sleep(200).then(() => "pending")]);
    return first === "pending";
}

// The reversal documents of the original (reversal_of_id points to it).
const reversalsOf = (originalId: string) =>
    prisma.itemStockConditionDocument.findMany({ where: { reversal_of_id: originalId }, orderBy: { created_at: "asc" } });

describe("FG reject reverse races (AB21, AB22)", () => {
    test("AB21: two parallel reverses of one document give one 201 and one 409 STALE_VERSION; one reversal pair posts", async () => {
        const outcomes = await Promise.all([
            settle(reverse(original.slug, reverseBody(), REJECT_ACTOR)),
            settle(reverse(original.slug, reverseBody(), REJECT_ACTOR)),
        ]);

        const winners = outcomes.filter((outcome) => outcome.ok);
        const losers = outcomes.filter((outcome) => !outcome.ok);
        expect(winners).toHaveLength(1);
        expect(losers).toHaveLength(1);
        expect(losers[0]).toMatchObject({ error: { statusCode: 409, code: "STALE_VERSION" } });

        const reversals = await reversalsOf(original.id);
        expect(reversals).toHaveLength(1);
        expect(await movementsOf(reversals[0]!.id)).toHaveLength(2);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
        const row = await prisma.itemStockConditionDocument.findUniqueOrThrow({ where: { id: original.id }, select: { status: true, version: true } });
        expect(row).toEqual({ status: "REVERSED", version: 2 });
    });

    test("a winner that commits between the pre-check reads leaves the loser 409 STALE_VERSION", async () => {
        // The first call of the loser's stock check runs the winner to its end (L389: the pre-check reads one snapshot).
        // The winner's own pre-check runs the same spy; the flag is off by then, so it passes straight through.
        const real = ledger.assertItemStockCovers;
        let armed = true;
        const spy = spyOn(ledger, "assertItemStockCovers").mockImplementation(async (...args: Parameters<typeof real>) => {
            if (armed) {
                armed = false;
                await reverse(original.slug, reverseBody(), REJECT_ACTOR);
            }
            return real(...args);
        });
        let outcome;
        try {
            outcome = await settle(reverse(original.slug, reverseBody(), REJECT_ACTOR));
        } finally {
            spy.mockRestore();
        }

        expect(outcome).toMatchObject({ ok: false, error: { statusCode: 409, code: "STALE_VERSION" } });
        const reversals = await reversalsOf(original.id);
        expect(reversals).toHaveLength(1);
        expect(await movementsOf(reversals[0]!.id)).toHaveLength(2);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
    });

    test("AB22: two reverses wait on a held document lock; the one that gets the lock second answers 409 STALE_VERSION", async () => {
        // The holder locks the document row FOR UPDATE. Both reverses pass the read-only pre-check, then wait on that row.
        const holder = await holdDocumentLock(original.id);
        const first = settle(reverse(original.slug, reverseBody(), REJECT_ACTOR));
        const second = settle(reverse(original.slug, reverseBody(), REJECT_ACTOR));
        try {
            await waitUntilLockWaiters(2);
            expect(await stillPending(first)).toBe(true);
            expect(await stillPending(second)).toBe(true);
        } finally {
            holder.release();
            await holder.done;
        }

        const outcomes = [await first, await second];
        expect(outcomes.filter((outcome) => outcome.ok)).toHaveLength(1);
        expect(outcomes.filter((outcome) => !outcome.ok)).toEqual([
            expect.objectContaining({ ok: false, error: expect.objectContaining({ statusCode: 409, code: "STALE_VERSION" }) }),
        ]);
        expect(await reversalsOf(original.id)).toHaveLength(1);
    });
});
