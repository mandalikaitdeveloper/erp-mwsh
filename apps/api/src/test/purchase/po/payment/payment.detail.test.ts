import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { detail, list } from "../../../../modules/application/purchase/po/po.service.js";
import { cancelPurchaseOrderPayment, recordPurchaseOrderPayment } from "../../../../modules/application/purchase/po/payment-term/payment-term.service.js";
import {
    PAYMENT_FIXTURE_ACTOR as ACTOR, cleanupPaymentFixtures, openTermSlug, paymentFixtureSystem as system, payTermFixture, seedPaymentPo, todayFixture,
    type PaymentPoFixture,
} from "./payment.fixture.js";

const PREFIX = "ptt-det";
let po: PaymentPoFixture;

beforeEach(async () => { po = await seedPaymentPo(PREFIX); });
afterAll(async () => { await cleanupPaymentFixtures(PREFIX); });

const day = (offset: number): Date => new Date(todayFixture().getTime() + offset * 86_400_000);
const record = async (amount: string, paidOn: Date, note?: string, remainder_choice?: "KEEP" | "MOVE") => {
    const version = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } })).version;
    return (await recordPurchaseOrderPayment(po.slug, { amount, paid_on: paidOn, ...(note === undefined ? {} : { note }), term_slug: await openTermSlug(po.id), expected_version: version, idempotency_key: randomUUID(), remainder_choice }, system, ACTOR)).data;
};

describe("PO detail — payment ledger fields", () => {
    test("fills the four term fields, the summary, and the payments newest first (paid_on DESC, created_at DESC)", async () => {
        await record("600", day(-3), "Tahap 1", "MOVE");
        await record("400", day(-1), undefined, "MOVE");
        await record("200", day(-1), "Sore");
        const data = await detail(po.slug, system);

        // Allocation in paid_on, created_at order: 600 closes term 1; 400 closes term 2 at 400 and moves 1.000 on; 200 sits on term 3.
        expect(data.payment_terms?.map((term) => [term.amount, term.planned_amount, term.paid_amount, term.status])).toEqual([
            [600, 1000, 600, "PAID"], [400, 1000, 400, "PAID"], [2000, 1000, 200, "UNPAID"],
        ]);
        expect(data.payment_terms?.every((term) => term.planned_amount_idr !== undefined && term.paid_amount_idr !== undefined)).toBe(true);
        expect(data.payment_summary).toEqual({ total_amount: 3000, paid_amount: 1200, remaining_amount: 1800 });
        expect(data.payments?.map((payment) => [payment.amount, payment.note])).toEqual([[200, "Sore"], [400, null], [600, "Tahap 1"]]);
        const first = data.payments![0]!;
        expect(first).toMatchObject({ status: "ACTIVE", source: "MANUAL", term_index: null, created_by: ACTOR, cancel_note: null, cancelled_by: null, cancelled_at: null });
        expect(first.slug).toMatch(/^pay-/);
        expect(first.paid_on).toBeInstanceOf(Date);
    });

    test("a cancelled payment stays in the history with its note, actor, and time, and leaves the summary", async () => {
        const recorded = await record("600", day(0));
        const slug = (await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } })).slug;
        await cancelPurchaseOrderPayment(po.slug, slug, { note: "Salah rekening", expected_version: recorded.version, idempotency_key: randomUUID() }, system, ACTOR);
        const data = await detail(po.slug, system);
        expect(data.payments).toHaveLength(1);
        expect(data.payments![0]).toMatchObject({ status: "CANCELLED", cancel_note: "Salah rekening", cancelled_by: ACTOR });
        expect(data.payments![0]!.cancelled_at).toBeInstanceOf(Date);
        expect(data.payment_summary).toEqual({ total_amount: 3000, paid_amount: 0, remaining_amount: 3000 });
    });

    test("term_index is set for LEGACY rows only (sort_order + 1 of the pinned term)", async () => {
        await payTermFixture(po.slug, po.terms[1]!.slug, ACTOR);
        await record("500", day(0));
        const data = await detail(po.slug, system);
        const legacy = data.payments!.find((payment) => payment.source === "LEGACY")!;
        const manual = data.payments!.find((payment) => payment.source === "MANUAL")!;
        expect(legacy.term_index).toBe(2);
        expect(manual.term_index).toBeNull();
    });

    test("an empty ledger gives an empty history and a summary at zero paid", async () => {
        const data = await detail(po.slug, system);
        expect(data.payments).toEqual([]);
        expect(data.payment_summary).toEqual({ total_amount: 3000, paid_amount: 0, remaining_amount: 3000 });
        expect(data.payment_terms?.map((term) => term.paid_amount)).toEqual([0, 0, 0]);
    });

    test("the detail parses with the shared detail schema", async () => {
        await payTermFixture(po.slug, po.terms[0]!.slug, ACTOR);
        await record("700", day(0));
        const parsed = ResponsePurchaseOrderSchema.safeParse(await detail(po.slug, system));
        expect(parsed.success).toBe(true);
    });

    test("D09: the number of ledger queries does not grow with the number of payments", async () => {
        const countLedgerQueries = async (): Promise<number> => {
            const original = Client.prototype.query;
            let count = 0;
            Client.prototype.query = function patched(this: Client, ...args: unknown[]) {
                const first = args[0];
                const text = typeof first === "string" ? first : typeof first === "object" && first !== null && "text" in first ? String((first as { text: unknown }).text) : "";
                if (text.includes("purchase_order_payments")) count += 1;
                return (original as (...a: unknown[]) => unknown).apply(this, args);
            } as typeof Client.prototype.query;
            try {
                await detail(po.slug, system);
            } finally {
                Client.prototype.query = original;
            }
            return count;
        };
        await record("100", day(-2));
        const withOne = await countLedgerQueries();
        await record("100", day(-1));
        // Term 3 now holds 2.800: its LEGACY row keeps the active total at the term total of 3.000 (the payment total guard).
        await payTermFixture(po.slug, po.terms[2]!.slug, ACTOR);
        const withThree = await countLedgerQueries();
        expect(withOne).toBeGreaterThan(0);
        expect(withThree).toBe(withOne);
    });
});

describe("PO detail — non-IDR PO", () => {
    test("IDR fields follow the locked rate: planned and paid term IDR, and payment amount_idr (rate 16.000)", async () => {
        const usd = await seedPaymentPo(`${PREFIX}-usd`, { amounts: [100, 50.5], rate: "16000" });
        try {
            const version = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: usd.id }, select: { version: true } })).version;
            await recordPurchaseOrderPayment(usd.slug, { amount: "120", paid_on: todayFixture(), term_slug: usd.terms[0]!.slug, expected_version: version, idempotency_key: randomUUID() }, system, ACTOR);
            const data = await detail(usd.slug, system);
            // 120 USD: term 1 (100) closes, term 2 holds 20 of 50.5. IDR = round2(amount × 16.000).
            expect(data.payment_terms?.map((term) => [term.amount, term.amount_idr, term.planned_amount_idr, term.paid_amount, term.paid_amount_idr])).toEqual([
                [100, 1_600_000, 1_600_000, 100, 1_600_000],
                [50.5, 808_000, 808_000, 20, 320_000],
            ]);
            expect(data.payments?.map((payment) => [payment.amount, payment.amount_idr])).toEqual([[120, 1_920_000]]);
        } finally {
            await cleanupPaymentFixtures(`${PREFIX}-usd`);
        }
    });
});

describe("PO list — no ledger fields", () => {
    test("a list row has no payments, no payment_summary, and no term fields", async () => {
        await record("600", day(0));
        const result = await list({ status: "ORDERED", page: 1, take: 25 }, system);
        const row = result.items.find((item) => item.slug === po.slug);
        expect(row).toBeDefined();
        expect(row?.payments).toBeUndefined();
        expect(row?.payment_summary).toBeUndefined();
        expect(row?.payment_terms === undefined || row.payment_terms.every((term) => term.planned_amount === undefined && term.paid_amount === undefined)).toBe(true);
    });
});
