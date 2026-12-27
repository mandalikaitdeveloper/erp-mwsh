import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { notifyAccountsBatch, type NotifyBatchEvent } from "../../lib/notification.js";
import { cleanupPaymentFixtures, cleanupRecipientAccounts, seedPaymentPo, seedRecipientAccount } from "../purchase/po/payment/payment.fixture.js";

// purchase-payment T19 (BR15, BR13; A08, D09, D13, D14): the batch fan-out of the reminder job. One recipient query per
// category in the page, one createMany per 500 rows, and the unique key (account_id, reminder_id) keeps one row each.
const PREFIX = "lib-ntf-batch";
const PAYMENT_READ = "purchase:payment:read";
const KEYS = {
    LOCAL: [PAYMENT_READ, "purchase:po:local:read"],
    IMPORT: [PAYMENT_READ, "purchase:po:import:read"],
    FRAGRANCE: [PAYMENT_READ, "purchase:po:fragrance:read"],
} as const;

const accounts = {} as Record<"local" | "import" | "both" | "paymentOnly" | "poOnly" | "system" | "suspended" | "deleted" | "noUser", { id: string; email: string }>;
let poId: string;

const reminderData = (termSlug: string, category: string, offset = -7) => ({
    po_id: poId, term_slug: termSlug, term_number: 1, due_date: new Date("2027-01-15"), offset_days: offset, remaining_amount: 100,
    currency: "IDR" as const, missing_invoice: false, category,
});

/** Creates reminder rows and returns the events a caller passes to the helper. */
async function seedEvents(termSlugs: readonly string[], category: string): Promise<NotifyBatchEvent[]> {
    const rows = await Promise.all(termSlugs.map((term) => prisma.purchaseOrderPaymentReminder.create({ data: reminderData(`${PREFIX}-${term}`, category), select: { id: true } })));
    return rows.map((row) => ({ po_id: poId, category, source: { reminder_id: row.id } }));
}

async function cleanup(): Promise<void> {
    await prisma.notification.deleteMany({ where: { po: { supplier: { slug: `${PREFIX}-supplier` } } } });
    await prisma.purchaseOrderPaymentReminder.deleteMany({ where: { term_slug: { startsWith: `${PREFIX}-` } } });
}

beforeAll(async () => {
    await cleanup();
    await cleanupPaymentFixtures(PREFIX);
    await cleanupRecipientAccounts(PREFIX);
    poId = (await seedPaymentPo(PREFIX)).id;
    accounts.local = await seedRecipientAccount(PREFIX, "local", KEYS.LOCAL, { user: "active" });
    accounts.import = await seedRecipientAccount(PREFIX, "import", KEYS.IMPORT, { user: "active" });
    accounts.both = await seedRecipientAccount(PREFIX, "both", [PAYMENT_READ, "purchase:po:local:read", "purchase:po:import:read"], { user: "active" });
    accounts.paymentOnly = await seedRecipientAccount(PREFIX, "paymentonly", [PAYMENT_READ], { user: "active" });
    accounts.poOnly = await seedRecipientAccount(PREFIX, "poonly", ["purchase:po:local:read"], { user: "active" });
    // A system position gives no key by itself (BR15, L625).
    accounts.system = await seedRecipientAccount(PREFIX, "system", [], { user: "active", system: true });
    accounts.suspended = await seedRecipientAccount(PREFIX, "suspended", KEYS.LOCAL, { user: "active", status: "SUSPENDED" });
    accounts.deleted = await seedRecipientAccount(PREFIX, "deleted", KEYS.LOCAL, { user: "deleted" });
    accounts.noUser = await seedRecipientAccount(PREFIX, "nouser", KEYS.LOCAL);
});

afterAll(async () => {
    await cleanup();
    await cleanupRecipientAccounts(PREFIX);
    await cleanupPaymentFixtures(PREFIX);
});

/** A thin wrapper over the real transaction client: it counts the two calls of the helper and forwards them to the database. */
function countingTx(tx: Prisma.TransactionClient): { tx: Prisma.TransactionClient; calls: { findMany: number; createMany: number } } {
    const calls = { findMany: 0, createMany: 0 };
    const wrapped = {
        account: { findMany: (args: Prisma.AccountFindManyArgs) => { calls.findMany += 1; return tx.account.findMany(args); } },
        notification: { createMany: (args: Prisma.NotificationCreateManyArgs) => { calls.createMany += 1; return tx.notification.createMany(args); } },
    };
    return { tx: wrapped as unknown as Prisma.TransactionClient, calls };
}

const input = (events: readonly NotifyBatchEvent[], keys: Record<string, readonly string[]> = KEYS) => ({
    type: "PO_PAYMENT_TERM_REMINDER" as const, events, required_keys_by_category: keys, excluded_account_ids: [] as string[],
});
const ours = (id: string): boolean => Object.values(accounts).some((account) => account.id === id);
const rowsOf = async (reminderIds: readonly string[]) =>
    (await prisma.notification.findMany({
        where: { reminder_id: { in: [...reminderIds] } },
        select: { account_id: true, reminder_id: true, po_id: true, type: true, category: true, payment_id: true, count_id: true, receipt_id: true, read_at: true },
    })).filter((row) => ours(row.account_id));
const reminderIdOf = (event: NotifyBatchEvent): string => (event.source as { reminder_id: string }).reminder_id;

describe("notifyAccountsBatch", () => {
    test("BR15: recipients are active accounts that hold every key of the category; a system position alone is none", async () => {
        const events = await seedEvents(["a"], "LOCAL");

        const written = await prisma.$transaction((tx) => notifyAccountsBatch(tx, input(events)));

        const rows = await rowsOf(events.map(reminderIdOf));
        expect(rows.map((row) => row.account_id).sort()).toEqual([accounts.local.id, accounts.both.id, accounts.noUser.id].sort());
        expect(written).toBeGreaterThanOrEqual(3);
        expect(rows[0]).toMatchObject({
            type: "PO_PAYMENT_TERM_REMINDER", po_id: poId, category: "LOCAL", payment_id: null, count_id: null, receipt_id: null, read_at: null,
            reminder_id: reminderIdOf(events[0]!),
        });
        for (const absent of [accounts.system, accounts.paymentOnly, accounts.poOnly, accounts.import, accounts.suspended, accounts.deleted]) {
            expect(rows.map((row) => row.account_id)).not.toContain(absent.id);
        }
    });

    test("one query set for N reminders: one recipient query per category and one insert per 500 rows (D09)", async () => {
        const local = await seedEvents(["b1", "b2", "b3", "b4", "b5"], "LOCAL");
        const imported = await seedEvents(["c1", "c2"], "IMPORT");

        await prisma.$transaction(async (tx) => {
            const counted = countingTx(tx);

            await notifyAccountsBatch(counted.tx, input([...local, ...imported]));

            expect(counted.calls).toEqual({ findMany: 2, createMany: 1 });
        });

        const rows = await rowsOf([...local, ...imported].map(reminderIdOf));
        // LOCAL: local + both + noUser; IMPORT: import + both.
        expect(rows.filter((row) => row.category === "LOCAL")).toHaveLength(5 * 3);
        expect(rows.filter((row) => row.category === "IMPORT")).toHaveLength(2 * 2);
    });

    test("BR13: a repeat of the same events writes nothing and leaves one row per account and reminder (skipDuplicates)", async () => {
        const events = await seedEvents(["d1", "d2"], "LOCAL");

        const first = await prisma.$transaction((tx) => notifyAccountsBatch(tx, input(events)));
        const repeat = await prisma.$transaction((tx) => notifyAccountsBatch(tx, input(events)));

        expect(first).toBe(2 * 3);
        expect(repeat).toBe(0);
        const rows = await rowsOf(events.map(reminderIdOf));
        expect(rows).toHaveLength(2 * 3);
    });

    test("a page with two events of the same category and parallel runs write one row per account and reminder", async () => {
        const events = await seedEvents(["e1"], "LOCAL");

        const writes = await Promise.all([
            prisma.$transaction((tx) => notifyAccountsBatch(tx, input(events))),
            prisma.$transaction((tx) => notifyAccountsBatch(tx, input(events))),
        ]);

        expect(writes.reduce((sum, count) => sum + count, 0)).toBe(3);
        expect(await rowsOf(events.map(reminderIdOf))).toHaveLength(3);
    });

    test("excluded accounts get nothing", async () => {
        const events = await seedEvents(["f1"], "LOCAL");

        await prisma.$transaction((tx) => notifyAccountsBatch(tx, { ...input(events), excluded_account_ids: [accounts.both.id] }));

        const rows = await rowsOf(events.map(reminderIdOf));
        expect(rows.map((row) => row.account_id)).not.toContain(accounts.both.id);
        expect(rows).toHaveLength(2);
    });

    test("writes nothing and runs no insert for an empty event list or when nobody holds the keys", async () => {
        const events = await seedEvents(["g1"], "FRAGRANCE");

        await prisma.$transaction(async (tx) => {
            const counted = countingTx(tx);
            expect(await notifyAccountsBatch(counted.tx, input([]))).toBe(0);
            expect(await notifyAccountsBatch(counted.tx, input(events))).toBe(0);
            expect(counted.calls.createMany).toBe(0);
        });
    });

    test("refuses a category without keys, so no key list means no recipient and not everybody", async () => {
        const events = await seedEvents(["h1"], "LOCAL");

        await expect(prisma.$transaction((tx) => notifyAccountsBatch(tx, input(events, {})))).rejects.toThrow(/LOCAL/);
        await expect(prisma.$transaction((tx) => notifyAccountsBatch(tx, input(events, { LOCAL: [] })))).rejects.toThrow(/LOCAL/);
        expect(await rowsOf(events.map(reminderIdOf))).toHaveLength(0);
    });
});
