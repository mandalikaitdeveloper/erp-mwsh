import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponseNotificationListSchema, ResponseNotificationUnreadCountSchema, NOTIFICATION_MESSAGE } from "@erp/shared/me/notification/notification.schema";
import { dataOf, getJson } from "../../forecast/sign-off/sign-off.route-helpers.js";
import { cleanupPaymentFixtures, cleanupRecipientAccounts, seedPaymentPo, seedRecipientAccount, type PaymentPoFixture } from "../../purchase/po/payment/payment.fixture.js";

// Payment BR15, BR21; notification BR31, BR32: the bell lists and counts a reminder row only for a reader with `purchase:payment:read`.
const PREFIX = "ntf-rm";
const BASE = "/api/app/me/notifications";
const PAYMENT_READ = "purchase:payment:read";
const LOCAL_READ = "purchase:po:local:read";
const TRACKING_READ = "purchase:tracking:read";

type Account = { id: string; email: string };
let po: PaymentPoFixture;
let reader: Account;
let reminderSlug: string;
let paymentSlug: string;

const tokenFor = (account: Account, perms: string[], isSystem = false) =>
    encryptAccess({ sub: account.id, role: "staff", perms, is_system: isSystem, email: account.email });

const listOf = async (token: string) => ResponseNotificationListSchema.parse(await dataOf(await getJson(BASE, token)));
const unreadOf = async (token: string) => ResponseNotificationUnreadCountSchema.parse(await dataOf(await getJson(`${BASE}/unread-count`, token))).unread_count;

beforeAll(async () => {
    await cleanupRecipientAccounts(PREFIX);
    po = await seedPaymentPo(PREFIX, { source: "LOCAL" });
    reader = await seedRecipientAccount(PREFIX, "reader", [PAYMENT_READ, LOCAL_READ], { user: "active" });
    const reminder = await prisma.purchaseOrderPaymentReminder.create({
        data: { po_id: po.id, term_slug: `${PREFIX}-term-1`, term_number: 1, due_date: new Date("2027-06-01T00:00:00.000Z"), offset_days: -3, remaining_amount: 500, currency: "IDR", missing_invoice: true, category: "LOCAL" },
        select: { id: true },
    });
    reminderSlug = `${PREFIX}-${randomUUID()}`;
    await prisma.notification.create({
        data: { slug: reminderSlug, account_id: reader.id, type: "PO_PAYMENT_TERM_REMINDER", po_id: po.id, reminder_id: reminder.id, category: "LOCAL", created_at: new Date("2026-06-01T10:05:00.000Z") },
    });
    const payment = await prisma.purchaseOrderPayment.create({
        data: { slug: `${PREFIX}-pay`, po_id: po.id, amount: 100, amount_idr: 100, paid_on: new Date("2026-01-06T00:00:00.000Z"), source: "MANUAL", idempotency_key: randomUUID(), request_hash: "0".repeat(64), created_by: "ntf-rm@test.local" },
        select: { id: true },
    });
    paymentSlug = `${PREFIX}-${randomUUID()}`;
    await prisma.notification.create({
        data: { slug: paymentSlug, account_id: reader.id, type: "PO_PAYMENT_RECORDED", po_id: po.id, payment_id: payment.id, category: "LOCAL", created_at: new Date("2026-06-01T10:00:00.000Z") },
    });
});

afterAll(async () => {
    // N6: this file's own rows only. A notification restricts its reminder, so the notifications go first.
    await prisma.notification.deleteMany({ where: { slug: { startsWith: `${PREFIX}-` } } });
    await prisma.purchaseOrderPaymentReminder.deleteMany({ where: { po_id: po.id } });
    await cleanupPaymentFixtures(PREFIX);
    await cleanupRecipientAccounts(PREFIX);
});

describe("GET /api/app/me/notifications: reminder rows", () => {
    test("BR21: a reminder row lists with its snapshot, the shared message, and no other source", async () => {
        const body = await listOf(await tokenFor(reader, [PAYMENT_READ, LOCAL_READ]));

        const row = body.items.find((item) => item.slug === reminderSlug);
        expect(row).toMatchObject({
            type: "PO_PAYMENT_TERM_REMINDER",
            message: NOTIFICATION_MESSAGE.PO_PAYMENT_TERM_REMINDER,
            po: { slug: po.slug },
            payment: null,
            read_at: null,
            payment_term_reminder: { term_slug: `${PREFIX}-term-1`, term_number: 1, due_date: "2027-06-01", offset_days: -3, remaining_amount: 500, currency: "IDR", missing_invoice: true },
        });
        expect(row?.count_difference ?? null).toBeNull();
        expect(row?.receive_difference ?? null).toBeNull();
    });

    test("AC17: payment read and local read, without tracking read, lists and counts the reminder", async () => {
        const token = await tokenFor(reader, [PAYMENT_READ, LOCAL_READ]);

        expect(TRACKING_READ).not.toBe(PAYMENT_READ);
        expect((await listOf(token)).items.map((item) => item.slug)).toEqual([reminderSlug, paymentSlug]);
        expect(await unreadOf(token)).toBe(2);
    });

    test("S09: a token without payment read neither lists nor counts the reminder; the payment row stays", async () => {
        const token = await tokenFor(reader, [LOCAL_READ]);

        const body = await listOf(token);
        expect(body.items.map((item) => item.slug)).toEqual([paymentSlug]);
        expect(body.total).toBe(1);
        expect(await unreadOf(token)).toBe(1);
    });

    test("AB4: a recipient that lost the category read does not list or count the reminder", async () => {
        const token = await tokenFor(reader, [PAYMENT_READ]);

        expect((await listOf(token)).items).toEqual([]);
        expect(await unreadOf(token)).toBe(0);
    });

    test("a system position lists and counts the reminder without the key", async () => {
        const token = await tokenFor(reader, [], true);

        expect((await listOf(token)).items.map((item) => item.slug)).toEqual([reminderSlug, paymentSlug]);
        expect(await unreadOf(token)).toBe(2);
    });
});
