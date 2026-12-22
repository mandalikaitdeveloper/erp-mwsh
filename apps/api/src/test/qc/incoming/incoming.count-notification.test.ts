import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { listNotifications } from "../../../modules/application/me/notification/notification.service.js";
import type { CountItemInput } from "../../../modules/application/qc/incoming/internal/incoming-count-posting.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupRecipientAccounts, seedRecipientAccount } from "../../purchase/po/payment/payment.fixture.js";
import { day, seedShipment } from "../../purchase/tracking/tracking.fixture.js";
import { jakartaDate, saveShipmentDocuments } from "./incoming.fixture.js";
import { cleanupCoverage, incomingOf, receivePhysical, seedCountPo, seedCoverageWarehouse, type IncomingView } from "./incoming.coverage.fixture.js";
import { boxEntry, countBody } from "./incoming.count-body.fixture.js";

// BR34: a saved count with a Selisih tells Purchasing (AC39, AC40, AB3). The recipient rules of the shared helper have
// their own cases in purchase/po/payment/payment.notification.test.ts; here only the call of the count is under test.
// receive-quantity-difference BR5 (AC10): the recipients hold purchase:tracking:read and the PO category read key; tracking
// write is not needed. BR7 (AC22): Cek ulang and Hold tell nothing.
const PREFIX = "qc-count-ntf";
const KEYS = ["purchase:tracking:write", "purchase:tracking:read", "purchase:po:local:read"] as const;

type Seeded = { id: string; email: string };
const accounts = {} as Record<"buyer" | "counter" | "behind" | "otherCategory" | "suspended" | "reader" | "writerOnly", Seeded>;

beforeAll(async () => {
    await cleanupRecipientAccounts(PREFIX);
    accounts.buyer = await seedRecipientAccount(PREFIX, "buyer", KEYS, { user: "active" });
    accounts.counter = await seedRecipientAccount(PREFIX, "counter", KEYS, { user: "active" });
    accounts.behind = await seedRecipientAccount(PREFIX, "behind", KEYS, { user: "active" });
    accounts.otherCategory = await seedRecipientAccount(PREFIX, "other", ["purchase:tracking:write", "purchase:tracking:read", "purchase:po:import:read"], { user: "active" });
    accounts.suspended = await seedRecipientAccount(PREFIX, "susp", KEYS, { status: "SUSPENDED", user: "active" });
    // R1 of receive-quantity-difference: tracking read and the category key, no tracking write.
    accounts.reader = await seedRecipientAccount(PREFIX, "reader", ["purchase:tracking:read", "purchase:po:local:read"], { user: "active" });
    accounts.writerOnly = await seedRecipientAccount(PREFIX, "writer", ["purchase:tracking:write", "purchase:po:local:read"], { user: "active" });
});
beforeEach(cleanupCoverage);
afterEach(cleanupCoverage);
afterAll(() => cleanupRecipientAccounts(PREFIX));

type Entry = Omit<CountItemInput, "lot_slug" | "expected_lot_version">;
const boxes = (box_count: number, over_receipt_reason?: string): Entry => ({
    box_lines: [{ box_count, box_content_qty: 30, has_remainder_box: false }], opened_box_count: 9, ...(over_receipt_reason && { over_receipt_reason }),
});
const SURPLUS = boxes(62, "Supplier mengirim lebih");
/** 1.792 of 1.800 PCS. */
const SHORT: Entry = { box_lines: [{ box_count: 56, box_content_qty: 32, has_remainder_box: false }], opened_box_count: 9 };

const actorOf = (seeded: Seeded, act?: Seeded): RequestUser => ({
    id: seeded.id, role: "staff", perms: [...KEYS, "qc:category:local:read", "purchase:po:local:receive", "qc:incoming:count"], is_system: false, email: seeded.email,
    ...(act && { act: { id: act.id, email: act.email, sid: "test-session" } }),
});

/** Shipment Udara of 1.800 PCS on a PO of 1.800, received (1.800 by default) and not counted. */
const receivedUdara = async (receivedQty = 1800, reason?: string) => {
    const po = await seedCountPo(1800);
    const shipment = await seedShipment(po, { reference: "SJ-UDARA", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 1800 }] });
    await prisma.purchaseTrackingShipment.update({ where: { id: shipment.id }, data: { transport_method: "AIR" } });
    const { arrival } = await saveShipmentDocuments(po.po_slug, shipment.slug, { destination_warehouse_slug: await seedCoverageWarehouse(), delivery_note_number: "SJ-UDARA", delivery_note_date: jakartaDate() });
    const slug = arrival.qc_incoming.slug;
    await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug } }, data: { uom_snapshot: "PCS" } });
    await receivePhysical(po, slug, receivedQty, reason === undefined ? {} : { over_receipt_reason: reason, confirm_over_tolerance: true });
    return { po, slug };
};

const inputOf = (current: IncomingView, entry: Entry) => countBody(current, [boxEntry(current.items![0]!.lots[0]!, entry)]);
const count = async (slug: string, entry: Entry, actor = actorOf(accounts.counter)): Promise<IncomingView> =>
    (await incomingService.recordCounts(slug, inputOf(await incomingOf(slug), entry), actor)).incoming;
const correct = async (counted: IncomingView, entry: Entry): Promise<IncomingView> => {
    const lot = counted.items![0]!.lots[0]!;
    return (await incomingService.correct(counted.slug, {
        expected_version: counted.version, expected_po_version: counted.po.version, idempotency_key: crypto.randomUUID(),
        correction_kind: "COUNT", source_event_slug: lot.counts.at(-1)!.slug, reason: "Salah hitung", count_items: [boxEntry(lot, entry)],
    }, actorOf(accounts.counter))).incoming;
};

/** The recipients of the PO by name, sorted, one entry per notification. */
const recipientsOf = async (poId: string): Promise<string[]> =>
    (await prisma.notification.findMany({ where: { po_id: poId }, select: { account: { select: { email: true } } } }))
        .map((row) => row.account.email.replace(`${PREFIX}-`, "").replace("@test.local", "")).sort();

describe("one notification per recipient for a count with a Selisih", () => {
    test("AC39: each recipient gets one unread row with the PO number, the transport, the item, and +60; a replay adds none", async () => {
        const { po, slug } = await receivedUdara();
        const input = inputOf(await incomingOf(slug), SURPLUS);

        await incomingService.recordCounts(slug, input, actorOf(accounts.counter));
        expect((await incomingService.recordCounts(slug, input, actorOf(accounts.counter))).replayed).toBe(true);

        // Not the actor, not an account of another PO category, not a suspended account (AC40), not an account without
        // tracking read; an account with tracking read and no tracking write gets one (receive-quantity-difference AC10).
        expect(await recipientsOf(po.po_id)).toEqual(["behind", "buyer", "reader"]);
        const { items } = await listNotifications({ id: accounts.buyer.id, perms: [...KEYS], is_system: false }, { page: 1, take: 10 });
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { po_number: true } });
        const item = (await incomingOf(slug)).items![0]!;
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({
            type: "QC_COUNT_DIFFERENCE", read_at: null, payment: null, po: { slug: po.po_slug, po_number: stored.po_number },
            count_difference: { transport_method: "AIR", shipment_reference: "SJ-UDARA", item_name: item.item.name, unit: "PCS", difference_qty: 60 },
        });
    });

    test("AC40: a count without a Selisih creates none", async () => {
        const { po, slug } = await receivedUdara();

        await count(slug, boxes(60));

        expect(await recipientsOf(po.po_id)).toEqual([]);
    });

    test("in act-as neither the account nor the person behind it gets a row", async () => {
        const { po, slug } = await receivedUdara();

        await count(slug, SURPLUS, actorOf(accounts.counter, accounts.behind));

        expect(await recipientsOf(po.po_id)).toEqual(["buyer", "reader"]);
    });

    test("AB3: two identical parallel requests create one row per recipient", async () => {
        const { po, slug } = await receivedUdara();
        const input = inputOf(await incomingOf(slug), SURPLUS);

        const results = await Promise.all([1, 2].map(() => incomingService.recordCounts(slug, input, actorOf(accounts.counter))));

        expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
        expect(await recipientsOf(po.po_id)).toEqual(["behind", "buyer", "reader"]);
    });

    test("a refused count leaves no row", async () => {
        const { po, slug } = await receivedUdara();

        await expect(count(slug, boxes(62))).rejects.toMatchObject({ statusCode: 422 });
        await expect(count(slug, { ...boxes(100, "Supplier mengirim lebih"), opened_box_count: 11 })).rejects.toMatchObject({ code: "QC_COUNT_CONFIRMATION_REQUIRED" });

        expect(await recipientsOf(po.po_id)).toEqual([]);
    });

    test.each([["RECHECK", "short"], ["HOLD", "short"], ["RECHECK", "surplus"], ["HOLD", "surplus"]] as const)("receive-quantity-difference AC22: a %s count with a %s Selisih creates none", async (outcome, side) => {
        const { po, slug } = await receivedUdara();

        await count(slug, { ...(side === "short" ? SHORT : SURPLUS), outcome });

        const stored = await prisma.qCCount.findFirstOrThrow({ where: { lot: { incoming: { slug } } }, select: { outcome: true, actual_qty: true } });
        expect([stored.outcome, stored.actual_qty.toNumber()]).toEqual([outcome, side === "short" ? 1792 : 1860]);
        expect(await recipientsOf(po.po_id)).toEqual([]);
    });
});

describe("receive-quantity-difference AC10 (BR5, BR7): a short Release count tells a reader without tracking write", () => {
    test("a lot received 1.800 PCS and counted 1.792 PCS gives the reader exactly one count row with -8", async () => {
        const { po, slug } = await receivedUdara();

        await count(slug, SHORT);

        const rows = await prisma.notification.findMany({ where: { po_id: po.po_id, account_id: accounts.reader.id }, select: { type: true } });
        expect(rows).toEqual([{ type: "QC_COUNT_DIFFERENCE" }]);
        const { items } = await listNotifications({ id: accounts.reader.id, perms: ["purchase:tracking:read", "purchase:po:local:read"], is_system: false }, { page: 1, take: 10 });
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({ type: "QC_COUNT_DIFFERENCE", count_difference: { difference_qty: -8, unit: "PCS" } });
    });
});

describe("receive-quantity-difference AC13 (BR7): the count compares with Jumlah diterima, not with the shipment", () => {
    test("a receive of 2.250 against 1.800, then a count of 2.250, gives one receive row and no count row per recipient", async () => {
        const { po, slug } = await receivedUdara(2250, "Supplier mengirim lebih");

        await count(slug, { ...boxes(75), opened_box_count: 10 });

        const rows = await prisma.notification.findMany({ where: { po_id: po.po_id, account_id: accounts.reader.id }, select: { type: true } });
        expect(rows).toEqual([{ type: "QC_RECEIVE_DIFFERENCE" }]);
        expect(await prisma.notification.count({ where: { po_id: po.po_id, type: "QC_COUNT_DIFFERENCE" } })).toBe(0);
    });
});

describe("Koreksi Hitung (A3)", () => {
    test("the same Selisih tells nothing new, another Selisih does, and Selisih 0 does not", async () => {
        const { po, slug } = await receivedUdara();
        const counted = await count(slug, SURPLUS);

        const same = await correct(counted, { ...SURPLUS, box_lines: [{ box_count: 31, box_content_qty: 60, has_remainder_box: false }], opened_box_count: 7 });
        expect(await recipientsOf(po.po_id)).toEqual(["behind", "buyer", "reader"]);

        const other = await correct(same, boxes(61, "Supplier mengirim lebih"));
        expect(await recipientsOf(po.po_id)).toEqual(["behind", "behind", "buyer", "buyer", "reader", "reader"]);

        await correct(other, boxes(60));
        expect(await recipientsOf(po.po_id)).toHaveLength(6);
    });
});
