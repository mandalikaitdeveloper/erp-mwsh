import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponseNotificationSchema } from "@erp/shared/me/notification/notification.schema";
import { dataOf, postJson } from "../../forecast/sign-off/sign-off.route-helpers.js";
import { cleanupPaymentFixtures, cleanupRecipientAccounts, seedPaymentPo, seedRecipientAccount, type PaymentPoFixture } from "../../purchase/po/payment/payment.fixture.js";

// AB2, AB4: mark read of a reminder row uses the same scope filter as the list (notification BR32, payment BR15).
const PREFIX = "ntf-rr";
const BASE = "/api/app/me/notifications";
const PAYMENT_READ = "purchase:payment:read";
const LOCAL_READ = "purchase:po:local:read";

type Account = { id: string; email: string };
let po: PaymentPoFixture;
let p2: Account;
let p3: Account;
const slugs = {} as Record<"own" | "other", string>;

const tokenFor = (account: Account, perms: string[]) =>
    encryptAccess({ sub: account.id, role: "staff", perms, is_system: false, email: account.email });

const readAtOf = async (slug: string): Promise<Date | null> => (await prisma.notification.findUniqueOrThrow({ where: { slug }, select: { read_at: true } })).read_at;
const markRead = async (slug: string, token: string) => postJson(`${BASE}/${slug}/read`, {}, token);

beforeAll(async () => {
    await cleanupRecipientAccounts(PREFIX);
    po = await seedPaymentPo(PREFIX, { source: "LOCAL" });
    p2 = await seedRecipientAccount(PREFIX, "p2", [PAYMENT_READ, LOCAL_READ], { user: "active" });
    p3 = await seedRecipientAccount(PREFIX, "p3", [PAYMENT_READ, LOCAL_READ], { user: "active" });
    const reminder = await prisma.purchaseOrderPaymentReminder.create({
        data: { po_id: po.id, term_slug: `${PREFIX}-term-1`, term_number: 1, due_date: new Date("2027-06-01T00:00:00.000Z"), offset_days: 0, remaining_amount: 700, currency: "IDR", missing_invoice: false, category: "LOCAL" },
        select: { id: true },
    });
    const add = async (account: Account) => (await prisma.notification.create({
        data: { slug: `${PREFIX}-${randomUUID()}`, account_id: account.id, type: "PO_PAYMENT_TERM_REMINDER", po_id: po.id, reminder_id: reminder.id, category: "LOCAL" },
        select: { slug: true },
    })).slug;
    slugs.own = await add(p2);
    slugs.other = await add(p3);
});

afterAll(async () => {
    // N6: this file's own rows only. A notification restricts its reminder, so the notifications go first.
    await prisma.notification.deleteMany({ where: { slug: { startsWith: `${PREFIX}-` } } });
    await prisma.purchaseOrderPaymentReminder.deleteMany({ where: { po_id: po.id } });
    await cleanupPaymentFixtures(PREFIX);
    await cleanupRecipientAccounts(PREFIX);
});

describe("POST /api/app/me/notifications/:slug/read: reminder rows", () => {
    test("AB4: without purchase:payment:read the own reminder answers 404 and read_at stays null", async () => {
        const res = await markRead(slugs.own, await tokenFor(p2, [LOCAL_READ]));

        expect(res.status).toBe(404);
        expect(await readAtOf(slugs.own)).toBeNull();
    });

    test("AB2: another account's reminder answers 404 and its read_at stays null", async () => {
        const res = await markRead(slugs.other, await tokenFor(p2, [PAYMENT_READ, LOCAL_READ]));

        expect(res.status).toBe(404);
        expect(await readAtOf(slugs.other)).toBeNull();
    });

    test("with purchase:payment:read the own reminder answers 200 with its snapshot and read_at is set", async () => {
        const res = await markRead(slugs.own, await tokenFor(p2, [PAYMENT_READ, LOCAL_READ]));

        expect(res.status).toBe(200);
        const body = ResponseNotificationSchema.parse(await dataOf(res));
        expect(body).toMatchObject({ slug: slugs.own, type: "PO_PAYMENT_TERM_REMINDER", payment_term_reminder: { offset_days: 0, remaining_amount: 700, missing_invoice: false } });
        expect(body.read_at).not.toBeNull();
        expect(await readAtOf(slugs.own)).not.toBeNull();
        expect(await readAtOf(slugs.other)).toBeNull();
    });
});
