import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import * as ledger from "../../../../lib/item-stock-ledger.js";
import { adjust } from "../../../../modules/application/warehouse/stock/stock.service.js";
import { create, reverse } from "../../../../modules/application/warehouse/stock/condition/condition.service.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { newItem, postStock } from "../stock.fixture.js";
import {
    GFG_SLUG,
    QC_SLUG,
    REJECT_ACTOR,
    balanceQty,
    cleanupRejects,
    documentsOf,
    movementsOf,
    newRejectFixture,
    postNovemberReject,
    rejectBody,
    reverseBody,
    settle,
    type RejectFixture,
} from "./condition.fixture.js";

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
    test("reversals of different items with one key resolve the unique conflict to IDEMPOTENCY_CONFLICT", async () => {
        const otherId = await newItem("FG", "irj-fg-b", "IRJ FG B");
        await postStock(fixture.gfgId, [{ itemId: otherId, itemType: "FG", delta: 10 }]);
        const firstDocument = await create(rejectBody(fixture), REJECT_ACTOR);
        const secondDocument = await create(rejectBody(fixture, { item_id: otherId }), REJECT_ACTOR);
        const key = randomUUID();
        const real = ledger.postItemStockEntries;
        let entered!: () => void;
        let release!: () => void;
        const started = new Promise<void>((resolve) => { entered = resolve; });
        const released = new Promise<void>((resolve) => { release = resolve; });
        const spy = spyOn(ledger, "postItemStockEntries").mockImplementation(async (...args: Parameters<typeof real>) => {
            entered();
            await released;
            return real(...args);
        });
        const first = settle(reverse(firstDocument.document.slug, reverseBody({ idempotency_key: key }), REJECT_ACTOR));
        let second: ReturnType<typeof settle<Awaited<ReturnType<typeof reverse>>>> | undefined;
        try {
            await started;
            second = settle(reverse(secondDocument.document.slug, reverseBody({ idempotency_key: key }), REJECT_ACTOR));
            await waitForLockWaiters(1);
        } finally {
            release();
            spy.mockRestore();
        }
        expect(await first).toMatchObject({ ok: true, value: { replayed: false } });
        expect(await second).toMatchObject({ ok: false, error: { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" } });
        expect(await documentsOf(fixture.fgId)).toHaveLength(2);
        expect(await documentsOf(otherId)).toHaveLength(1);
    });

    test("different items with one key resolve the unique conflict to IDEMPOTENCY_CONFLICT", async () => {
        const otherId = await newItem("FG", "irj-fg-b", "IRJ FG B");
        await postStock(fixture.gfgId, [{ itemId: otherId, itemType: "FG", delta: 10 }]);
        const key = randomUUID();
        const real = ledger.postItemStockEntries;
        let entered!: () => void;
        let release!: () => void;
        const started = new Promise<void>((resolve) => { entered = resolve; });
        const released = new Promise<void>((resolve) => { release = resolve; });
        const spy = spyOn(ledger, "postItemStockEntries").mockImplementation(async (...args: Parameters<typeof real>) => {
            entered();
            await released;
            return real(...args);
        });
        const first = settle(create(rejectBody(fixture, { idempotency_key: key }), REJECT_ACTOR));
        let second: ReturnType<typeof settle<Awaited<ReturnType<typeof create>>>> | undefined;
        try {
            await started;
            second = settle(create(rejectBody(fixture, { item_id: otherId, idempotency_key: key }), REJECT_ACTOR));
            await waitForLockWaiters(1);
        } finally {
            release();
            spy.mockRestore();
        }
        expect(await first).toMatchObject({ ok: true, value: { replayed: false } });
        expect(await second).toMatchObject({ ok: false, error: { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" } });
        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
        expect(await documentsOf(otherId)).toHaveLength(0);
    });

    test.each(["create", "reverse"] as const)("a unique posting error without a replay returns STOCK_POSTING_CONFLICT for %s", async (action) => {
        const original = await postNovemberReject(fixture);
        const spy = spyOn(ledger, "postItemStockEntries").mockImplementation(async () => {
            throw new Prisma.PrismaClientKnownRequestError("unique", { code: "P2002", clientVersion: "test" });
        });
        try {
            const operation = action === "create" ? create(rejectBody(fixture), REJECT_ACTOR) : reverse(original.slug, reverseBody(), REJECT_ACTOR);
            await expect(operation).rejects.toMatchObject({ statusCode: 409, code: "STOCK_POSTING_CONFLICT" });
        } finally {
            spy.mockRestore();
        }
        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(4);
    });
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
    test("a reject waits for a Warehouse changed to QC and returns STOCK_LOCATION_INVALID", async () => {
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${fixture.gfgId} FOR UPDATE`;
            // Only one QC_INCOMING row can exist (BR35): the one QC Warehouse gives up the role, the Warehouse takes it.
            await tx.$executeRaw`UPDATE warehouses SET stock_role = 'STANDARD' WHERE stock_role = 'QC_INCOMING'`;
            await tx.$executeRaw`UPDATE warehouses SET stock_role = 'QC_INCOMING', type = ARRAY['RAW_MATERIAL']::"WarehouseType"[] WHERE id = ${fixture.gfgId}`;
        });
        const racer = settle(create(rejectBody(fixture), REJECT_ACTOR));
        try {
            await waitForLockWaiters(1);
            expect(await stillPending(racer)).toBe(true);
        } finally {
            await holder.release();
        }
        const outcome = await racer;
        // Give the role back to the one QC Warehouse for the other tests of this file.
        await prisma.warehouse.update({ where: { id: fixture.gfgId }, data: { stock_role: "STANDARD" } });
        await prisma.warehouse.update({ where: { slug: QC_SLUG }, data: { stock_role: "QC_INCOMING" } });
        expect(outcome).toMatchObject({ ok: false, error: { statusCode: 400, code: "STOCK_LOCATION_INVALID" } });
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
    });

    test("a reversal waits while a reject holds the same item lock and both preserve balances", async () => {
        const original = await postNovemberReject(fixture);
        const real = ledger.postItemStockEntries;
        let entered!: () => void;
        let release!: () => void;
        const started = new Promise<void>((resolve) => { entered = resolve; });
        const released = new Promise<void>((resolve) => { release = resolve; });
        let first = true;
        const spy = spyOn(ledger, "postItemStockEntries").mockImplementation(async (...args: Parameters<typeof real>) => {
            if (first) { first = false; entered(); await released; }
            return real(...args);
        });
        const posting = settle(create(rejectBody(fixture, { qty: 2 }), REJECT_ACTOR));
        let reversing: ReturnType<typeof settle<Awaited<ReturnType<typeof reverse>>>> | undefined;
        try {
            await started;
            reversing = settle(reverse(original.slug, reverseBody(), REJECT_ACTOR));
            await waitForLockWaiters(1);
            expect(await stillPending(reversing)).toBe(true);
        } finally {
            release();
            spy.mockRestore();
        }
        expect(await posting).toMatchObject({ ok: true });
        expect(await reversing).toMatchObject({ ok: true });
        const documents = await documentsOf(fixture.fgId);
        expect(documents).toHaveLength(3);
        for (const document of documents) expect(await movementsOf(document.id)).toHaveLength(2);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(8);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(2);
    });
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
