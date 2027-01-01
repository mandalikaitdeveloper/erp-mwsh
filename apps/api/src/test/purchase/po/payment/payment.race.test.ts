import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { cancelPurchaseOrderPayment, recordPurchaseOrderPayment } from "../../../../modules/application/purchase/po/payment-term/payment-term.service.js";
import { PAYMENT_FIXTURE_ACTOR as ACTOR, cleanupPaymentFixtures, paymentFixtureSystem as system, openTermSlug, readTerms, seedPaymentPo, todayFixture, type PaymentPoFixture } from "./payment.fixture.js";

const PREFIX = "ptt-race";
let po: PaymentPoFixture;

/** Exact money sum (D07): never `Number`. */
const sumDecimal = (values: Array<Prisma.Decimal | string>): Prisma.Decimal => values.reduce<Prisma.Decimal>((sum, value) => sum.add(value), new Prisma.Decimal(0));

beforeEach(async () => { po = await seedPaymentPo(PREFIX); });
afterAll(async () => { await cleanupPaymentFixtures(PREFIX); });

async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> pg_backend_pid()`;
    return row?.waiting ?? 0;
}

async function waitForWaiters(count: number): Promise<void> {
    for (let attempt = 0; attempt < 200; attempt += 1) {
        if ((await lockWaiters()) >= count) return;
        await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`fewer than ${count} sessions waited on a lock`);
}

/** Hold the PO row lock in a test transaction; run `contenders` (started with .then so they reach the database); release. */
async function withHeldLock<T>(contenders: () => Array<Promise<T>>, waiters: number): Promise<PromiseSettledResult<T>[]> {
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let locked: () => void = () => undefined;
    const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${po.id} FOR UPDATE`;
        locked();
        await released;
    }, { timeout: 30_000 });
    await lockTaken;
    const started = contenders();
    const settled = Promise.allSettled(started);
    await waitForWaiters(waiters);
    release();
    await holder;
    return settled;
}

const record = async (amount: string, version: number, remainder_choice?: "KEEP" | "MOVE") => (await recordPurchaseOrderPayment(po.slug, { amount, paid_on: todayFixture(), term_slug: await openTermSlug(po.id), expected_version: version, idempotency_key: randomUUID(), remainder_choice }, system, ACTOR)).data;

describe("payment races (AB3, AB5)", () => {
    test("AB3: two payments of 2.000 on a payable of 3.000 — one succeeds, one is refused, the total never exceeds the payable", async () => {
        const results = await withHeldLock(() => [
            record("2000", po.version).then((value) => value),
            // Same version: the loser may be refused as stale or as above the remaining; both keep the invariant.
            record("2000", po.version).then((value) => value),
        ], 2);
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.find((result) => result.status === "rejected");
        expect(rejected?.status === "rejected" && rejected.reason).toMatchObject({ statusCode: expect.any(Number) });
        const active = await prisma.purchaseOrderPayment.findMany({ where: { po_id: po.id, status: "ACTIVE" } });
        expect(active).toHaveLength(1);
        expect(sumDecimal(active.map((row) => row.amount)).lte(3000)).toBe(true);
    });

    test("AB3: the second payment is read after the first — an amount above the new remaining is 422, not a silent overpay", async () => {
        // The second caller carries the version of the first result, so the version guard passes and only BR3 can refuse.
        const first = await record("2000", po.version);
        const results = await withHeldLock(() => [record("2000", first.version)], 1);
        expect(results[0]).toMatchObject({ status: "rejected", reason: { statusCode: 422, details: [{ path: ["amount"] }] } });
        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(1);
    });

    test("AB3: ten parallel payments of 1.000 on a payable of 3.000 make at most three payments", async () => {
        const results = await Promise.allSettled(Array.from({ length: 10 }, () => record("1000", po.version)));
        const ok = results.filter((result) => result.status === "fulfilled").length;
        expect(ok).toBeLessThanOrEqual(1); // all carry one version, so exactly one wins; the rest are stale
        const total = sumDecimal((await prisma.purchaseOrderPayment.findMany({ where: { po_id: po.id, status: "ACTIVE" } })).map((row) => row.amount));
        expect(total.lte(3000)).toBe(true);
    });

    test("AB5: a cancel of payment 1 racing a new payment serializes on the PO lock; the final terms equal a sequential run", async () => {
        const first = await record("1000", po.version);
        const firstSlug = (await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } })).slug;
        // Both carry the version after payment 1: one wins the lock, the other is refused as stale. The state is one of two valid ones.
        const results = await withHeldLock(() => [
            cancelPurchaseOrderPayment(po.slug, firstSlug, { note: "Salah", expected_version: first.version, idempotency_key: randomUUID() }, system, ACTOR).then((value) => value.data),
            record("500", first.version),
        ], 2);
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const active = await prisma.purchaseOrderPayment.findMany({ where: { po_id: po.id, status: "ACTIVE" } });
        const terms = await readTerms(po.id);
        // Whichever order the lock gave, the stored terms cover exactly the active payments, and the plan total is intact.
        const paid = sumDecimal(terms.map((row) => row.paid));
        expect(paid.eq(sumDecimal(active.map((row) => row.amount)))).toBe(true);
        expect(sumDecimal(terms.map((row) => row.amount)).eq(3000)).toBe(true);
    });

    test("AB5: a cancel and a payment that both read the final version run one after the other and both succeed", async () => {
        const first = await record("1000", po.version);
        const firstSlug = (await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } })).slug;
        const cancelled = await cancelPurchaseOrderPayment(po.slug, firstSlug, { note: "Salah", expected_version: first.version, idempotency_key: randomUUID() }, system, ACTOR);
        await record("500", cancelled.data.version, "MOVE");
        expect((await readTerms(po.id)).map((row) => [row.amount, row.paid, row.status])).toEqual([["500.00", "500.00", "PAID"], ["1500.00", "0.00", "UNPAID"], ["1000.00", "0.00", "UNPAID"]]);
    });

    test("AC8b: parallel cancels with one key and one payload write one cancel; the others replay it", async () => {
        const first = await record("1000", po.version);
        const firstSlug = (await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } })).slug;
        const body = { note: "Salah", expected_version: first.version, idempotency_key: randomUUID() };
        const results = await Promise.allSettled(Array.from({ length: 6 }, () => cancelPurchaseOrderPayment(po.slug, firstSlug, body, system, ACTOR)));
        expect(results.every((result) => result.status === "fulfilled")).toBe(true);
        const answers = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
        expect(answers.filter((answer) => !answer.replayed)).toHaveLength(1);
        expect(new Set(answers.map((answer) => answer.data.version)).size).toBe(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "PAYMENT_CANCELLED" } })).toBe(1);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } })).version).toBe(first.version + 1);
    });
});
