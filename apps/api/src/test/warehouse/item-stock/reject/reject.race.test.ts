import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { adjust } from "../../../../modules/application/warehouse/item-stock/stock/stock.service.js";
import { create } from "../../../../modules/application/warehouse/item-stock/reject/reject.service.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import {
    GFG_SLUG,
    REJECT_ACTOR,
    balanceQty,
    cleanupRejects,
    documentsOf,
    movementsOf,
    newRejectFixture,
    rejectBody,
    settle,
    type RejectFixture,
} from "./reject.fixture.js";

// Races of the FG reject create (api.md → Behavior rules; flow.md → Lock order, Reject and reverse (S7b); README AB21, AB22).
// The parallel cases prove the database result. The held-lock case proves the wait first: the racer stays pending while the
// test transaction holds the Warehouse row, and only then the holder commits (L381, L354 pattern).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");

let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newRejectFixture();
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

describe("FG reject create races (AB21)", () => {
    test("AB21: twenty parallel identical rejects give one document and one pair of movements", async () => {
        const body = rejectBody(fixture, { qty: 4 });

        const outcomes = await Promise.all(Array.from({ length: 20 }, () => settle(create(body, REJECT_ACTOR))));

        expect(outcomes.filter((outcome) => !outcome.ok)).toHaveLength(0);
        const values = outcomes.flatMap((outcome) => (outcome.ok ? [outcome.value] : []));
        expect(values.filter((value) => !value.replayed)).toHaveLength(1);
        expect(new Set(values.map((value) => value.document.slug)).size).toBe(1);

        const documents = await documentsOf(fixture.fgId);
        expect(documents).toHaveLength(1);
        const movements = await movementsOf(documents[0]!.id);
        expect(movements.map((movement) => `${movement.stock_condition}:${Number(movement.qty)}`).sort()).toEqual(["GOOD:4", "REJECT:4"]);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(4);
    });

    test("AB21: two rejects of 6 against GOOD 10 give one success and one 400 STOCK_INSUFFICIENT; the total stays 10", async () => {
        const outcomes = await Promise.all([
            settle(create(rejectBody(fixture, { qty: 6 }), REJECT_ACTOR)),
            settle(create(rejectBody(fixture, { qty: 6 }), REJECT_ACTOR)),
        ]);

        const winners = outcomes.filter((outcome) => outcome.ok);
        const losers = outcomes.filter((outcome) => !outcome.ok);
        expect(winners).toHaveLength(1);
        expect(losers).toHaveLength(1);
        expect(losers[0]).toMatchObject({ error: { statusCode: 400, code: "STOCK_INSUFFICIENT" } });

        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
        const good = await balanceQty(fixture.fgId, GFG_SLUG, "GOOD");
        const reject = await balanceQty(fixture.fgId, GFG_SLUG, "REJECT");
        expect(good).toBe(4);
        expect(reject).toBe(6);
        expect(good + reject).toBe(10);
    });
});

describe("FG reject held-lock races (AB22)", () => {
    test("AB22: a reject waits on a Warehouse lock that its holder sets to Trash, then answers 400 STOCK_LOCATION_INVALID", async () => {
        // The holder locks the Warehouse FOR UPDATE and sets it to Trash. It commits only after the reject waits.
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${fixture.gfgId} FOR UPDATE`;
            await tx.$executeRaw`UPDATE warehouses SET deleted_at = now() WHERE id = ${fixture.gfgId}`;
        });
        const racer = settle(create(rejectBody(fixture, { qty: 4 }), REJECT_ACTOR));
        try {
            await waitForLockWaiters(1);
            expect(await stillPending(racer)).toBe(true);
        } finally {
            await holder.release();
        }

        const outcome = await racer;
        expect(outcome).toMatchObject({ ok: false, error: { statusCode: 400, code: "STOCK_LOCATION_INVALID" } });
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
    });

    test("AB22: a reject and an adjust OUT of the same item race; GOOD never goes below zero", async () => {
        const [reject, adjustOut] = await Promise.all([
            settle(create(rejectBody(fixture, { qty: 6 }), REJECT_ACTOR)),
            settle(adjust("FG", {
                item_id: fixture.fgId,
                location_slug: GFG_SLUG,
                mode: "OUT",
                qty: 6,
                reason: "Keluar paralel",
                idempotency_key: randomUUID(),
            }, REJECT_ACTOR)),
        ]);

        const outcomes = [reject, adjustOut];
        expect(outcomes.filter((outcome) => outcome.ok)).toHaveLength(1);
        expect(outcomes.filter((outcome) => !outcome.ok)).toHaveLength(1);
        expect(outcomes.find((outcome) => !outcome.ok)).toMatchObject({ error: { statusCode: 400, code: "STOCK_INSUFFICIENT" } });

        // Either the reject won (GOOD 4, REJECT 6, one document) or the adjust won (GOOD 4, REJECT 0, no document).
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(4);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(reject.ok ? 6 : 0);
        expect(await documentsOf(fixture.fgId)).toHaveLength(reject.ok ? 1 : 0);
    });
});
