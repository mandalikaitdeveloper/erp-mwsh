import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { allocatePurchaseOrderPayments } from "@erp/shared/purchase/po/payment/payment-allocation";
import { cancelPurchaseOrderPayment, isPaymentTotalGuardError, mapPaymentGuardError, recordPurchaseOrderPayment } from "../../../../modules/application/purchase/po/payment-term/payment-term.service.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    PAYMENT_FIXTURE_ACTOR as ACTOR, cleanupPaymentFixtures, openTermSlug, paymentFixtureSystem as system, payTermFixture, dayOf, readTerms, seedPaymentPo, todayFixture,
    type PaymentPoFixture,
} from "./payment.fixture.js";

const PREFIX = "ptt-svc";
let po: PaymentPoFixture;

beforeEach(async () => { po = await seedPaymentPo(PREFIX); });
afterAll(async () => { await cleanupPaymentFixtures(PREFIX); });

const currentVersion = async (): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } })).version;
const pay = async (amount: string, extra: { paid_on?: Date; note?: string; key?: string; actor?: RequestUser; email?: string; remainder_choice?: "KEEP" | "MOVE" } = {}) =>
    (await recordPurchaseOrderPayment(po.slug, {
        amount, paid_on: extra.paid_on ?? todayFixture(), ...(extra.note === undefined ? {} : { note: extra.note }),
        remainder_choice: extra.remainder_choice, term_slug: await openTermSlug(po.id), expected_version: await currentVersion(), idempotency_key: extra.key ?? randomUUID(),
    }, extra.actor ?? system, extra.email ?? ACTOR)).data;
const poRow = () => prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } });
const view = (rows: Awaited<ReturnType<typeof readTerms>>) => rows.map((row) => [row.amount, row.paid, row.status]);

describe("recordPurchaseOrderPayment — allocation", () => {
    test("AC1: 2.000 on 1.000 / 1.000 / 1.000 pays terms 1 and 2 and the PO is PARTIALLY_PAID", async () => {
        const detail = await pay("2000");
        expect(view(await readTerms(po.id))).toEqual([["1000.00", "1000.00", "PAID"], ["1000.00", "1000.00", "PAID"], ["1000.00", "0.00", "UNPAID"]]);
        expect(detail.payment_status).toBe("PARTIALLY_PAID");
        expect((await poRow()).payment_status).toBe("PARTIALLY_PAID");
        const payment = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } });
        expect(payment).toMatchObject({ source: "MANUAL", status: "ACTIVE", created_by: ACTOR, legacy_term_id: null });
        expect(payment.amount.toFixed(2)).toBe("2000.00");
        expect(payment.request_hash).toMatch(/^[0-9a-f]{64}$/);
    });

    test("AC2: 1.500 closes term 1 and stays on term 2, which stays open (po-payment-term BR4)", async () => {
        await pay("1500");
        expect(view(await readTerms(po.id))).toEqual([["1000.00", "1000.00", "PAID"], ["1000.00", "500.00", "UNPAID"], ["1000.00", "0.00", "UNPAID"]]);
    });

    test("AC3: 600 with MOVE closes term 1 at 600, term 2 becomes 1.400 with its old due date, term 3 stays 1.000", async () => {
        await pay("600", { remainder_choice: "MOVE" });
        expect(view(await readTerms(po.id))).toEqual([["600.00", "600.00", "PAID"], ["1400.00", "0.00", "UNPAID"], ["1000.00", "0.00", "UNPAID"]]);
        const second = await prisma.purchaseOrderPaymentTerm.findUniqueOrThrow({ where: { id: po.terms[1]!.id } });
        expect(second.due_date.getTime()).toBe(po.terms[1]!.due_date.getTime());
        expect(second.planned_amount.toFixed(2)).toBe("1000.00");
    });

    test("AC4: 600 on the last open term leaves it open with 400 left", async () => {
        await pay("2000");
        const detail = await pay("600");
        expect(view(await readTerms(po.id))).toEqual([["1000.00", "1000.00", "PAID"], ["1000.00", "1000.00", "PAID"], ["1000.00", "600.00", "UNPAID"]]);
        expect(detail.payment_status).toBe("PARTIALLY_PAID");
    });

    test("AC7: paying the whole remaining closes every term and the PO is PAID", async () => {
        await pay("600");
        const detail = await pay("2400");
        expect(view(await readTerms(po.id)).map((row) => row[2])).toEqual(["PAID", "PAID", "PAID"]);
        expect(detail.payment_status).toBe("PAID");
        expect((await poRow()).payment_status).toBe("PAID");
    });

    test("a closed term takes paid_at and paid_by from the payment that closed it; an open term has both null", async () => {
        await pay("1000", { email: "closer@test.local" });
        const rows = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
        expect(rows[0]).toMatchObject({ status: "PAID", paid_by: "closer@test.local" });
        expect(rows[0]!.paid_at).not.toBeNull();
        expect(rows[1]).toMatchObject({ status: "UNPAID", paid_at: null, paid_by: null });
    });

    test("percent_of_total follows the current amounts and stays positive", async () => {
        await pay("600", { remainder_choice: "MOVE" });
        const rows = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
        expect(rows.map((row) => row.percent_of_total.toFixed(2))).toEqual(["20.00", "46.67", "33.33"]);
    });

    test("AC14: a USD PO at 15.555,55 keeps the IDR total; term 1 closes at 60,00 (933.333,00) and term 2 becomes 140,00 (2.177.777,00)", async () => {
        po = await seedPaymentPo(PREFIX, { amounts: [100, 100], rate: "15555.55" });
        await pay("60", { remainder_choice: "MOVE" });
        const rows = await readTerms(po.id);
        expect(rows).toEqual([
            { amount: "60.00", paid: "60.00", status: "PAID", idr: "933333.00", paid_idr: "933333.00" },
            { amount: "140.00", paid: "0.00", status: "UNPAID", idr: "2177777.00", paid_idr: "0.00" },
        ]);
        const payment = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } });
        expect(payment.amount_idr.toFixed(2)).toBe("933333.00");
    });

    test("the term IDR total of the PO does not change when a remainder moves", async () => {
        po = await seedPaymentPo(PREFIX, { amounts: [100, 100, 100], rate: "15555.55" });
        const before = (await readTerms(po.id)).reduce((sum, row) => sum + Number(row.idr), 0);
        await pay("33.33", { remainder_choice: "MOVE" });
        const after = (await readTerms(po.id)).reduce((sum, row) => sum + Number(row.idr), 0);
        expect(after).toBeCloseTo(before, 2);
    });

    test("legacy pin: a PAID term behind an UNPAID term stays paid after a new payment", async () => {
        await payTermFixture(po.slug, po.terms[1]!.slug, ACTOR);
        await pay("500", { remainder_choice: "MOVE" });
        // Term 1 closes at 500 and moves 500 to the next OPEN term (term 3); term 2 stays paid at 1.000.
        expect(view(await readTerms(po.id))).toEqual([["500.00", "500.00", "PAID"], ["1000.00", "1000.00", "PAID"], ["1500.00", "0.00", "UNPAID"]]);
        expect((await poRow()).payment_status).toBe("PARTIALLY_PAID");
    });

    test("every write bumps the version and writes a PAYMENT_RECORDED change row", async () => {
        const before = await currentVersion();
        await pay("600", { note: "Transfer BCA" });
        expect(await currentVersion()).toBe(before + 1);
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: po.id, type: "PAYMENT_RECORDED" } });
        expect(change.created_by).toBe(ACTOR);
        expect(change.after).toMatchObject({ version: before + 1, amount: "600.00" });
        const payment = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } });
        expect(payment.note).toBe("Transfer BCA");
    });
});

describe("recordPurchaseOrderPayment — refusals", () => {
    test("BR3: an amount above the remaining payable is 422 at the amount field and stores nothing", async () => {
        await expect(pay("3000.01")).rejects.toMatchObject({
            statusCode: 422, code: "VALIDATION_ERROR", message: "Nominal melebihi sisa pembayaran PO (3.000,00)",
            details: [{ path: ["amount"], message: "Nominal melebihi sisa pembayaran PO (3.000,00)" }],
        });
        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(0);
        await pay("600");
        await expect(pay("2400.01")).rejects.toMatchObject({ statusCode: 422, message: "Nominal melebihi sisa pembayaran PO (2.400,00)" });
    });

    test("a PO that is fully paid refuses any further payment", async () => {
        await pay("3000");
        await expect(pay("0.01")).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["amount"] }] });
    });

    test("AC11: DRAFT, PENDING_APPROVAL, and CANCELLED POs refuse a payment and store nothing", async () => {
        for (const status of ["DRAFT", "PENDING_APPROVAL", "CANCELLED"] as const) {
            await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status } });
            await expect(pay("100")).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", message: "Termin Purchase Order tidak dapat dibayar pada status ini" });
        }
        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(0);
    });

    test.each(["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"] as const)("BR11: a payment is allowed on %s", async (status) => {
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status } });
        await expect(pay("100")).resolves.toMatchObject({ payment_status: "PARTIALLY_PAID" });
    });

    test("a paid_on date after today (Jakarta) is 422 at the paid_on field", async () => {
        const tomorrow = new Date(todayFixture().getTime() + 86_400_000);
        await expect(pay("100", { paid_on: tomorrow })).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["paid_on"] }] });
        await expect(pay("100", { paid_on: todayFixture() })).resolves.toBeDefined();
    });

    test("BE-SEC-02: a paid_on with a time part is stored as its Asia/Jakarta business day", async () => {
        // 18:30 UTC is 01:30 the next day in Jakarta. (A date in 2027 would be refused by the future-date guard.)
        await pay("100", { paid_on: new Date("2026-12-01T18:30:00.000Z") });
        await pay("100", { paid_on: new Date("2026-12-03T00:00:00.000Z") });
        const rows = await prisma.purchaseOrderPayment.findMany({ where: { po_id: po.id }, orderBy: { paid_on: "asc" } });
        expect(rows.map((row) => row.paid_on.toISOString().slice(0, 10))).toEqual(["2026-12-02", "2026-12-03"]);
    });

    test("an old expected_version is 409 STALE_PURCHASE_ORDER_VERSION and stores nothing", async () => {
        await expect(recordPurchaseOrderPayment(po.slug, { amount: "100", paid_on: todayFixture(), term_slug: po.terms[0]!.slug, expected_version: po.version + 7, idempotency_key: randomUUID() }, system, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(0);
    });

    test("a payer without the category pay key is 403 and stores nothing (AB4)", async () => {
        const other: RequestUser = { id: "po-payment-other", role: "staff", perms: ["purchase:po:import:pay"], is_system: false, email: "other@test.local" };
        await expect(pay("100", { actor: other })).rejects.toMatchObject({ statusCode: 403 });
        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(0);
    });

    test("an unknown PO is 404", async () => {
        await expect(recordPurchaseOrderPayment("missing-po", { amount: "100", paid_on: todayFixture(), term_slug: po.terms[0]!.slug, expected_version: 1, idempotency_key: randomUUID() }, system, ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("recordPurchaseOrderPayment — idempotency (AB2, S11)", () => {
    test("the same key and the same request replays: one payment, one version bump, the same detail", async () => {
        const key = randomUUID();
        const first = await recordPurchaseOrderPayment(po.slug, { amount: "600", paid_on: todayFixture(), term_slug: po.terms[0]!.slug, expected_version: po.version, idempotency_key: key }, system, ACTOR);
        const replay = await recordPurchaseOrderPayment(po.slug, { amount: "600", paid_on: todayFixture(), term_slug: po.terms[0]!.slug, expected_version: po.version, idempotency_key: key }, system, ACTOR);
        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(1);
        expect(first.replayed).toBe(false);
        expect(replay.replayed).toBe(true);
        expect(replay.data.version).toBe(first.data.version);
        expect(replay.data.payment_terms?.map((term) => term.amount)).toEqual(first.data.payment_terms?.map((term) => term.amount));
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "PAYMENT_RECORDED" } })).toBe(1);
    });

    test("the same key with another amount, date, or note is 409 IDEMPOTENCY_CONFLICT", async () => {
        const key = randomUUID();
        await recordPurchaseOrderPayment(po.slug, { amount: "600", paid_on: todayFixture(), note: "a", term_slug: po.terms[0]!.slug, expected_version: po.version, idempotency_key: key }, system, ACTOR);
        const base = { amount: "600", paid_on: todayFixture(), note: "a", term_slug: po.terms[0]!.slug, expected_version: po.version, idempotency_key: key };
        for (const other of [{ amount: "601" }, { note: "b" }, { paid_on: new Date(todayFixture().getTime() - 86_400_000) }]) {
            await expect(recordPurchaseOrderPayment(po.slug, { ...base, ...other }, system, ACTOR))
                .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        }
        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(1);
    });

    test("the same key from another actor is a new request", async () => {
        const key = randomUUID();
        await recordPurchaseOrderPayment(po.slug, { amount: "100", paid_on: todayFixture(), term_slug: po.terms[0]!.slug, expected_version: po.version, idempotency_key: key }, system, ACTOR);
        await recordPurchaseOrderPayment(po.slug, { amount: "100", paid_on: todayFixture(), term_slug: po.terms[0]!.slug, expected_version: po.version + 1, idempotency_key: key }, { ...system, email: "b@test.local" }, "b@test.local");
        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(2);
    });

    test("parallel calls with the same key and request make one payment and both succeed", async () => {
        const key = randomUUID();
        const call = () => recordPurchaseOrderPayment(po.slug, { amount: "600", paid_on: todayFixture(), term_slug: po.terms[0]!.slug, expected_version: po.version, idempotency_key: key }, system, ACTOR);
        const results = await Promise.allSettled(Array.from({ length: 6 }, call));
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(6);
        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(1);
        expect(await currentVersion()).toBe(po.version + 1);
    });

    test("a replay is checked before the PO status: a later cancel of the PO still returns the first result", async () => {
        const key = randomUUID();
        await recordPurchaseOrderPayment(po.slug, { amount: "600", paid_on: todayFixture(), term_slug: po.terms[0]!.slug, expected_version: po.version, idempotency_key: key }, system, ACTOR);
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "CANCELLED" } });
        await expect(recordPurchaseOrderPayment(po.slug, { amount: "600", paid_on: todayFixture(), term_slug: po.terms[0]!.slug, expected_version: po.version, idempotency_key: key }, system, ACTOR)).resolves.toBeDefined();
    });
});

describe("cancelPurchaseOrderPayment", () => {
    const cancel = async (paymentSlug: string, note = "Salah input", extra: { slug?: string; version?: number } = {}) =>
        (await cancelPurchaseOrderPayment(extra.slug ?? po.slug, paymentSlug, { note, expected_version: extra.version ?? await currentVersion(), idempotency_key: randomUUID() }, system, ACTOR)).data;
    const slugOf = async (amount: string) => (await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id, amount } })).slug;

    test("AC8: cancelling 600 replays 1.400 — term 1 paid 1.000, term 2 stays open with 400; the row stays with its note", async () => {
        await pay("600", { remainder_choice: "MOVE" });
        await pay("1400");
        expect(view(await readTerms(po.id))).toEqual([["600.00", "600.00", "PAID"], ["1400.00", "1400.00", "PAID"], ["1000.00", "0.00", "UNPAID"]]);
        const detail = await cancel(await slugOf("600"), "Dobel input");
        expect(view(await readTerms(po.id))).toEqual([["1000.00", "1000.00", "PAID"], ["1000.00", "400.00", "UNPAID"], ["1000.00", "0.00", "UNPAID"]]);
        expect(detail.payment_status).toBe("PARTIALLY_PAID");
        const row = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id, amount: "600" } });
        expect(row).toMatchObject({ status: "CANCELLED", cancel_note: "Dobel input", cancelled_by: ACTOR });
        expect(row.cancelled_at).not.toBeNull();
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "PAYMENT_CANCELLED" } })).toBe(1);
    });

    test("cancelling the only payment restores the plan and the status UNPAID", async () => {
        await pay("1500");
        const detail = await cancel(await slugOf("1500"));
        expect(view(await readTerms(po.id))).toEqual([["1000.00", "0.00", "UNPAID"], ["1000.00", "0.00", "UNPAID"], ["1000.00", "0.00", "UNPAID"]]);
        expect(detail.payment_status).toBe("UNPAID");
        const rows = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id } });
        expect(rows.every((row) => row.paid_at === null && row.paid_by === null)).toBe(true);
    });

    test("a cancelled payment frees the remaining payable for a new one", async () => {
        await pay("3000");
        await cancel(await slugOf("3000"));
        await expect(pay("3000")).resolves.toMatchObject({ payment_status: "PAID" });
    });

    test("cancelling twice is 409 PAYMENT_ALREADY_CANCELLED", async () => {
        await pay("600");
        const slug = await slugOf("600");
        await cancel(slug);
        await expect(cancel(slug)).rejects.toMatchObject({ statusCode: 409, code: "PAYMENT_ALREADY_CANCELLED" });
    });

    test("a payment of another PO is 404 and nothing changes", async () => {
        await pay("600");
        const slug = await slugOf("600");
        const other = await seedPaymentPo(`${PREFIX}-b`);
        try {
            await expect(cancelPurchaseOrderPayment(other.slug, slug, { note: "x", expected_version: other.version, idempotency_key: randomUUID() }, system, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
            expect((await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { slug } })).status).toBe("ACTIVE");
        } finally {
            await cleanupPaymentFixtures(`${PREFIX}-b`);
        }
    });

    test("a LEGACY payment can be cancelled: its term is open again (the old unpay)", async () => {
        await payTermFixture(po.slug, po.terms[0]!.slug, ACTOR);
        const legacy = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id, source: "LEGACY" } });
        const detail = await cancel(legacy.slug, "Salah tandai");
        expect(view(await readTerms(po.id))[0]).toEqual(["1000.00", "0.00", "UNPAID"]);
        expect(detail.payment_status).toBe("UNPAID");
        expect(await prisma.purchaseOrderPayment.findUniqueOrThrow({ where: { id: legacy.id } })).toMatchObject({ status: "CANCELLED", cancel_note: "Salah tandai" });
    });

    test("a stale version is 409 STALE_PURCHASE_ORDER_VERSION and nothing changes", async () => {
        await pay("100");
        const slug = await slugOf("100.00");
        await expect(cancel(slug, "x", { version: 1 })).rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        expect((await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { slug } })).status).toBe("ACTIVE");
    });

    test("a payer without the category key is 403", async () => {
        await pay("600");
        const slug = await slugOf("600");
        const other: RequestUser = { id: "po-payment-other", role: "staff", perms: ["purchase:po:import:pay"], is_system: false, email: "other@test.local" };
        await expect(cancelPurchaseOrderPayment(po.slug, slug, { note: "x", expected_version: await currentVersion(), idempotency_key: randomUUID() }, other, "other@test.local")).rejects.toMatchObject({ statusCode: 403 });
    });

    test.each(["DRAFT", "PENDING_APPROVAL", "CANCELLED"] as const)("a %s PO refuses a cancel with 422 and changes nothing", async (status) => {
        await pay("600", { remainder_choice: "MOVE" });
        const slug = await slugOf("600");
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status } });
        const before = await poRow();
        const changes = await prisma.purchaseOrderChange.count({ where: { po_id: po.id } });
        await expect(cancel(slug)).rejects.toMatchObject({ statusCode: 422 });
        expect((await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { slug } })).status).toBe("ACTIVE");
        expect(view(await readTerms(po.id))[0]).toEqual(["600.00", "600.00", "PAID"]);
        const after = await poRow();
        expect([after.version, after.payment_status]).toEqual([before.version, before.payment_status]);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id } })).toBe(changes);
    });

    test("a RECEIVED PO allows a cancel", async () => {
        await pay("600");
        const slug = await slugOf("600");
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "RECEIVED" } });
        const detail = await cancel(slug);
        expect(detail.payment_status).toBe("UNPAID");
        expect((await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { slug } })).status).toBe("CANCELLED");
    });

    test("the PAYMENT_CANCELLED change row holds the note, the payment, and the PO versions", async () => {
        await pay("600", { paid_on: dayOf("2026-12-01"), email: "payer@test.local" });
        const slug = await slugOf("600");
        const payment = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { slug } });
        const versionBefore = await currentVersion();
        await cancel(slug, "Dobel input");
        const rows = await prisma.purchaseOrderChange.findMany({ where: { po_id: po.id, type: "PAYMENT_CANCELLED" } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            reason: "Dobel input", created_by: ACTOR,
            before: { version: versionBefore, payment_status: "PARTIALLY_PAID" },
            after: { version: versionBefore + 1, payment_slug: slug, amount: "600.00", payment_status: "UNPAID", paid_total: "0.00", term_total: "3000.00" },
        });
        // The change row names the payment; its paid_on and creator stay on the payment row.
        expect(payment.created_by).toBe("payer@test.local");
        expect(payment.amount.toFixed(2)).toBe("600.00");
        expect(payment.paid_on.toISOString().slice(0, 10)).toBe("2026-12-01");
        expect((await poRow()).version).toBe(versionBefore + 1);
    });
});

describe("amend interaction (BR13, AC15)", () => {
    const amend = async (body: Parameters<typeof amendPurchaseOrder>[1] extends infer B ? Omit<B & object, "idempotency_key"> : never) =>
        amendPurchaseOrder(po.slug, { idempotency_key: randomUUID(), ...body } as Parameters<typeof amendPurchaseOrder>[1], system, ACTOR);

    test("AC15: a term closed at 600 refuses an amount change with PAID_PAYMENT_TERM_AMOUNT_LOCKED", async () => {
        await pay("600", { remainder_choice: "MOVE" });
        await expect(amend({
            expected_version: await currentVersion(), reason: "Ubah",
            payment_terms: [
                { slug: po.terms[0]!.slug, amount: 500, due_date: po.terms[0]!.due_date.toISOString() },
                { slug: po.terms[1]!.slug, amount: 1500, due_date: po.terms[1]!.due_date.toISOString() },
                { slug: po.terms[2]!.slug, amount: 1000, due_date: po.terms[2]!.due_date.toISOString() },
            ],
        })).rejects.toMatchObject({ statusCode: 400, code: "PAID_PAYMENT_TERM_AMOUNT_LOCKED" });
    });

    test("a partly paid last term locks its amount too", async () => {
        await pay("2600");
        await expect(amend({
            expected_version: await currentVersion(), reason: "Ubah",
            payment_terms: [
                { slug: po.terms[0]!.slug, amount: 1000, due_date: po.terms[0]!.due_date.toISOString() },
                { slug: po.terms[1]!.slug, amount: 1000, due_date: po.terms[1]!.due_date.toISOString() },
                { slug: po.terms[2]!.slug, amount: 900, due_date: po.terms[2]!.due_date.toISOString() },
            ],
        })).rejects.toMatchObject({ code: "PAID_PAYMENT_TERM_AMOUNT_LOCKED" });
    });

    test("an amend that moves a closed term keeps its payment pinned (no 500) and the allocation stays valid", async () => {
        await payTermFixture(po.slug, po.terms[0]!.slug, ACTOR);
        const version = await currentVersion();
        const result = await amend({
            expected_version: version, reason: "Tambah termin",
            payment_terms: [
                { slug: po.terms[0]!.slug, amount: 1000, due_date: po.terms[0]!.due_date.toISOString() },
                { amount: 1, due_date: "2027-01-01T00:00:00.000Z" },
                { slug: po.terms[1]!.slug, amount: 1000, due_date: po.terms[1]!.due_date.toISOString() },
                { slug: po.terms[2]!.slug, amount: 1000, due_date: po.terms[2]!.due_date.toISOString() },
            ],
        });
        expect(result.data.payment_terms).toHaveLength(4);
        expect((await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id, source: "LEGACY" } })).legacy_term_id).toBe(po.terms[0]!.id);
        expect((await readTerms(po.id))[0]).toMatchObject({ paid: "1000.00", status: "PAID" });
    });

    test("amend re-bases the plan: a later cancel recomputes from the amended plan", async () => {
        await pay("600", { remainder_choice: "MOVE" });
        // Terms are now 600 / 1.400 / 1.000. The amend moves 200 from term 3 to term 2: planned becomes 600 / 1.600 / 800.
        const result = await amend({
            expected_version: await currentVersion(), reason: "Geser 200",
            payment_terms: [
                { slug: po.terms[0]!.slug, amount: 600, due_date: po.terms[0]!.due_date.toISOString() },
                { slug: po.terms[1]!.slug, amount: 1600, due_date: po.terms[1]!.due_date.toISOString() },
                { slug: po.terms[2]!.slug, amount: 800, due_date: po.terms[2]!.due_date.toISOString() },
            ],
        });
        expect(result.data.payment_terms?.map((term) => term.amount)).toEqual([600, 1600, 800]);
        expect((await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } })).map((row) => row.planned_amount.toFixed(2))).toEqual(["600.00", "1600.00", "800.00"]);
        const slug = (await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } })).slug;
        await cancelPurchaseOrderPayment(po.slug, slug, { note: "Batal", expected_version: await currentVersion(), idempotency_key: randomUUID() }, system, ACTOR);
        expect(view(await readTerms(po.id))).toEqual([["600.00", "0.00", "UNPAID"], ["1600.00", "0.00", "UNPAID"], ["800.00", "0.00", "UNPAID"]]);
    });

    test("the PO payment status after an amend follows amounts", async () => {
        await pay("600", { remainder_choice: "MOVE" });
        const result = await amend({
            expected_version: await currentVersion(), reason: "Geser",
            payment_terms: [
                { slug: po.terms[0]!.slug, amount: 600, due_date: po.terms[0]!.due_date.toISOString() },
                { slug: po.terms[1]!.slug, amount: 1500, due_date: po.terms[1]!.due_date.toISOString() },
                { slug: po.terms[2]!.slug, amount: 900, due_date: po.terms[2]!.due_date.toISOString() },
            ],
        });
        expect(result.data.payment_status).toBe("PARTIALLY_PAID");
    });
});

describe("the stored terms always equal the allocation of the active payments", () => {
    test("after a mix of payments, a cancel, and a replay", async () => {
        await pay("700", { remainder_choice: "MOVE" });
        await pay("1300");
        await pay("250");
        const rows = await prisma.purchaseOrderPayment.findMany({ where: { po_id: po.id } });
        await cancelPurchaseOrderPayment(po.slug, rows.find((row) => row.amount.toFixed(2) === "1300.00")!.slug, { note: "x", expected_version: await currentVersion(), idempotency_key: randomUUID() }, system, ACTOR);
        const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
        const active = await prisma.purchaseOrderPayment.findMany({ where: { po_id: po.id, status: "ACTIVE" } });
        const expected = allocatePurchaseOrderPayments({
            terms: terms.map((term) => ({ key: term.id, planned_amount: term.planned_amount.toFixed(2), planned_amount_idr: term.planned_amount_idr.toFixed(2) })),
            payments: active.map((row) => ({ id: row.id, source: row.source, amount: row.amount.toFixed(2), paid_on: row.paid_on.toISOString().slice(0, 10), created_at: row.created_at.toISOString(), legacy_term_key: row.legacy_term_id, remainder_choice: row.remainder_choice })),
            exchange_rate: "1.000000",
        });
        expect(terms.map((term) => [term.amount.toFixed(2), term.paid_amount.toFixed(2)])).toEqual(expected.terms.map((term) => [term.amount, term.paid_amount]));
    });
});

describe("recordPurchaseOrderPayment — payment date and recorded_payment (Amendment 1)", () => {
    const recordOn = async (paidOn: Date) => recordPurchaseOrderPayment(po.slug, {
        amount: "100", paid_on: paidOn, term_slug: await openTermSlug(po.id), expected_version: await currentVersion(), idempotency_key: randomUUID(),
    }, system, ACTOR);

    test("AC1b: a payment dated before the Jakarta day the PO was created is 422 at paid_on and nothing is stored; the creation day itself is accepted", async () => {
        // Created 2026-11-04 (Jakarta), PO date 2026-12-01: a down payment before the PO date is real and accepted.
        po = await seedPaymentPo(PREFIX, { poDate: "2026-12-01", createdOn: "2026-11-04" });
        const before = await currentVersion();
        await expect(recordOn(dayOf("2026-11-03"))).rejects.toMatchObject({
            statusCode: 422,
            details: [{ path: ["paid_on"], message: "Tanggal bayar tidak boleh sebelum PO dibuat" }],
        });
        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(0);
        expect(await currentVersion()).toBe(before);
        await expect(recordOn(dayOf("2026-11-04"))).resolves.toBeDefined();
        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(1);
    });

    test("AC1: the answer names the new payment and the first term it touched (term 1 for 2.000)", async () => {
        const detail = await pay("2000");
        const stored = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } });
        expect(detail.recorded_payment).toEqual({ slug: stored.slug, first_term_slug: po.terms[0]!.slug });
    });

    test("AC3: 600 on a fresh PO touches term 1", async () => {
        const detail = await pay("600");
        expect(detail.recorded_payment?.first_term_slug).toBe(po.terms[0]!.slug);
    });

    test("a later payment names the first term it paid into, not the first open term of the PO", async () => {
        await pay("2000");
        const detail = await pay("500");
        expect(detail.recorded_payment?.first_term_slug).toBe(po.terms[2]!.slug);
    });

    test("a backdated payment names the first term it touched in date order", async () => {
        await pay("1000", { paid_on: todayFixture() });
        const detail = await pay("500", { paid_on: dayOf("2026-02-01") });
        // The backdated 500 sorts first: it pays term 1 (500), and the older payment moves on.
        expect(detail.recorded_payment?.first_term_slug).toBe(po.terms[0]!.slug);
    });

    test("a replay returns the same recorded_payment and writes nothing", async () => {
        const key = randomUUID();
        const body = { amount: "2000", paid_on: todayFixture(), term_slug: po.terms[0]!.slug, expected_version: po.version, idempotency_key: key };
        const first = await recordPurchaseOrderPayment(po.slug, body, system, ACTOR);
        const replay = await recordPurchaseOrderPayment(po.slug, body, system, ACTOR);
        expect(replay.replayed).toBe(true);
        expect(replay.data.recorded_payment).toEqual(first.data.recorded_payment);
        expect(first.data.recorded_payment?.first_term_slug).toBe(po.terms[0]!.slug);
    });

    test("S11: the first term is stored on the payment row, and a replay after the payment was cancelled returns the first answer", async () => {
        const key = randomUUID();
        const body = { amount: "2000", paid_on: todayFixture(), term_slug: po.terms[0]!.slug, expected_version: po.version, idempotency_key: key };
        const first = await recordPurchaseOrderPayment(po.slug, body, system, ACTOR);
        const stored = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } });
        expect(stored.first_term_slug).toBe(po.terms[0]!.slug);
        await cancelPurchaseOrderPayment(po.slug, stored.slug, { note: "Salah nominal", expected_version: await currentVersion(), idempotency_key: randomUUID() }, system, ACTOR);
        const replay = await recordPurchaseOrderPayment(po.slug, body, system, ACTOR);
        expect(replay.replayed).toBe(true);
        expect(replay.data.recorded_payment).toEqual(first.data.recorded_payment);
        expect(replay.data.recorded_payment?.first_term_slug).toBe(po.terms[0]!.slug);
    });

    test("paying the whole payable names term 1", async () => {
        const detail = await pay("3000");
        expect(detail.recorded_payment?.first_term_slug).toBe(po.terms[0]!.slug);
    });
});

describe("cancelPurchaseOrderPayment — idempotency key (Amendment 1, AC8b)", () => {
    const record600 = async () => {
        await pay("600");
        return (await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } })).slug;
    };
    const cancelWith = async (paymentSlug: string, key: string, note = "Salah nominal", version?: number) =>
        cancelPurchaseOrderPayment(po.slug, paymentSlug, { note, expected_version: version ?? await currentVersion(), idempotency_key: key }, system, ACTOR);

    test("the cancel stores its key and the request hash on the cancelled row", async () => {
        const slug = await record600();
        const key = randomUUID();
        await cancelWith(slug, key);
        const row = await prisma.purchaseOrderPayment.findUniqueOrThrow({ where: { slug } });
        expect(row.cancel_idempotency_key).toBe(key);
        expect(row.cancel_request_hash).toMatch(/^[0-9a-f]{64}$/);
    });

    test("a repeat with the same key and payload is a replay: the current detail, one change row, no second write", async () => {
        const slug = await record600();
        const key = randomUUID();
        const version = await currentVersion();
        const first = await cancelWith(slug, key, "Salah nominal", version);
        const replay = await cancelWith(slug, key, "Salah nominal", version);
        expect(first.replayed).toBe(false);
        expect(replay.replayed).toBe(true);
        expect(replay.data.version).toBe(first.data.version);
        expect(replay.data.payment_status).toBe("UNPAID");
        expect(await currentVersion()).toBe(version + 1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "PAYMENT_CANCELLED" } })).toBe(1);
    });

    test("a replay after a later change of the PO still returns the current detail", async () => {
        const slug = await record600();
        const key = randomUUID();
        const version = await currentVersion();
        await cancelWith(slug, key, "Salah nominal", version);
        await pay("100");
        const replay = await cancelWith(slug, key, "Salah nominal", version);
        expect(replay.replayed).toBe(true);
        expect(replay.data.version).toBe(await currentVersion());
    });

    test("the same key with another note is 409 IDEMPOTENCY_CONFLICT and writes nothing", async () => {
        const slug = await record600();
        const key = randomUUID();
        const version = await currentVersion();
        await cancelWith(slug, key, "Salah nominal", version);
        await expect(cancelWith(slug, key, "Catatan lain", version)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "PAYMENT_CANCELLED" } })).toBe(1);
        expect((await prisma.purchaseOrderPayment.findUniqueOrThrow({ where: { slug } })).cancel_note).toBe("Salah nominal");
    });

    test("another key on a cancelled payment stays 409 PAYMENT_ALREADY_CANCELLED", async () => {
        const slug = await record600();
        await cancelWith(slug, randomUUID());
        await expect(cancelWith(slug, randomUUID())).rejects.toMatchObject({ statusCode: 409, code: "PAYMENT_ALREADY_CANCELLED" });
    });

    test("a replay of the key of another payment is not a replay: the cancelled payment of the key is not this one", async () => {
        const first = await record600();
        await pay("700");
        const second = (await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id, amount: "700" } })).slug;
        const key = randomUUID();
        await cancelWith(first, key);
        await expect(cancelWith(second, key, "Salah nominal", await currentVersion())).resolves.toMatchObject({ replayed: false });
    });
});

describe("payment total guard error (BE-SEC-03)", () => {
    test("the commit error of the database guard is classified as a payment total guard error", async () => {
        // Two direct writes in one transaction push the active total above the term total (3.000); the deferred trigger fails the commit.
        const error = await prisma.$transaction(async (tx) => {
            for (const amount of ["2000", "1500"]) {
                await tx.purchaseOrderPayment.create({
                    data: { slug: `pay-guard-${amount}`, po_id: po.id, amount, amount_idr: amount, paid_on: dayOf("2026-02-01"), source: "MANUAL", idempotency_key: randomUUID(), created_by: ACTOR },
                });
            }
        }).then(() => null, (caught: unknown) => caught);
        expect(error).not.toBeNull();
        expect(isPaymentTotalGuardError(error)).toBe(true);
        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(0);
        expect(isPaymentTotalGuardError(new Error("connection reset"))).toBe(false);
    });

    const GUARD_MESSAGE = "purchase order payments exceed its term total";

    test("T02: mapPaymentGuardError maps the commit check_violation shapes of Prisma to 409 PAYMENT_TOTAL_EXCEEDED", () => {
        const shapes: unknown[] = [
            { code: "P2010", cause: { originalCode: "23514", originalMessage: GUARD_MESSAGE } },
            { code: "P2034", meta: { driverAdapterError: { cause: { originalCode: "23514", originalMessage: GUARD_MESSAGE } } } },
            { message: "Transaction failed", cause: { code: "23514", message: GUARD_MESSAGE } },
        ];
        for (const shape of shapes) {
            expect(mapPaymentGuardError(shape)).toMatchObject({ statusCode: 409, code: "PAYMENT_TOTAL_EXCEEDED" });
        }
    });

    test("T02: mapPaymentGuardError returns an unrelated error unchanged", () => {
        const unrelated = new Error("connection reset");
        const otherCheck = { cause: { originalCode: "23514", originalMessage: "another check" } };
        const otherCode = { cause: { originalCode: "23505", originalMessage: GUARD_MESSAGE } };
        expect(mapPaymentGuardError(unrelated)).toBe(unrelated);
        expect(mapPaymentGuardError(otherCheck)).toBe(otherCheck);
        expect(mapPaymentGuardError(otherCode)).toBe(otherCode);
    });
});
