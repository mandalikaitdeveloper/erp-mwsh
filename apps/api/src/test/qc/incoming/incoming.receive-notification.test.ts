import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupRecipientAccounts, seedRecipientAccount } from "../../purchase/po/payment/payment.fixture.js";
import { day, seedShipment } from "../../purchase/tracking/tracking.fixture.js";
import { attachReceiveDocuments } from "../qc.fixture.js";
import { cleanupCoverage, incomingOf, seedCountPo, seedCoverageWarehouse } from "./incoming.coverage.fixture.js";
import { cleanupQcIncoming, createInput, jakartaDate, saveShipmentDocuments, seedQcContext } from "./incoming.fixture.js";

// receive-quantity-difference BR4-BR6, BR8: a saved Terima Fisik with a difference writes one row per recipient in its
// transaction. This file proves the rows; me/notification/notification.routes.test.ts proves their content (T12).
const PREFIX = "qc-rcv-ntf";
const READ_KEYS = ["purchase:tracking:read", "purchase:po:local:read"] as const;
const W1_KEYS = ["qc:incoming:read", "qc:incoming:receive", "purchase:po:local:read", "purchase:po:local:receive", "purchase:tracking:read"] as const;
const REASON = "Supplier kirim lebih";

type Seeded = { id: string; email: string };
const accounts = {} as Record<"r1" | "r2" | "w1" | "behind" | "suspended" | "noTrackingRead", Seeded>;

beforeAll(async () => {
    await cleanupRecipientAccounts(PREFIX);
    accounts.r1 = await seedRecipientAccount(PREFIX, "r1", READ_KEYS, { user: "active" });
    accounts.r2 = await seedRecipientAccount(PREFIX, "r2", ["purchase:tracking:read"], { user: "active" });
    accounts.w1 = await seedRecipientAccount(PREFIX, "w1", W1_KEYS, { user: "active" });
    accounts.behind = await seedRecipientAccount(PREFIX, "behind", READ_KEYS, { user: "active" });
    accounts.suspended = await seedRecipientAccount(PREFIX, "susp", READ_KEYS, { status: "SUSPENDED", user: "active" });
    accounts.noTrackingRead = await seedRecipientAccount(PREFIX, "notr", ["purchase:po:local:read"], { user: "active" });
});
const cleanup = async () => {
    await cleanupCoverage();
    await cleanupQcIncoming();
};
beforeEach(cleanup);
afterEach(cleanup);
afterAll(() => cleanupRecipientAccounts(PREFIX));

const actorOf = (seeded: Seeded, act?: Seeded): RequestUser => ({
    id: seeded.id, role: "staff", perms: [...W1_KEYS], is_system: false, email: seeded.email,
    ...(act && { act: { id: act.id, email: act.email, sid: "test-session" } }),
});

type Row = { index: number; qty: number; reason?: string; confirm?: boolean };
type Target = { slug: string; po_id: string; po_item_slugs: string[] };

/** SH-01 (Darat): item A 100 kg and item B 50 kg on PO-L-01, arrived and not received. */
const arrivedSh01 = async (): Promise<Target> => {
    const po = await seedCountPo(100, 50);
    const shipment = await seedShipment(po, { reference: "SH-01", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 100 }, { index: 1, qty: 50 }] });
    await prisma.purchaseTrackingShipment.update({ where: { id: shipment.id }, data: { transport_method: "LAND" } });
    const { arrival } = await saveShipmentDocuments(po.po_slug, shipment.slug, { destination_warehouse_slug: await seedCoverageWarehouse(), sj_number: "SJ-01", sj_date: jakartaDate() });
    return { slug: arrival.qc_incoming.slug, po_id: po.po_id, po_item_slugs: po.po_item_slugs };
};

/** An Incoming without a shipment: item A SJ `sjA` (allocation 100) and item B allocated 50. */
const allocatedOnly = async (sjA = 100): Promise<Target> => {
    const ctx = await seedQcContext({ ordered: [100, 50] });
    const { incoming } = await incomingService.create(createInput(ctx, {
        items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: sjA }, { po_item_slug: ctx.po.po_item_slugs[1]!, sj_qty: 50 }],
    }), { id: accounts.w1.id, role: "superadmin", perms: [], email: accounts.w1.email, is_system: true });
    await attachReceiveDocuments(incoming.slug);
    return { slug: incoming.slug, po_id: ctx.po.po_id, po_item_slugs: ctx.po.po_item_slugs };
};

const receiveInput = async (target: Target, rows: Row[], idempotency_key: string = crypto.randomUUID()) => {
    const current = await incomingOf(target.slug);
    return {
        expected_version: current.version, expected_po_version: current.po.version, idempotency_key, received_on: jakartaDate(),
        items: rows.map((row) => ({
            po_item_slug: target.po_item_slugs[row.index]!, received_qty: row.qty,
            ...(row.reason !== undefined && { over_receipt_reason: row.reason }), ...(row.confirm !== undefined && { confirm_over_tolerance: row.confirm }),
        })),
    };
};
const receive = async (target: Target, rows: Row[], actor = actorOf(accounts.w1)) =>
    incomingService.receive(target.slug, await receiveInput(target, rows), actor);

/** The recipients of the PO by name, sorted, one entry per notification. */
const recipientsOf = async (poId: string): Promise<string[]> =>
    (await prisma.notification.findMany({ where: { po_id: poId, type: "QC_RECEIVE_DIFFERENCE" }, select: { account: { select: { email: true } } } }))
        .map((row) => row.account.email.replace(`${PREFIX}-`, "").replace("@test.local", "")).sort();
const receiptOf = async (target: Target) =>
    (await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: target.slug }, select: { receipt_id: true } })).receipt_id;

describe("one receive notification per recipient for a Terima Fisik with a difference", () => {
    test("AC6: item A 125 (confirmed) and item B 50 give R1 one row on the receipt; AC9: not R2, W1, a suspended account, or one without tracking read", async () => {
        const target = await arrivedSh01();

        await receive(target, [{ index: 0, qty: 125, reason: REASON, confirm: true }, { index: 1, qty: 50 }]);

        expect(await recipientsOf(target.po_id)).toEqual(["behind", "r1"]);
        const rows = await prisma.notification.findMany({ where: { account_id: accounts.r1.id }, select: { type: true, receipt_id: true, read_at: true, category: true } });
        expect(rows).toEqual([{ type: "QC_RECEIVE_DIFFERENCE", receipt_id: await receiptOf(target), read_at: null, category: "LOCAL" }]);
    });

    test.each([
        ["AC7: item A 80 and item B 50", [{ index: 0, qty: 80 }, { index: 1, qty: 50 }]],
        ["AC15: item A absent and item B 50", [{ index: 1, qty: 50 }]],
    ] as const)("%s give one row per recipient", async (_name, rows) => {
        const target = await arrivedSh01();

        await receive(target, [...rows]);

        expect(await recipientsOf(target.po_id)).toEqual(["behind", "r1"]);
    });

    test("AC8: item A 100 and item B 50 give no row", async () => {
        const target = await arrivedSh01();

        await receive(target, [{ index: 0, qty: 100 }, { index: 1, qty: 50 }]);

        expect(await prisma.notification.count({ where: { po_id: target.po_id } })).toBe(0);
    });

    test.each([
        ["AC20: item A 80 against an allocation of 100", [{ index: 0, qty: 80 }, { index: 1, qty: 50 }]],
        ["AC25: item A absent against an allocation of 100", [{ index: 1, qty: 50 }]],
    ] as const)("%s without a shipment gives one row per recipient", async (_name, rows) => {
        const target = await allocatedOnly(150);

        await receive(target, [...rows]);

        expect(await recipientsOf(target.po_id)).toEqual(["behind", "r1"]);
    });

    test("in act-as neither the account nor the person behind it gets a row", async () => {
        const target = await arrivedSh01();

        await receive(target, [{ index: 0, qty: 80 }, { index: 1, qty: 50 }], actorOf(accounts.w1, accounts.behind));

        expect(await recipientsOf(target.po_id)).toEqual(["r1"]);
    });

    test("a refused receive writes no row", async () => {
        const target = await arrivedSh01();

        await expect(receive(target, [{ index: 0, qty: 125, reason: REASON }, { index: 1, qty: 50 }])).rejects.toMatchObject({ statusCode: 422 });

        expect(await prisma.notification.count({ where: { po_id: target.po_id } })).toBe(0);
    });

    test("AC12, AB1 (service): a serial replay and two parallel identical requests give one receipt, one stock posting, and one row per recipient", async () => {
        const target = await arrivedSh01();
        const input = await receiveInput(target, [{ index: 0, qty: 80 }, { index: 1, qty: 50 }]);

        const results = await Promise.all([1, 2].map(() => incomingService.receive(target.slug, input, actorOf(accounts.w1))));
        const replay = await incomingService.receive(target.slug, input, actorOf(accounts.w1));

        expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
        expect(replay.replayed).toBe(true);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: target.po_id } })).toBe(1);
        expect(await prisma.qCLot.count({ where: { incoming: { slug: target.slug } } })).toBe(2);
        expect(await recipientsOf(target.po_id)).toEqual(["behind", "r1"]);
    });
});
