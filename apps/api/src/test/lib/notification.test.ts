import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { notifyAccounts, type NotificationSource } from "../../lib/notification.js";
import { cleanupRecipientAccounts, seedRecipientAccount } from "../purchase/po/payment/payment.fixture.js";
import { seedDecisionFixture } from "../qc/sampling-standard/sampling-standard.fixture.js";
import { deleteSignOffRows, unitShape } from "../fixtures/recommendation-units.js";
import { insertSignOffRow } from "../forecast/sign-off/recommendation-flow.fixtures.js";

// receive-quantity-difference BR4, BR6: the helper writes a receipt source, and its unique key (account_id, receipt_id)
// makes a repeat fan-out write nothing.
const PREFIX = "lib-ntf";
const KEYS = ["purchase:tracking:read", "purchase:po:local:read"] as const;

type Seeded = { id: string; email: string };
const accounts = {} as Record<"reader" | "actor" | "otherCategory" | "creator" | "orderHolder" | "suspended" | "removed", Seeded>;

beforeAll(async () => {
    await cleanupRecipientAccounts(PREFIX);
    accounts.creator = await seedRecipientAccount(PREFIX, "creator", ["purchase:tracking:read"], { user: "active" });
    accounts.orderHolder = await seedRecipientAccount(PREFIX, "orderholder", ["purchase:po:local:order"], { user: "active" });
    accounts.suspended = await seedRecipientAccount(PREFIX, "suspended", ["purchase:tracking:read"], { user: "active", status: "SUSPENDED" });
    accounts.removed = await seedRecipientAccount(PREFIX, "removed", ["purchase:tracking:read"], { user: "deleted" });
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

// PU3 T39 (BR11, BR18): the unit event source, a null po_id, and the extra account list.
describe("notifyAccounts with a unit event source", () => {
    const UNIT_YEAR = 2063;
    const ORDER_KEY = ["purchase:po:local:order"] as const;
    const createdEventIds: string[] = [];

    const insertUnitEvent = async (): Promise<string> => {
        const approver = await insertSignOffRow(
            { scope: "DISCONTINUE", month: 1, year: UNIT_YEAR },
            { role: "APPROVER", fingerprint: "d".repeat(64), ended_at: new Date(), ended_by: "lib-ntf@test.local", end_reason: "REVOKED" },
        );
        const event = await prisma.recommendationUnitEvent.create({
            data: {
                ...unitShape({ scope: "DISCONTINUE", month: 1, year: UNIT_YEAR }), event_type: "DRAFT_PO_ADJUSTED", actor_email: "lib-ntf@test.local",
                sign_off_id: approver.id, po_slug: "lib-ntf-draft", po_number: null, supplier_name: "Supplier", note: "Disesuaikan: 1 baris",
            },
            select: { id: true },
        });
        createdEventIds.push(event.id);
        return event.id;
    };

    afterAll(async () => {
        await prisma.notification.deleteMany({ where: { unit_event_id: { in: createdEventIds } } });
        await deleteSignOffRows({ year: UNIT_YEAR });
    });

    test("writes one row per holder with po_id null, and a repeat writes nothing", async () => {
        const eventId = await insertUnitEvent();
        const input = {
            type: "RECOMMENDATION_WO_RETURNED" as const, po_id: null, source: { unit_event_id: eventId }, category: "LOCAL",
            required_keys: KEYS, excluded_account_ids: [accounts.actor.id],
        };

        const written = await prisma.$transaction((tx) => notifyAccounts(tx, input));
        const repeat = await prisma.$transaction((tx) => notifyAccounts(tx, input));

        const rows = await prisma.notification.findMany({ where: { unit_event_id: eventId }, select: { account_id: true, type: true, po_id: true, unit_event_id: true } });
        expect(written).toBe(1);
        expect(repeat).toBe(0);
        expect(rows).toEqual([{ account_id: accounts.reader.id, type: "RECOMMENDATION_WO_RETURNED", po_id: null, unit_event_id: eventId }]);
    });

    test("an extra account receives with the key holders, and a holder in the list is not doubled", async () => {
        const eventId = await insertUnitEvent();

        const written = await prisma.$transaction((tx) => notifyAccounts(tx, {
            type: "DRAFT_PO_ADJUSTED", po_id: null, source: { unit_event_id: eventId }, category: "LOCAL",
            required_keys: ORDER_KEY, extra_account_ids: [accounts.creator.id, accounts.orderHolder.id], excluded_account_ids: [],
        }));

        const rows = await prisma.notification.findMany({ where: { unit_event_id: eventId }, select: { account_id: true }, orderBy: { account_id: "asc" } });
        expect(written).toBe(2);
        expect(rows.map((row) => row.account_id).sort()).toEqual([accounts.creator.id, accounts.orderHolder.id].sort());
    });

    test("an excluded, suspended, or deleted extra account never receives", async () => {
        const eventId = await insertUnitEvent();

        const written = await prisma.$transaction((tx) => notifyAccounts(tx, {
            type: "DRAFT_PO_ADJUSTED", po_id: null, source: { unit_event_id: eventId }, category: "LOCAL",
            required_keys: ORDER_KEY, extra_account_ids: [accounts.creator.id, accounts.suspended.id, accounts.removed.id], excluded_account_ids: [accounts.creator.id],
        }));

        const rows = await prisma.notification.findMany({ where: { unit_event_id: eventId }, select: { account_id: true } });
        expect(written).toBe(1);
        expect(rows.map((row) => row.account_id)).toEqual([accounts.orderHolder.id]);
    });
});
