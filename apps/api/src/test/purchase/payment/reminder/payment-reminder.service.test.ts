import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { legacyRm } from "../../../fixtures/legacy-rows.js";
import { reminderOffsetOf, runPaymentReminders } from "../../../../modules/application/purchase/payment/reminder/payment-reminder.service.js";
import { cleanupPaymentFixtures, cleanupRecipientAccounts, seedPaymentPo, seedRecipientAccount, type PaymentPoFixture } from "../../po/payment/payment.fixture.js";

// purchase-payment T20 (BR12-BR15, BR21; AC12-AC16, AC21-AC23, AC29, AB3): the daily reminder job against the real
// test database. `now` is 08:00 Asia/Jakarta of the named day, as the cron fires.
const PREFIX = "pay-rem";
const PAYMENT_READ = "purchase:payment:read";
const TERM_2_DUE = "2027-01-15";
const FAR = ["2027-06-01", TERM_2_DUE, "2027-09-01"] as const;

const at = (day: string): Date => new Date(`${day}T08:00:00+07:00`);

type Seeded = { id: string; email: string };
const accounts = {} as Record<"local" | "import" | "p4" | "p5" | "system", Seeded>;
let po: PaymentPoFixture;

async function removeReminderRows(): Promise<void> {
    const where = { po: { supplier: { slug: `${PREFIX}-supplier` } } };
    await prisma.notification.deleteMany({ where });
    await prisma.purchaseOrderPaymentReminder.deleteMany({ where });
}

/** A fresh PO with three terms; only term 2 is near the days of the tests unless `dueDates` says otherwise. */
async function freshPo(options: { dueDates?: readonly string[]; source?: "LOCAL" | "IMPORT"; amounts?: readonly number[] } = {}): Promise<PaymentPoFixture> {
    await removeReminderRows();
    po = await seedPaymentPo(PREFIX, { dueDates: options.dueDates ?? FAR, ...(options.source ? { source: options.source } : {}), ...(options.amounts ? { amounts: options.amounts } : {}) });
    return po;
}

const ours = new Set<string>();
const reminders = () => prisma.purchaseOrderPaymentReminder.findMany({ where: { po_id: po.id }, orderBy: [{ due_date: "asc" }, { offset_days: "asc" }] });
const bell = async (reminderId?: string) =>
    (await prisma.notification.findMany({
        where: { po_id: po.id, type: "PO_PAYMENT_TERM_REMINDER", ...(reminderId ? { reminder_id: reminderId } : {}) },
        select: { account_id: true, reminder_id: true, category: true },
    })).filter((row) => ours.has(row.account_id));
const term2 = (): string => po.terms[1]!.slug;
// The term CHECK ties PAID to paid_at and paid_by, and UNPAID to neither.
const payInFull = (termId: string) =>
    prisma.purchaseOrderPaymentTerm.update({ where: { id: termId }, data: { paid_amount: 1000, paid_amount_idr: 1000, status: "PAID", paid_at: new Date(), paid_by: "rem@test.local" } });
const payPartly = (termId: string, amount: number) =>
    prisma.purchaseOrderPaymentTerm.update({ where: { id: termId }, data: { paid_amount: amount, paid_amount_idr: amount, status: "UNPAID", paid_at: null, paid_by: null } });

beforeAll(async () => {
    await removeReminderRows();
    await cleanupPaymentFixtures(PREFIX);
    await cleanupRecipientAccounts(PREFIX);
    accounts.local = await seedRecipientAccount(PREFIX, "local", [PAYMENT_READ, "purchase:po:local:read"], { user: "active" });
    accounts.import = await seedRecipientAccount(PREFIX, "import", [PAYMENT_READ, "purchase:po:import:read"], { user: "active" });
    // AC23: P4 has the payment key without the import key; P5 has the import key without the payment key.
    accounts.p4 = await seedRecipientAccount(PREFIX, "p4", [PAYMENT_READ], { user: "active" });
    accounts.p5 = await seedRecipientAccount(PREFIX, "p5", ["purchase:po:import:read", "purchase:po:local:read"], { user: "active" });
    accounts.system = await seedRecipientAccount(PREFIX, "system", [], { user: "active", system: true });
    for (const account of Object.values(accounts)) ours.add(account.id);
});

afterAll(async () => {
    await removeReminderRows();
    await cleanupPaymentFixtures(PREFIX);
    await cleanupRecipientAccounts(PREFIX);
});

describe("reminderOffsetOf (BR12, BR14)", () => {
    test("maps the days from the due date to the latest reached stage", () => {
        const table: Array<[number, number | null]> = [
            [-8, null], [-7, -7], [-6, -7], [-4, -7], [-3, -3], [-2, -3], [-1, -1], [0, 0], [1, 1], [2, 1], [7, 1], [8, 8], [14, 8], [15, 15], [22, 22], [365, 365],
        ];
        for (const [days, offset] of table) expect({ days, offset: reminderOffsetOf(days) }).toEqual({ days, offset });
    });
});

describe("runPaymentReminders", () => {
    test("AC12: one stage per run on 8, 12, 14, and 15 Jan 2027, one row per recipient; a system position alone gets none", async () => {
        await freshPo();

        for (const [day, offset] of [["2027-01-08", -7], ["2027-01-12", -3], ["2027-01-14", -1], ["2027-01-15", 0]] as const) {
            const result = await runPaymentReminders(at(day));
            expect(result).toMatchObject({ events: expect.any(Number) });
            const row = (await reminders()).find((r) => r.offset_days === offset);
            expect({ day, offset, found: row !== undefined }).toEqual({ day, offset, found: true });
            expect(row).toMatchObject({ term_slug: term2(), term_number: 2, category: "LOCAL", currency: "IDR", po_id: po.id });
            expect(row!.due_date.toISOString().slice(0, 10)).toBe(TERM_2_DUE);
            expect((await bell(row!.id)).map((n) => n.account_id)).toEqual([accounts.local.id]);
        }
        expect((await reminders()).map((r) => r.offset_days)).toEqual([-7, -3, -1, 0]);
    });

    test("BR12: a term due later than 7 days gets nothing; H-7 is the first stage", async () => {
        await freshPo();

        const early = await runPaymentReminders(at("2027-01-07"));

        expect(early).toMatchObject({ events: 0, notifications: 0 });
        expect(await reminders()).toHaveLength(0);
    });

    test("AC13: a term paid in full before the day gets no H-1 reminder", async () => {
        await freshPo();
        await runPaymentReminders(at("2027-01-12"));
        await payInFull(po.terms[1]!.id);

        await runPaymentReminders(at("2027-01-14"));

        expect((await reminders()).map((r) => r.offset_days)).toEqual([-3]);
    });

    test("BR12: a term with remaining 0 gets nothing, and a part-paid term snapshots the remaining", async () => {
        await freshPo({ dueDates: [TERM_2_DUE, "2027-06-01", "2027-09-01"] });
        await payInFull(po.terms[0]!.id);
        await runPaymentReminders(at("2027-01-12"));
        expect(await reminders()).toHaveLength(0);

        await payPartly(po.terms[0]!.id, 600);
        await runPaymentReminders(at("2027-01-12"));

        const rows = await reminders();
        expect(rows).toHaveLength(1);
        expect(rows[0]!.remaining_amount.toFixed(2)).toBe("400.00");
        expect(rows[0]).toMatchObject({ term_number: 1, offset_days: -3 });
    });

    test("AC14: a second run on the same day writes nothing new", async () => {
        await freshPo();
        const first = await runPaymentReminders(at("2027-01-12"));

        const again = await runPaymentReminders(at("2027-01-12"));

        expect(first).toMatchObject({ events: 1, notifications: 1 });
        expect(again).toMatchObject({ events: 0, notifications: 0 });
        expect(await reminders()).toHaveLength(1);
        expect(await bell()).toHaveLength(1);
    });

    test("AB3: two runs started together leave one reminder and one row per recipient", async () => {
        await freshPo();

        const results = await Promise.all([runPaymentReminders(at("2027-01-12")), runPaymentReminders(at("2027-01-12"))]);

        expect(results.reduce((sum, r) => sum + r.events, 0)).toBe(1);
        expect(results.reduce((sum, r) => sum + r.notifications, 0)).toBe(1);
        expect(await reminders()).toHaveLength(1);
        expect(await bell()).toHaveLength(1);
    });

    test("AC15: an amend that moves the due date starts the stages again for the new date", async () => {
        await freshPo();
        await runPaymentReminders(at("2027-01-12"));
        await prisma.purchaseOrderPaymentTerm.update({ where: { id: po.terms[1]!.id }, data: { due_date: new Date("2027-01-25T00:00:00.000Z") } });

        await runPaymentReminders(at("2027-01-18"));

        const rows = await reminders();
        expect(rows.map((r) => [r.due_date.toISOString().slice(0, 10), r.offset_days])).toEqual([[TERM_2_DUE, -3], ["2027-01-25", -7]]);
        expect(await bell()).toHaveLength(2);
    });

    test("AC16 / BR14: after a missed day the next run sends only the latest reached stage, once", async () => {
        await freshPo();

        await runPaymentReminders(at("2027-01-13"));
        await runPaymentReminders(at("2027-01-13"));
        expect((await reminders()).map((r) => r.offset_days)).toEqual([-3]);

        await runPaymentReminders(at("2027-01-14"));
        expect((await reminders()).map((r) => r.offset_days)).toEqual([-3, -1]);
    });

    test("AC21: overdue reminders exist only for H+1, H+8, and H+15 when the job runs every day", async () => {
        await freshPo();

        const created: Record<string, number> = {};
        for (let day = 16; day <= 30; day += 1) {
            const date = `2027-01-${String(day).padStart(2, "0")}`;
            created[date] = (await runPaymentReminders(at(date))).events;
        }

        expect(Object.entries(created).filter(([, events]) => events > 0)).toEqual([["2027-01-16", 1], ["2027-01-23", 1], ["2027-01-30", 1]]);
        expect((await reminders()).map((r) => r.offset_days)).toEqual([1, 8, 15]);
    });

    test("AC22: a term paid in full during the overdue weeks gets no further overdue reminder", async () => {
        await freshPo();
        await runPaymentReminders(at("2027-01-16"));
        await payInFull(po.terms[1]!.id);

        const result = await runPaymentReminders(at("2027-01-23"));

        expect(result.events).toBe(0);
        expect((await reminders()).map((r) => r.offset_days)).toEqual([1]);
    });

    test("AC23: only accounts with both the payment key and the read key of the category are recipients", async () => {
        await freshPo({ source: "IMPORT" });

        await runPaymentReminders(at("2027-01-08"));

        const [row] = await reminders();
        expect(row).toMatchObject({ category: "IMPORT", offset_days: -7 });
        expect((await bell(row!.id)).map((n) => n.account_id)).toEqual([accounts.import.id]);
        expect((await bell()).every((n) => n.category === "IMPORT")).toBe(true);
    });

    test("AC29 / BR21: the reminder keeps the Missing Invoice flag of the run day", async () => {
        await freshPo();
        await runPaymentReminders(at("2027-01-08"));
        await prisma.purchaseOrderPaymentTermDocument.create({
            data: {
                slug: `${PREFIX}-inv-${crypto.randomUUID()}`, po_id: po.id, term_slug: term2(), document_type: "SUPPLIER_INVOICE", title: "Faktur",
                file_key: "k/inv", original_name: "inv.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: "rem@test.local",
            },
        });
        await runPaymentReminders(at("2027-01-12"));

        const rows = await reminders();
        expect(rows.map((r) => [r.offset_days, r.missing_invoice])).toEqual([[-7, true], [-3, false]]);
    });

    test("a deleted invoice does not count: the flag stays on", async () => {
        await freshPo();
        await prisma.purchaseOrderPaymentTermDocument.create({
            data: {
                slug: `${PREFIX}-inv-${crypto.randomUUID()}`, po_id: po.id, term_slug: term2(), document_type: "SUPPLIER_INVOICE", title: "Faktur",
                file_key: "k/inv", original_name: "inv.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: "rem@test.local",
                deleted_at: new Date(), deleted_by: "rem@test.local", delete_reason: "salah",
            },
        });

        await runPaymentReminders(at("2027-01-12"));

        expect((await reminders()).map((r) => r.missing_invoice)).toEqual([true]);
    });

    test("A3: a cancelled PO gets no reminder", async () => {
        await freshPo();
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "CANCELLED" } });

        const result = await runPaymentReminders(at("2027-01-12"));

        expect(result.events).toBe(0);
        expect(await reminders()).toHaveLength(0);
    });

    test("keyset pages: several candidates over several pages each get one reminder", async () => {
        await freshPo({ dueDates: [TERM_2_DUE, TERM_2_DUE, TERM_2_DUE] });

        const result = await runPaymentReminders(at("2027-01-12"), { pageSize: 1 });

        expect(result).toMatchObject({ events: 3, notifications: 3 });
        expect((await reminders()).map((r) => r.term_number).sort()).toEqual([1, 2, 3]);
    });

    test("keyset pages: term_number counts the paid first term, also when the candidates are split over pages", async () => {
        await freshPo({ dueDates: [TERM_2_DUE, TERM_2_DUE, TERM_2_DUE] });
        await payInFull(po.terms[0]!.id);

        const result = await runPaymentReminders(at("2027-01-12"), { pageSize: 1 });

        expect(result).toMatchObject({ events: 2, notifications: 2 });
        const rows = await reminders();
        expect(rows.map((r) => r.term_number).sort()).toEqual([2, 3]);
        expect(rows.map((r) => r.term_slug).sort()).toEqual([po.terms[1]!.slug, po.terms[2]!.slug].sort());
    });
});

// PU5 QA Q2 (BR1): a PO with an old `rm_id` line shows on no other Purchase screen (po BR3, S12), so the job writes no reminder for it.
describe("runPaymentReminders — a PO with an old rm_id line (PU5 QA Q2)", () => {
    const OLD_RM_ID = `${PREFIX}-old-rm`;
    const OLD_LINE_SLUG = `${PREFIX}-old-line`;

    const removeOldLine = async (): Promise<void> => {
        await prisma.purchaseOrderItem.deleteMany({ where: { slug: OLD_LINE_SLUG } });
        await legacyRm.deleteMany({ where: { id: OLD_RM_ID } });
    };

    test("a term due today gets no reminder on the old-line PO, and the item PO gets one", async () => {
        const itemPo = await freshPo({ dueDates: [TERM_2_DUE, "2027-06-01", "2027-09-01"] });
        const itemRows = () => prisma.purchaseOrderPaymentReminder.findMany({ where: { po_id: itemPo.id } });
        const rm = await legacyRm.create({ data: { id: OLD_RM_ID, slug: OLD_RM_ID, barcode: `${PREFIX}-OLD`, name: "Old RM", is_others: false, updated_by: "pay-rem@test.local" } });
        const oldPo = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: itemPo.id } });
        // The old-line PO is a copy of the item PO shape: its own PO row, one term due today, one old line.
        const copy = await prisma.purchaseOrder.create({ data: {
            slug: `${PREFIX}-old-po`, po_number: `${PREFIX}-OLD`.slice(0, 20), supplier_id: oldPo.supplier_id, source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1,
            po_date: oldPo.po_date, total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
            created_by: "pay-rem@test.local", updated_by: "pay-rem@test.local",
        } });
        try {
            await prisma.purchaseOrderItem.create({ data: {
                slug: OLD_LINE_SLUG, po_id: copy.id, rm_id: rm.id, rm_code_snapshot: rm.barcode, rm_name_snapshot: rm.name, ordered_qty: 1, manual_qty: 0, unit_price: 1,
            } });
            await prisma.purchaseOrderPaymentTerm.create({ data: {
                slug: `${PREFIX}-old-po-t1`, po_id: copy.id, sort_order: 1, due_date: new Date(`${TERM_2_DUE}T00:00:00.000Z`), percent_of_total: 100,
                amount: 1000, amount_idr: 1000, planned_amount: 1000, planned_amount_idr: 1000,
            } });

            await runPaymentReminders(at(TERM_2_DUE));

            expect(await prisma.purchaseOrderPaymentReminder.count({ where: { po_id: copy.id } })).toBe(0);
            expect((await itemRows()).map((r) => r.offset_days)).toEqual([0]);
        } finally {
            await prisma.notification.deleteMany({ where: { po_id: copy.id } });
            await prisma.purchaseOrderPaymentReminder.deleteMany({ where: { po_id: copy.id } });
            await removeOldLine();
            await prisma.purchaseOrder.delete({ where: { id: copy.id } });
        }
    });
});
