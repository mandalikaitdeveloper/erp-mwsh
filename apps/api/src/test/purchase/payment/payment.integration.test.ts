import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ResponsePurchasePaymentTermListSchema, type ResponsePurchasePaymentTermDTO } from "@erp/shared/purchase/payment/payment.schema";
import { ResponseNotificationListSchema, ResponseNotificationUnreadCountSchema } from "@erp/shared/me/notification/notification.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { jakartaDay } from "../../../lib/business-day.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as s3Lib from "../../../lib/s3.js";
import { runPaymentReminders } from "../../../modules/application/purchase/payment/reminder/payment-reminder.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import {
    cleanupPaymentFixtures,
    cleanupRecipientAccounts,
    seedPaymentPo,
    seedRecipientAccount,
    type PaymentPoFixture,
} from "../po/payment/payment.fixture.js";

// purchase-payment T42 (BR9, BR11, BR15, BR21): proofs that need two tracks at once, on the merged code.
//   AC27 - upload of a SUPPLIER_INVOICE through the route, then `/terms` shows no `Missing Invoice` (upload track + reads track).
//   AC29 - the daily job runs, then `/api/app/me/notifications` lists the reminder with `missing_invoice: true` (job + notify track).
//   AC17 (API part) - a token without `purchase:tracking:read` still lists the reminder of a LOCAL term.
const PREFIX = "pu5i";
const PO_NUMBER = PREFIX.toUpperCase();
const PAYMENT_READ = "purchase:payment:read";
const LOCAL_READ = "purchase:po:local:read";
const LOCAL_DOCUMENT = "purchase:po:local:document";
const ACTIVITY_EMAIL = `${PREFIX}-doc@test.local`;
const DAY_MS = 86_400_000;

const dayText = (moment: Date): string => jakartaDay(moment).toISOString().slice(0, 10);
const addDays = (day: string, days: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const TODAY = dayText(new Date());
// Term 1 is due in 3 days: the status is Upcoming (BR4) and the job of today reaches the H-3 stage (BR12).
const TERM_1_DUE = addDays(TODAY, 3);
const FAR_DUE = addDays(TODAY, 120);
const runAt = (day: string): Date => new Date(`${day}T08:00:00+07:00`);

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const tokenOf = (sub: string, perms: string[], email: string): Promise<string> => encryptAccess({ sub, role: "staff", perms, is_system: false, email });

const pdf = (): File => new File([Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(23)])], "inv.pdf", { type: "application/pdf" });
const invoiceForm = (extra: Record<string, string> = {}): FormData => {
    const body = new FormData();
    body.append("file", pdf());
    body.append("document_type", "SUPPLIER_INVOICE");
    body.append("title", "Invoice INV-2027-001");
    const fields = { idempotency_key: randomUUID(), invoice_number: "INV-2027-001", invoice_date: TODAY, ...extra };
    for (const [name, value] of Object.entries(fields)) body.append(name, value);
    return body;
};

const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});

let documentToken = "";
let readerToken = "";
let recipientToken = "";
let recipientId = "";
let po: PaymentPoFixture;

const uploadInvoice = (termSlug: string, body: FormData = invoiceForm()) =>
    app.request(`/api/app/purchase/po/${po.slug}/payment-terms/${termSlug}/documents`, { method: "POST", headers: auth(documentToken), body });

const readTerms = async (): Promise<ResponsePurchasePaymentTermDTO[]> => {
    const res = await app.request(`/api/app/purchase/payment/terms?search=${PO_NUMBER}&set=all`, { headers: auth(readerToken) });
    expect(res.status).toBe(200);
    const parsed = ResponsePurchasePaymentTermListSchema.parse((await res.json()).data);
    return parsed.items.filter((row) => row.po.slug === po.slug);
};

const readBell = async (token: string = recipientToken) => {
    const res = await app.request("/api/app/me/notifications?take=50", { headers: auth(token) });
    expect(res.status).toBe(200);
    return ResponseNotificationListSchema.parse((await res.json()).data).items;
};

async function removeRows(): Promise<void> {
    const where = { po: { supplier: { slug: `${PREFIX}-supplier` } } };
    await prisma.notification.deleteMany({ where });
    await prisma.purchaseOrderPaymentReminder.deleteMany({ where });
    await cleanupPaymentFixtures(PREFIX);
}

beforeAll(async () => {
    await removeRows();
    await cleanupRecipientAccounts(PREFIX);
    // The document holder and the reader are tokens of the staff test account; the recipient is a real account that the job notifies.
    documentToken = await tokenOf(TEST_STAFF_ID, [LOCAL_READ, LOCAL_DOCUMENT], ACTIVITY_EMAIL);
    readerToken = await tokenOf(TEST_STAFF_ID, [PAYMENT_READ, LOCAL_READ], `${PREFIX}-reader@test.local`);
    // AC17: the role holds the payment key and the LOCAL read key, and no `purchase:tracking:read`.
    const recipient = await seedRecipientAccount(PREFIX, "recipient", [PAYMENT_READ, LOCAL_READ], { user: "active" });
    recipientId = recipient.id;
    recipientToken = await tokenOf(recipient.id, [PAYMENT_READ, LOCAL_READ], recipient.email);
});

beforeEach(async () => {
    await removeRows();
    po = await seedPaymentPo(PREFIX, { dueDates: [TERM_1_DUE, FAR_DUE, FAR_DUE] });
    // The seed approve puts the signed document (PU3 BR2); the test counts only its own puts.
    putSpy.mockClear();
    deleteSpy.mockClear();
});

afterAll(async () => {
    await removeRows();
    await cleanupRecipientAccounts(PREFIX);
    await prisma.loggingActivity.deleteMany({ where: { email: ACTIVITY_EMAIL } });
    putSpy.mockRestore();
    deleteSpy.mockRestore();
});

describe("AC27: an uploaded SUPPLIER_INVOICE clears Missing Invoice in /terms (BR9, BR11)", () => {
    test("term 1 shows Missing Invoice, the upload answers 201, then term 1 shows no flag and lists the invoice", async () => {
        const term1 = po.terms[0]!.slug;
        const before = (await readTerms()).find((row) => row.term_slug === term1);
        expect(before).toMatchObject({ status: "UPCOMING", flags: { missing_invoice: true }, invoices: [] });

        const res = await uploadInvoice(term1);

        expect(res.status).toBe(201);
        expect(putSpy).toHaveBeenCalledTimes(1);
        const after = (await readTerms()).find((row) => row.term_slug === term1);
        expect(after?.flags.missing_invoice).toBe(false);
        expect(after?.invoices).toMatchObject([{ invoice_number: "INV-2027-001", invoice_date: TODAY }]);
    });

    test("the flag clears only for the term of the document, and a refused upload (422, no invoice number) keeps it", async () => {
        const [term1, term2] = [po.terms[0]!.slug, po.terms[1]!.slug];

        const refused = await uploadInvoice(term1, invoiceForm({ invoice_number: "" }));
        expect(refused.status).toBe(422);
        expect(putSpy).not.toHaveBeenCalled();
        expect((await readTerms()).find((row) => row.term_slug === term1)?.flags.missing_invoice).toBe(true);

        expect((await uploadInvoice(term2)).status).toBe(201);
        const rows = await readTerms();
        expect(rows.find((row) => row.term_slug === term1)?.flags.missing_invoice).toBe(true);
        expect(rows.find((row) => row.term_slug === term2)?.invoices).toHaveLength(1);
    });
});

describe("AC29, AC17: the H-3 reminder in the bell (BR15, BR21)", () => {
    test("AC29: the job of the H-3 day creates the reminder, and the bell lists it with missing_invoice true", async () => {
        const term1 = po.terms[0]!.slug;

        await runPaymentReminders(runAt(TODAY));

        const reminders = (await readBell()).filter((row) => row.payment_term_reminder?.term_slug === term1);
        expect(reminders).toHaveLength(1);
        expect(reminders[0]).toMatchObject({
            type: "PO_PAYMENT_TERM_REMINDER",
            payment_term_reminder: { term_number: 1, due_date: TERM_1_DUE, offset_days: -3, missing_invoice: true, currency: "IDR" },
        });
    });

    test("BR21: the reminder keeps the flag of the job run; an invoice uploaded afterwards does not change it, and /terms shows no flag", async () => {
        const term1 = po.terms[0]!.slug;
        await runPaymentReminders(runAt(TODAY));

        expect((await uploadInvoice(term1)).status).toBe(201);

        const reminder = (await readBell()).find((row) => row.payment_term_reminder?.term_slug === term1);
        expect(reminder?.payment_term_reminder?.missing_invoice).toBe(true);
        expect((await readTerms()).find((row) => row.term_slug === term1)?.flags.missing_invoice).toBe(false);
    });

    test("BR21: a term with an invoice before the job run gets a reminder without the flag", async () => {
        const term1 = po.terms[0]!.slug;
        expect((await uploadInvoice(term1)).status).toBe(201);

        await runPaymentReminders(runAt(TODAY));

        const reminder = (await readBell()).find((row) => row.payment_term_reminder?.term_slug === term1);
        expect(reminder?.payment_term_reminder).toMatchObject({ offset_days: -3, missing_invoice: false });
    });

    test("AC17 (API): a token with payment:read and local:read but not purchase:tracking:read lists the reminder and counts it unread", async () => {
        const term1 = po.terms[0]!.slug;
        const account = await prisma.account.findUniqueOrThrow({ where: { id: recipientId }, select: { role: { select: { permissions: true } } } });
        expect(account.role.permissions).not.toContain("purchase:tracking:read");

        await runPaymentReminders(runAt(TODAY));

        expect((await readBell()).some((row) => row.payment_term_reminder?.term_slug === term1)).toBe(true);
        const count = await app.request("/api/app/me/notifications/unread-count", { headers: auth(recipientToken) });
        expect(count.status).toBe(200);
        expect(ResponseNotificationUnreadCountSchema.parse((await count.json()).data).unread_count).toBeGreaterThanOrEqual(1);
    });

    test("AC17 (API): a token that holds neither payment:read nor the LOCAL read key sees no reminder of the LOCAL term", async () => {
        const term1 = po.terms[0]!.slug;
        await runPaymentReminders(runAt(TODAY));
        const outsider = await seedRecipientAccount(PREFIX, "outsider", ["purchase:tracking:read"], { user: "active" });
        const token = await tokenOf(outsider.id, ["purchase:tracking:read"], outsider.email);

        expect((await readBell(token)).some((row) => row.payment_term_reminder?.term_slug === term1)).toBe(false);
    });
});
