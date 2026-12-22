import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { notifyAccounts, type NotificationSource } from "../../lib/notification.js";
import { cleanupRecipientAccounts, seedRecipientAccount } from "../purchase/po/payment/payment.fixture.js";
import { seedDecisionFixture } from "../qc/sampling-standard/sampling-standard.fixture.js";

// receive-quantity-difference BR4, BR6: the helper writes a receipt source, and its unique key (account_id, receipt_id)
// makes a repeat fan-out write nothing.
const PREFIX = "lib-ntf";
const KEYS = ["purchase:tracking:read", "purchase:po:local:read"] as const;

type Seeded = { id: string; email: string };
const accounts = {} as Record<"reader" | "actor" | "otherCategory", Seeded>;

beforeAll(async () => {
    await cleanupRecipientAccounts(PREFIX);
    accounts.reader = await seedRecipientAccount(PREFIX, "reader", KEYS, { user: "active" });
    accounts.actor = await seedRecipientAccount(PREFIX, "actor", KEYS, { user: "active" });
    accounts.otherCategory = await seedRecipientAccount(PREFIX, "other", ["purchase:tracking:read", "purchase:po:import:read"], { user: "active" });
});
afterAll(async () => {
    await prisma.notification.deleteMany({ where: { account: { email: { startsWith: `${PREFIX}-` } } } });
    await cleanupRecipientAccounts(PREFIX);
});

describe("notifyAccounts with a receipt source", () => {
    test("writes one QC_RECEIVE_DIFFERENCE row per recipient with the receipt, and a repeat writes nothing", async () => {
        const fixture = await seedDecisionFixture();
        const source: NotificationSource = { receipt_id: fixture.receipt_id };
        const input = {
            type: "QC_RECEIVE_DIFFERENCE" as const, po_id: fixture.po_id, source, category: "LOCAL",
            required_keys: KEYS, excluded_account_ids: [accounts.actor.id],
        };

        const written = await prisma.$transaction((tx) => notifyAccounts(tx, input));
        const repeat = await prisma.$transaction((tx) => notifyAccounts(tx, input));

        const rows = await prisma.notification.findMany({
            where: { receipt_id: fixture.receipt_id },
            select: { account_id: true, type: true, po_id: true, payment_id: true, count_id: true, receipt_id: true, read_at: true },
        });
        expect(written).toBe(1);
        expect(repeat).toBe(0);
        expect(rows).toEqual([{
            account_id: accounts.reader.id, type: "QC_RECEIVE_DIFFERENCE", po_id: fixture.po_id, payment_id: null, count_id: null,
            receipt_id: fixture.receipt_id, read_at: null,
        }]);
    });
});
