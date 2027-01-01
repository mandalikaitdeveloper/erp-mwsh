import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { PURCHASE_ORDER_PAYMENT_TERM_LIMIT } from "@erp/shared/purchase/po/po.schema";
import { encryptAccess } from "../../../../lib/paseto.js";
import { cancelPurchaseOrderPayment, recordPurchaseOrderPayment, type RecordPaymentInput } from "../../../../modules/application/purchase/po/payment-term/payment-term.service.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";
import {
    PAYMENT_FIXTURE_ACTOR as ACTOR, cleanupPaymentFixtures, dayOf, paymentFixtureSystem as system, readTerms, seedPaymentPo,
    type PaymentPoFixture,
} from "./payment.fixture.js";

// po-payment-term T9: `recordPurchaseOrderPayment` checks the target term, stores the remainder choice, and creates the new term
// (BR2, BR5, BR6, BR7, S11, D13, D14).
// bun test --serial src/test/purchase/po/payment/payment.term-choice.record.test.ts

const PREFIX = "ptt-record";
const OTHER = "ptt-rec-oth";
const TEN_MILLION = 10_000_000;
const PAID_ON = "2026-02-01";
let po: PaymentPoFixture;
let superToken = "";

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "ptt-record@test.local" });
});
beforeEach(async () => {
    po = await seedPaymentPo(PREFIX, { amounts: [TEN_MILLION, TEN_MILLION], dueDates: ["2027-01-15", "2027-02-15"] });
});
afterAll(async () => {
    await cleanupPaymentFixtures(PREFIX);
    await cleanupPaymentFixtures(OTHER);
});

const currentVersion = async (): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } })).version;
const view = async () => (await readTerms(po.id)).map((row) => [row.amount, row.paid, row.status]);
const termRows = () => prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
const paymentRows = () => prisma.purchaseOrderPayment.findMany({ where: { po_id: po.id }, orderBy: { created_at: "asc" } });
const termSlug = (position: number): string => po.terms[position - 1]!.slug;

const body = async (amount: string, over: Partial<RecordPaymentInput> = {}): Promise<RecordPaymentInput> => ({
    amount, paid_on: dayOf(PAID_ON), term_slug: termSlug(1), expected_version: await currentVersion(), idempotency_key: randomUUID(), ...over,
});
const record = async (input: RecordPaymentInput) => recordPurchaseOrderPayment(po.slug, input, system, ACTOR);
const pay = async (amount: string, over: Partial<RecordPaymentInput> = {}) => record(await body(amount, over));

/** AC6: Termin 1 paid in full, then Rp 7.000.000 on Termin 2 with `Pindah`, so Termin 3 of Rp 3.000.000 is created. */
const createNewTerm = async (over: Partial<RecordPaymentInput> = {}) => {
    await pay(String(TEN_MILLION));
    const input = await body("7000000", { term_slug: termSlug(2), remainder_choice: "MOVE", new_term_due_date: dayOf("2027-03-01"), ...over });
    return { input, result: await record(input) };
};

const expectNothingStored = async (payments = 0) => {
    expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(payments);
    expect(await termRows()).toHaveLength(2);
};

describe("target term (BR2)", () => {
    test("AC2: a payment for Termin 2 while Termin 1 is open is 422 'Lunasi Termin 1 dulu' and stores nothing", async () => {
        const version = await currentVersion();

        await expect(pay("1000000", { term_slug: termSlug(2) })).rejects.toMatchObject({
            statusCode: 422, code: "PAYMENT_TERM_NOT_PAYABLE", message: "Lunasi Termin 1 dulu",
        });

        await expectNothingStored();
        expect(await currentVersion()).toBe(version);
    });

    test("AC2: the route answers 422 with the code and stores nothing", async () => {
        const input = await body("1000000", { term_slug: termSlug(2) });

        const res = await app.request(`/api/app/purchase/po/${po.slug}/payments`, {
            method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${superToken}` },
            body: JSON.stringify({ ...input, paid_on: PAID_ON }),
        });

        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "PAYMENT_TERM_NOT_PAYABLE", message: "Lunasi Termin 1 dulu" });
        await expectNothingStored();
    });

    test("a closed term is 422 'Termin 1 sudah lunas'", async () => {
        await pay(String(TEN_MILLION));

        await expect(pay("1000000", { term_slug: termSlug(1) })).rejects.toMatchObject({
            statusCode: 422, code: "PAYMENT_TERM_NOT_PAYABLE", message: "Termin 1 sudah lunas",
        });

        await expectNothingStored(1);
    });

    test("an unknown term_slug and a term of another PO are 422 'Termin tidak ditemukan'", async () => {
        const other = await seedPaymentPo(OTHER, { amounts: [1000] });
        const notFound = { statusCode: 422, code: "PAYMENT_TERM_NOT_PAYABLE", message: "Termin tidak ditemukan" };

        await expect(pay("1000000", { term_slug: "no-such-term" })).rejects.toMatchObject(notFound);
        await expect(pay("1000000", { term_slug: other.terms[0]!.slug })).rejects.toMatchObject(notFound);

        await expectNothingStored();
    });

    test("the amount guard runs before the target check (api.md row 5 before rows 6–8)", async () => {
        await expect(pay("20000001", { term_slug: termSlug(2) })).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["amount"] }] });
    });
});

describe("remainder choice (BR5)", () => {
    test("AC3: KEEP leaves Termin 1 open with paid 4.000.000 and Termin 2 unchanged", async () => {
        await pay("4000000", { remainder_choice: "KEEP" });

        expect(await view()).toEqual([["10000000.00", "4000000.00", "UNPAID"], ["10000000.00", "0.00", "UNPAID"]]);
        expect((await paymentRows()).map((row) => row.remainder_choice)).toEqual(["KEEP"]);
    });

    test("an absent choice is KEEP", async () => {
        await pay("4000000");

        expect(await view()).toEqual([["10000000.00", "4000000.00", "UNPAID"], ["10000000.00", "0.00", "UNPAID"]]);
        expect((await paymentRows()).map((row) => row.remainder_choice)).toEqual(["KEEP"]);
    });

    test("AC4: the next payment closes Termin 1 with two payments and leaves Termin 2 unchanged", async () => {
        await pay("4000000", { remainder_choice: "KEEP" });

        const { data } = await pay("6000000");

        expect(await view()).toEqual([["10000000.00", "10000000.00", "PAID"], ["10000000.00", "0.00", "UNPAID"]]);
        expect((await paymentRows()).map((row) => [row.amount.toFixed(2), row.first_term_slug])).toEqual([["4000000.00", termSlug(1)], ["6000000.00", termSlug(1)]]);
        expect(data.recorded_payment).toMatchObject({ first_term_slug: termSlug(1) });
    });

    test("AC5: MOVE closes Termin 1 at 4.000.000 and Termin 2 becomes 16.000.000", async () => {
        await pay("4000000", { remainder_choice: "MOVE", new_term_due_date: dayOf("2027-03-01") });

        expect(await view()).toEqual([["4000000.00", "4000000.00", "PAID"], ["16000000.00", "0.00", "UNPAID"]]);
        expect((await paymentRows()).map((row) => row.remainder_choice)).toEqual(["MOVE"]);
    });

    test("AC8: 12.000.000 closes Termin 1 and pays 2.000.000 on Termin 2", async () => {
        await pay("12000000");

        expect(await view()).toEqual([["10000000.00", "10000000.00", "PAID"], ["10000000.00", "2000000.00", "UNPAID"]]);
        expect((await paymentRows()).map((row) => row.remainder_choice)).toEqual(["KEEP"]);
    });

    test("an exact payment stores KEEP even when the request says MOVE", async () => {
        await pay(String(TEN_MILLION), { remainder_choice: "MOVE" });

        expect((await paymentRows()).map((row) => row.remainder_choice)).toEqual(["KEEP"]);
        expect(await view()).toEqual([["10000000.00", "10000000.00", "PAID"], ["10000000.00", "0.00", "UNPAID"]]);
    });

    test("AC9: 20.000.001 is 422 on the amount and stores nothing", async () => {
        await expect(pay("20000001")).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["amount"] }] });

        await expectNothingStored();
    });
});

describe("new term (BR6)", () => {
    test("AC6: MOVE on the last open term creates Termin 3 of 3.000.000 due 2027-03-01, linked to the payment", async () => {
        const { result } = await createNewTerm();

        expect(await view()).toEqual([["10000000.00", "10000000.00", "PAID"], ["7000000.00", "7000000.00", "PAID"], ["3000000.00", "0.00", "UNPAID"]]);
        const terms = await termRows();
        const payment = (await paymentRows()).at(-1)!;
        expect(terms[2]).toMatchObject({ sort_order: terms[1]!.sort_order + 1, created_by_payment_id: payment.id });
        expect(terms[2]!.due_date.toISOString().slice(0, 10)).toBe("2027-03-01");
        expect(terms[2]!.planned_amount.toFixed(2)).toBe("0.00");
        expect(result.data.payment_terms).toHaveLength(3);
        expect(result.data.payment_terms?.at(-1)).toMatchObject({ created_by_payment_slug: payment.slug });
        expect(payment.first_term_slug).toBe(termSlug(2));
    });

    test("AC7: MOVE on the last open term without a due date is 422 on new_term_due_date and stores nothing", async () => {
        await pay(String(TEN_MILLION));
        const version = await currentVersion();

        await expect(pay("7000000", { term_slug: termSlug(2), remainder_choice: "MOVE" })).rejects.toMatchObject({
            statusCode: 422, message: "Jatuh tempo termin baru wajib diisi",
            details: [{ path: ["new_term_due_date"], message: "Jatuh tempo termin baru wajib diisi" }],
        });

        await expectNothingStored(1);
        expect(await currentVersion()).toBe(version);
    });

    test("AC7: the route answers 422 on the new_term_due_date field", async () => {
        await pay(String(TEN_MILLION));
        const input = await body("7000000", { term_slug: termSlug(2), remainder_choice: "MOVE" });

        const res = await app.request(`/api/app/purchase/po/${po.slug}/payments`, {
            method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${superToken}` },
            body: JSON.stringify({ ...input, paid_on: PAID_ON }),
        });

        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ details: [{ path: ["new_term_due_date"] }] });
        await expectNothingStored(1);
    });

    test("a due date before paid_on is 422; the same day is accepted", async () => {
        await pay(String(TEN_MILLION));
        const message = "Jatuh tempo termin baru tidak boleh sebelum tanggal bayar";

        await expect(pay("7000000", { term_slug: termSlug(2), remainder_choice: "MOVE", new_term_due_date: dayOf("2026-01-31") })).rejects.toMatchObject({
            statusCode: 422, message, details: [{ path: ["new_term_due_date"], message }],
        });
        await expectNothingStored(1);

        await pay("7000000", { term_slug: termSlug(2), remainder_choice: "MOVE", new_term_due_date: dayOf(PAID_ON) });
        expect(await termRows()).toHaveLength(3);
    });

    test("a due date is ignored when no new term is needed", async () => {
        await pay("4000000", { remainder_choice: "KEEP", new_term_due_date: dayOf("2020-01-01") });

        expect(await termRows()).toHaveLength(2);
    });
});

describe("idempotency (S11)", () => {
    test("a replay with the same key creates no second term", async () => {
        const { input, result } = await createNewTerm();

        const again = await record(input);

        expect(again.replayed).toBe(true);
        expect(again.data.recorded_payment).toEqual(result.data.recorded_payment);
        expect(await termRows()).toHaveLength(3);
        expect(await paymentRows()).toHaveLength(2);
    });

    test("another remainder_choice, term_slug, or due date under the same key is 409 IDEMPOTENCY_CONFLICT", async () => {
        const { input } = await createNewTerm();
        const conflict = { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" };

        await expect(record({ ...input, remainder_choice: "KEEP" })).rejects.toMatchObject(conflict);
        await expect(record({ ...input, term_slug: termSlug(1) })).rejects.toMatchObject(conflict);
        await expect(record({ ...input, new_term_due_date: dayOf("2027-04-01") })).rejects.toMatchObject(conflict);

        expect(await termRows()).toHaveLength(3);
        expect(await paymentRows()).toHaveLength(2);
    });

    test("an absent choice replays a KEEP request", async () => {
        const input = await body("4000000", { remainder_choice: "KEEP" });
        await record(input);
        const { remainder_choice: _dropped, ...withoutChoice } = input;

        expect((await record(withoutChoice)).replayed).toBe(true);
    });
});

describe("term limit (BR6, S22)", () => {
    const LIMIT_MESSAGE = `Maksimal ${PURCHASE_ORDER_PAYMENT_TERM_LIMIT} termin pembayaran; pilih Tetap di termin ini`;

    /** A PO that already holds the term limit; every term but the last is paid, so the last one is the target. */
    const seedFullPo = async (): Promise<string> => {
        po = await seedPaymentPo(PREFIX, { amounts: Array.from({ length: PURCHASE_ORDER_PAYMENT_TERM_LIMIT }, () => 1000) });
        await pay(String((PURCHASE_ORDER_PAYMENT_TERM_LIMIT - 1) * 1000));
        return termSlug(PURCHASE_ORDER_PAYMENT_TERM_LIMIT);
    };

    test("a MOVE that needs one term more is 422 on remainder_choice and stores nothing", async () => {
        const target = await seedFullPo();
        const version = await currentVersion();

        await expect(pay("500", { term_slug: target, remainder_choice: "MOVE", new_term_due_date: dayOf("2027-07-01") })).rejects.toMatchObject({
            statusCode: 422, message: LIMIT_MESSAGE, details: [{ path: ["remainder_choice"], message: LIMIT_MESSAGE }],
        });

        expect(await paymentRows()).toHaveLength(1);
        expect(await termRows()).toHaveLength(PURCHASE_ORDER_PAYMENT_TERM_LIMIT);
        expect(await currentVersion()).toBe(version);
    });

    test("KEEP on the same PO succeeds", async () => {
        const target = await seedFullPo();

        await pay("500", { term_slug: target, remainder_choice: "KEEP" });

        expect(await paymentRows()).toHaveLength(2);
        expect(await termRows()).toHaveLength(PURCHASE_ORDER_PAYMENT_TERM_LIMIT);
    });
});

describe("payment history rows (S14)", () => {
    const changeAfter = async (type: "PAYMENT_RECORDED" | "PAYMENT_CANCELLED") =>
        (await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: po.id, type }, orderBy: [{ created_at: "desc" }, { id: "desc" }] })).after;

    test("PAYMENT_RECORDED names the term, the choice, and the created term; no created_term without one", async () => {
        await pay(String(TEN_MILLION));
        expect(await changeAfter("PAYMENT_RECORDED")).toMatchObject({ term_slug: termSlug(1), remainder_choice: "KEEP" });
        expect(await changeAfter("PAYMENT_RECORDED")).not.toHaveProperty("created_term");

        await pay("7000000", { term_slug: termSlug(2), remainder_choice: "MOVE", new_term_due_date: dayOf("2027-03-01") });

        const created = (await termRows()).at(-1)!;
        expect(await changeAfter("PAYMENT_RECORDED")).toMatchObject({
            term_slug: termSlug(2), remainder_choice: "MOVE",
            created_term: { slug: created.slug, due_date: "2027-03-01", amount: "3000000.00" },
        });
    });

    test("PAYMENT_CANCELLED names each created term that the cancel removes", async () => {
        await createNewTerm();
        const created = (await termRows()).at(-1)!;
        const creating = (await paymentRows()).at(-1)!;

        await cancelPurchaseOrderPayment(po.slug, creating.slug, { note: "Salah", expected_version: await currentVersion(), idempotency_key: randomUUID() }, system, ACTOR);

        expect(await changeAfter("PAYMENT_CANCELLED")).toMatchObject({
            removed_terms: [{ slug: created.slug, sort_order: created.sort_order, due_date: "2027-03-01", amount: "3000000.00" }],
        });
    });

    test("PAYMENT_CANCELLED without a removed term has no removed_terms", async () => {
        await pay("4000000");
        const payment = (await paymentRows()).at(-1)!;

        await cancelPurchaseOrderPayment(po.slug, payment.slug, { note: "Salah", expected_version: await currentVersion(), idempotency_key: randomUUID() }, system, ACTOR);

        expect(await changeAfter("PAYMENT_CANCELLED")).not.toHaveProperty("removed_terms");
    });
});

describe("held PO lock (D14, L381)", () => {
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

    test("a record on the new term waits for the cancel that removes it, then answers 409 stale and stores nothing", async () => {
        await createNewTerm();
        const creating = (await paymentRows()).at(-1)!;
        const newTerm = (await termRows()).at(-1)!;
        const version = await currentVersion();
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

        const recordInput = await body("1000000", { term_slug: newTerm.slug, expected_version: version });
        // The cancel queues first, so it takes the lock first when the holder releases it.
        const cancelled = cancelPurchaseOrderPayment(po.slug, creating.slug, { note: "Salah", expected_version: version, idempotency_key: randomUUID() }, system, ACTOR).then((value) => value);
        const cancelSettled = Promise.allSettled([cancelled]);
        let recordSettled: Promise<PromiseSettledResult<unknown>[]>;
        try {
            await waitForWaiters(1);
            recordSettled = Promise.allSettled([record(recordInput).then((value) => value)]);
            await waitForWaiters(2);
        } finally {
            release();
            await holder;
        }

        expect((await cancelSettled)[0]).toMatchObject({ status: "fulfilled" });
        expect((await recordSettled)[0]).toMatchObject({ status: "rejected", reason: { statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" } });
        expect(await termRows()).toHaveLength(2);
        expect(await paymentRows()).toHaveLength(2);
    });
});
