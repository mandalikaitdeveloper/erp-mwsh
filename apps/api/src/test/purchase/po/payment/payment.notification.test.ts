import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { notifyAccounts } from "../../../../lib/notification.js";
import { cancelPurchaseOrderPayment, recordPurchaseOrderPayment } from "../../../../modules/application/purchase/po/payment-term/payment-term.service.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    cleanupPaymentFixtures, cleanupRecipientAccounts, openTermSlug, seedPaymentPo, seedRecipientAccount, todayFixture,
    type PaymentPoFixture,
} from "./payment.fixture.js";

// BR31, BR32 fan-out: one unread notification per eligible account on each new payment (AC37, AC40, AC41, A14, A15, A16).
const PREFIX = "ptt-ntf";
const IMPORT_KEYS = ["purchase:tracking:write", "purchase:tracking:read", "purchase:po:import:read"] as const;

type Seeded = { id: string; email: string };
const accounts = {} as Record<"p1" | "p2" | "p3" | "noTrackingRead" | "noTrackingWrite" | "system" | "suspended" | "deletedUser" | "noUserRow" | "pending", Seeded>;
let po: PaymentPoFixture;

beforeAll(async () => {
    await cleanupRecipientAccounts(PREFIX);
    accounts.p1 = await seedRecipientAccount(PREFIX, "p1", [...IMPORT_KEYS, "purchase:po:import:pay"], { user: "active" });
    accounts.p2 = await seedRecipientAccount(PREFIX, "p2", IMPORT_KEYS, { user: "active" });
    accounts.p3 = await seedRecipientAccount(PREFIX, "p3", ["purchase:tracking:write", "purchase:tracking:read", "purchase:po:local:read"], { user: "active" });
    accounts.noTrackingRead = await seedRecipientAccount(PREFIX, "notr", ["purchase:tracking:write", "purchase:po:import:read"], { user: "active" });
    accounts.noTrackingWrite = await seedRecipientAccount(PREFIX, "notw", ["purchase:tracking:read", "purchase:po:import:read"], { user: "active" });
    accounts.system = await seedRecipientAccount(PREFIX, "sys", [], { system: true, user: "active" });
    accounts.suspended = await seedRecipientAccount(PREFIX, "susp", IMPORT_KEYS, { status: "SUSPENDED", user: "active" });
    accounts.pending = await seedRecipientAccount(PREFIX, "pend", IMPORT_KEYS, { status: "PENDING", user: "active" });
    accounts.deletedUser = await seedRecipientAccount(PREFIX, "del", IMPORT_KEYS, { user: "deleted" });
    accounts.noUserRow = await seedRecipientAccount(PREFIX, "nouser", IMPORT_KEYS);
});
beforeEach(async () => { po = await seedPaymentPo(PREFIX, { source: "IMPORT" }); });
afterAll(async () => {
    await cleanupPaymentFixtures(PREFIX);
    await cleanupRecipientAccounts(PREFIX);
});

const payerOf = (seeded: Seeded, act?: Seeded): RequestUser => ({
    id: seeded.id, role: "staff", perms: [...IMPORT_KEYS, "purchase:po:import:pay"], is_system: false, email: seeded.email,
    ...(act === undefined ? {} : { act: { id: act.id, email: act.email, sid: "test-session" } }),
});
const currentVersion = async (): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } })).version;
const pay = async (actor: RequestUser, key: string = randomUUID(), amount = "500") =>
    recordPurchaseOrderPayment(po.slug, { amount, paid_on: todayFixture(), term_slug: await openTermSlug(po.id), expected_version: await currentVersion(), idempotency_key: key }, actor, actor.email);

/** Recipients of the PO, as account emails, sorted. */
const recipientEmails = async (): Promise<string[]> =>
    (await prisma.notification.findMany({ where: { po_id: po.id }, select: { account: { select: { email: true } } } })).map((row) => row.account.email).sort();

describe("recordPurchaseOrderPayment — notification fan-out", () => {
    test("AC37: P1 pays an import PO; P2 gets one unread row, P1 and P3 get none", async () => {
        await pay(payerOf(accounts.p1));

        const rows = await prisma.notification.findMany({ where: { account_id: { in: [accounts.p1.id, accounts.p2.id, accounts.p3.id] } } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ account_id: accounts.p2.id, type: "PO_PAYMENT_RECORDED", po_id: po.id, category: "IMPORT", read_at: null });
        const payment = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } });
        expect(rows[0]!.payment_id).toBe(payment.id);
        expect(rows[0]!.slug.length).toBeGreaterThan(0);
    });

    test("recipients are the accounts with every key: no tracking read, suspended, pending, soft-deleted user, system position without keys get none (A15)", async () => {
        await pay(payerOf(accounts.p1));

        expect(await recipientEmails()).toEqual([accounts.noUserRow.email, accounts.p2.email].sort());
    });

    test("receive-quantity-difference AC11: tracking read and the category key without tracking write get no payment row", async () => {
        await pay(payerOf(accounts.p1));

        expect(await prisma.notification.count({ where: { account_id: accounts.noTrackingWrite.id } })).toBe(0);
        expect(await prisma.notification.count({ where: { account_id: accounts.p2.id, po_id: po.id } })).toBe(1);
    });

    test("a system-position account without the keys gets none", async () => {
        await pay(payerOf(accounts.p1));

        expect(await prisma.notification.count({ where: { account_id: accounts.system.id } })).toBe(0);
    });

    test("AC40: a replay with the same key writes no new notification", async () => {
        const key = randomUUID();
        const first = await pay(payerOf(accounts.p1), key);
        const before = await prisma.notification.count({ where: { po_id: po.id } });

        const replay = await recordPurchaseOrderPayment(po.slug, { amount: "500", paid_on: todayFixture(), term_slug: po.terms[0]!.slug, expected_version: 1, idempotency_key: key }, payerOf(accounts.p1), accounts.p1.email);

        expect(first.replayed).toBe(false);
        expect(replay.replayed).toBe(true);
        expect(before).toBe(2);
        expect(await prisma.notification.count({ where: { po_id: po.id } })).toBe(before);
    });

    test("a second payment writes a second row per recipient", async () => {
        await pay(payerOf(accounts.p1));
        await pay(payerOf(accounts.p1));

        expect(await prisma.notification.count({ where: { account_id: accounts.p2.id, po_id: po.id } })).toBe(2);
    });

    test("AC41: P1 acts as P2 and pays; neither P1 nor P2 gets a notification", async () => {
        await pay(payerOf(accounts.p2, accounts.p1));

        expect(await prisma.notification.count({ where: { account_id: { in: [accounts.p1.id, accounts.p2.id] } } })).toBe(0);
        expect(await recipientEmails()).toEqual([accounts.noUserRow.email]);
    });

    test("A14: cancelling a payment leaves its notifications", async () => {
        await pay(payerOf(accounts.p1));
        const payment = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } });
        const before = await prisma.notification.count({ where: { po_id: po.id } });

        await cancelPurchaseOrderPayment(po.slug, payment.slug, { note: "salah input", expected_version: await currentVersion(), idempotency_key: randomUUID() }, payerOf(accounts.p1), accounts.p1.email);

        expect(await prisma.notification.count({ where: { po_id: po.id } })).toBe(before);
        expect(before).toBeGreaterThan(0);
    });

    test("a payment that fails writes no notification (same transaction)", async () => {
        await expect(pay(payerOf(accounts.p1), randomUUID(), "999999")).rejects.toMatchObject({ statusCode: 422 });

        expect(await prisma.notification.count({ where: { po_id: po.id } })).toBe(0);
    });

    test("BE-SEC-02: 501 recipients are written in two createMany calls of 500 and 1 rows", async () => {
        const batches: number[] = [];
        const fake = {
            account: { findMany: async () => Array.from({ length: 501 }, (_, index) => ({ id: `fake-${index}` })) },
            notification: { createMany: async (args: Prisma.NotificationCreateManyArgs) => { const size = (args.data as unknown[]).length; batches.push(size); return { count: size }; } },
        } as unknown as Prisma.TransactionClient;

        const written = await notifyAccounts(fake, {
            type: "PO_PAYMENT_RECORDED", po_id: "po", source: { payment_id: "pay" }, category: "IMPORT", required_keys: IMPORT_KEYS, excluded_account_ids: [],
        });

        expect(batches).toEqual([500, 1]);
        expect(written).toBe(501);
    });

    test("D09: the helper runs one recipient query and one createMany, and a repeat writes nothing", async () => {
        await pay(payerOf(accounts.p1));
        const payment = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } });
        await prisma.notification.deleteMany({ where: { po_id: po.id } });
        const calls = { findMany: 0, createMany: 0 };
        const input = {
            type: "PO_PAYMENT_RECORDED" as const, po_id: po.id, source: { payment_id: payment.id }, category: "IMPORT",
            required_keys: IMPORT_KEYS, excluded_account_ids: [accounts.p1.id],
        };

        const written = await prisma.$transaction(async (tx) => {
            const counting = {
                account: { findMany: (args: Prisma.AccountFindManyArgs) => { calls.findMany += 1; return tx.account.findMany(args); } },
                notification: { createMany: (args: Prisma.NotificationCreateManyArgs) => { calls.createMany += 1; return tx.notification.createMany(args); } },
            } as unknown as Prisma.TransactionClient;
            return notifyAccounts(counting, input);
        });
        const repeat = await prisma.$transaction((tx) => notifyAccounts(tx, input));

        expect(calls).toEqual({ findMany: 1, createMany: 1 });
        expect(written).toBe(2);
        expect(repeat).toBe(0);
        expect(await prisma.notification.count({ where: { po_id: po.id } })).toBe(2);
    });
});
