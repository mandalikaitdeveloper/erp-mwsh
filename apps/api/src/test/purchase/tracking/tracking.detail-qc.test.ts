import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponsePurchaseTrackingDetailSchema } from "../../../modules/application/purchase/tracking/tracking.schema.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { ITEM_QC_ACTOR, seedItemReceipt, type ItemQcPo, type ItemReceipt } from "../po/po-item-qc.fixture.js";
import {
    TRACKING_PERMS,
    TRACKING_READER,
    TRACKING_WRITER,
    cleanupTracking,
    day,
    seedItemTrackingPo,
    seedShipment,
    trackingActor,
    type ItemTrackingPoFixture,
} from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.detail-qc.test.ts
// The detail read of PO Tracking (PU4 T15): QC quantities, the ETA block, the REJECT follow-up count (AC2, AC3, AC9, AC12, AC21).
const NOW = new Date("2027-01-20T05:00:00.000Z"); // 20 January 2027 12:00 in Asia/Jakarta
const LOCAL_ONLY = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.localRead], "local-only");

const cleanup = async (): Promise<void> => {
    // The ETA row restricts its PO: a test removes its own rows before the shared cleanup.
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po: { po_number: { startsWith: "PIQC-" } } } });
    await cleanupTracking();
};
beforeEach(cleanup);
afterEach(cleanup);

const detailOf = async (po: ItemTrackingPoFixture, actor = TRACKING_READER, now = NOW) =>
    ResponsePurchaseTrackingDetailSchema.parse(await trackingService.detail(po.po_slug, actor, now));

/** A lot of one receipt with its quantities and quality status (a direct row: the QC services of item lines are not under test). */
const seedLot = async (
    po: ItemQcPo,
    receipt: ItemReceipt,
    lot: { good?: number; hold?: number; reject?: number; status?: "HOLD" | "RELEASE" | "REJECT" | null },
) => {
    const tag = crypto.randomUUID().slice(0, 8);
    const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: receipt.po_item_id }, select: { item_id: true, item_type: true } });
    const incoming = await prisma.qCIncoming.create({ data: {
        slug: `piqc-in-${tag}`, incoming_number: `QCI-PIQC-${tag}`.slice(0, 30), po_id: po.po_id, qc_warehouse_id: po.qc_warehouse_id,
        destination_warehouse_id: po.warehouse_id, coverage_rule: "LEGACY", delivery_note_number: `SJ-${tag}`, delivery_note_date: new Date(),
        status: "QUALITY_CHECK", received_on: new Date(), receipt_id: receipt.receipt_id, created_by: ITEM_QC_ACTOR, created_by_id: "po-item-qc-fixture",
    } });
    const incomingItem = await prisma.qCIncomingItem.create({ data: {
        slug: `piqc-in-item-${tag}`, incoming_id: incoming.id, po_id: po.po_id, po_item_id: receipt.po_item_id, item_id: line.item_id, item_type: line.item_type,
        delivery_note_qty: receipt.received_qty, received_qty: receipt.received_qty,
    } });
    return prisma.qCLot.create({ data: {
        slug: `piqc-lot-${tag}`, lot_code: `LOT-PIQC-${tag}`, incoming_id: incoming.id, incoming_item_id: incomingItem.id, po_item_id: receipt.po_item_id,
        item_id: line.item_id, item_type: line.item_type, qc_warehouse_id: po.qc_warehouse_id, destination_warehouse_id: po.warehouse_id,
        receipt_item_id: receipt.receipt_item_id, received_qty: receipt.received_qty, accepted_qty: receipt.received_qty,
        good_qty: lot.good ?? 0, hold_qty: lot.hold ?? 0, reject_qty: lot.reject ?? 0, stock_place: "QC_WAREHOUSE", counted_at: new Date(),
        quality_status: lot.status ?? null,
    } });
};

const seedFollowup = async (po: ItemQcPo, receipt: ItemReceipt, lot: { id: string; incoming_id: string }, rejectQty: number) => {
    const decision = await prisma.qCDecision.create({ data: {
        slug: `piqc-decision-${lot.id.slice(0, 8)}`, incoming_id: lot.incoming_id, lot_id: lot.id, good_qty: 0, reject_qty: rejectQty, reason: "Kemasan rusak",
        posting_group_id: crypto.randomUUID(), occurred_on: new Date(), created_by: ITEM_QC_ACTOR, created_by_id: "po-item-qc-fixture",
    } });
    return prisma.purchaseRejectFollowup.create({ data: {
        slug: `piqc-followup-${lot.id.slice(0, 8)}`, po_id: po.po_id, po_item_id: receipt.po_item_id, qc_lot_id: lot.id, qc_decision_id: decision.id,
        reject_qty: rejectQty, idempotency_key: crypto.randomUUID(), request_hash: "0".repeat(64),
    } });
};

/** AC2: 10,000 ordered, S1 7,000 received (lots GOOD 6,000, HOLD 500, REJECT 500), S2 1,000 open. */
const seedAc2 = async () => {
    const po = await seedItemTrackingPo({ quantities: [10_000] });
    await seedShipment(po, { shipped_on: day("2027-01-02"), eta_date: day("2027-01-05"), arrived_on: day("2027-01-05"), items: [{ index: 0, qty: 7_000 }] });
    await seedShipment(po, { shipped_on: day("2027-01-10"), eta_date: day("2027-01-25"), items: [{ index: 0, qty: 1_000 }] });
    const good = await seedItemReceipt(po, { qty: 6_000 });
    await seedLot(po, good, { good: 6_000, status: "RELEASE" });
    const hold = await seedItemReceipt(po, { qty: 500 });
    await seedLot(po, hold, { hold: 500, status: "HOLD" });
    const reject = await seedItemReceipt(po, { qty: 500 });
    const rejectLot = await seedLot(po, reject, { reject: 500, status: "REJECT" });
    return { po, reject, rejectLot };
};

describe("AC2, AC3: delivery and QC quantities", () => {
    test("AC2: Belum dikirim 2,000, in transit 1,000, received 7,000, GOOD 6,000, HOLD 500, REJECT 500, outstanding 3,000, short of GOOD 4,000", async () => {
        const { po } = await seedAc2();

        const detail = await detailOf(po);

        expect(detail.items[0]).toMatchObject({
            remaining_to_ship_qty: 2_000, in_transit_qty: 1_000, received_qty: 7_000, supplier_open_qty: 3_000,
            qc: { undecided_qty: 0, hold_qty: 500, good_qty: 6_000, reject_qty: 500, good_shortfall_qty: 4_000 },
        });
        expect(detail.totals[0]).toMatchObject({
            unit: "KG", remaining_to_ship_qty: 2_000, in_transit_qty: 1_000, received_qty: 7_000, supplier_open_qty: 3_000,
            qc: { undecided_qty: 0, hold_qty: 500, good_qty: 6_000, reject_qty: 500, good_shortfall_qty: 4_000 },
        });
    });

    test("AC3: a lot without a decision counts as Belum diputuskan, never as HOLD or GOOD, and the row shows Pending QC", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        const receipt = await seedItemReceipt(po, { qty: 7_000 });
        await seedLot(po, receipt, { hold: 7_000, status: null });

        const detail = await detailOf(po);

        expect(detail.items[0]?.qc).toEqual({ undecided_qty: 7_000, hold_qty: 0, good_qty: 0, reject_qty: 0, good_shortfall_qty: 10_000 });
        expect(detail.totals[0]?.qc).toEqual({ undecided_qty: 7_000, hold_qty: 0, good_qty: 0, reject_qty: 0, good_shortfall_qty: 10_000 });
        expect(detail.indicators).toContain("PENDING_QC");
        expect(detail).toMatchObject({ tracking_status: "PARTIALLY_RECEIVED", next_action: "MONITOR_QC", item_count: 1, priority: null, source: "MANUAL" });
    });

    test("a PO without a lot has zero QC quantities and the whole order short of GOOD; the unit total adds the items of one unit", async () => {
        const po = await seedItemTrackingPo({ quantities: [100, 50] });
        const receipt = await seedItemReceipt(po, { item_index: 1, qty: 20 });
        await seedLot(po, receipt, { good: 20, status: "RELEASE" });

        const detail = await detailOf(po);

        expect(detail.items[0]?.qc).toEqual({ undecided_qty: 0, hold_qty: 0, good_qty: 0, reject_qty: 0, good_shortfall_qty: 100 });
        expect(detail.items[1]?.qc).toEqual({ undecided_qty: 0, hold_qty: 0, good_qty: 20, reject_qty: 0, good_shortfall_qty: 30 });
        expect(detail.totals[0]?.qc).toEqual({ undecided_qty: 0, hold_qty: 0, good_qty: 20, reject_qty: 0, good_shortfall_qty: 130 });
    });
});

describe("AC9: scope", () => {
    test("a Local-only reader gets 404 for an Import PO; an all-category reader gets 200", async () => {
        const po = await seedItemTrackingPo({ quantities: [100], category: "IMPORT" });

        await expect(trackingService.detail(po.po_slug, LOCAL_ONLY, NOW)).rejects.toMatchObject({ statusCode: 404 });
        expect((await detailOf(po)).slug).toBe(po.po_slug);
    });
});

describe("AC12: the ETA block", () => {
    const seedRevised = async () => {
        // The PO date is fixed: `po_eta_lead_days` counts from it.
        const po = await seedItemTrackingPo({ quantities: [10_000], po_date: day("2026-12-01") });
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { expected_delivery_date: day("2027-01-10") } });
        await prisma.purchaseTrackingPoEta.create({
            data: { po_id: po.po_id, initial_eta_date: day("2027-01-10"), eta_date: day("2027-01-18"), version: 3, updated_by: "seed@test.local" },
        });
        return po;
    };

    test("without a shipment: first ETA 01-10, PO ETA and latest ETA 01-18, 8 days later than the first ETA, Overdue 2 days", async () => {
        const po = await seedRevised();

        const detail = await detailOf(po);

        expect(detail.eta).toEqual({
            initial_eta_date: day("2027-01-10"), po_eta_date: day("2027-01-18"), latest_eta_date: day("2027-01-18"),
            initial_delay_days: 8, version: 3, can_revise: false, po_eta_lead_days: 48,
        });
        expect(detail).toMatchObject({ latest_eta_date: day("2027-01-18"), overdue_days: 2, indicators: ["OVERDUE"], next_action: "FOLLOW_UP_SUPPLIER" });
    });

    test("S1 of 9,000 (ETA 01-25) keeps the latest ETA at 01-18; S2 of 1,000 (ETA 01-27) moves it to 01-25 and ends Overdue", async () => {
        const po = await seedRevised();
        await seedShipment(po, { shipped_on: day("2027-01-12"), eta_date: day("2027-01-25"), items: [{ index: 0, qty: 9_000 }] });

        expect((await detailOf(po)).eta).toMatchObject({ latest_eta_date: day("2027-01-18"), initial_delay_days: 8 });

        await seedShipment(po, { shipped_on: day("2027-01-13"), eta_date: day("2027-01-27"), items: [{ index: 0, qty: 1_000 }] });
        const detail = await detailOf(po);

        expect(detail.eta).toMatchObject({ latest_eta_date: day("2027-01-25"), po_eta_date: day("2027-01-18"), initial_delay_days: 15 });
        expect(detail.indicators).not.toContain("OVERDUE");
        expect(detail.indicators).toContain("UPCOMING_ETA");
    });

    test("a PO without an ETA row falls back to the PO ETA with version 0; a PO without any ETA has no first ETA and no delay", async () => {
        const withEta = await seedItemTrackingPo({ quantities: [100] });
        await prisma.purchaseOrder.update({ where: { id: withEta.po_id }, data: { expected_delivery_date: day("2027-01-30") } });
        const without = await seedItemTrackingPo({ quantities: [100] });

        expect((await detailOf(withEta)).eta).toMatchObject({ initial_eta_date: day("2027-01-30"), po_eta_date: day("2027-01-30"), latest_eta_date: day("2027-01-30"), initial_delay_days: 0, version: 0 });
        expect((await detailOf(without)).eta).toEqual({
            initial_eta_date: null, po_eta_date: null, latest_eta_date: null, initial_delay_days: null, version: 0, can_revise: false, po_eta_lead_days: null,
        });
    });

    test("can_revise needs the write key, a revisable status, and a Belum dikirim quantity above 0", async () => {
        const open = await seedItemTrackingPo({ quantities: [100] });
        const shipped = await seedItemTrackingPo({ quantities: [100] });
        await seedShipment(shipped, { shipped_on: day("2027-01-12"), eta_date: day("2027-01-25"), items: [{ index: 0, qty: 100 }] });
        const received = await seedItemTrackingPo({ quantities: [100], status: "RECEIVED" });
        const cancelled = await seedItemTrackingPo({ quantities: [100], status: "CANCELLED" });

        expect((await detailOf(open, TRACKING_WRITER)).eta?.can_revise).toBe(true);
        expect((await detailOf(open, TRACKING_READER)).eta?.can_revise).toBe(false);
        expect((await detailOf(shipped, TRACKING_WRITER)).eta?.can_revise).toBe(false);
        expect((await detailOf(received, TRACKING_WRITER)).eta?.can_revise).toBe(false);
        expect((await detailOf(cancelled, TRACKING_WRITER)).eta?.can_revise).toBe(false);
    });
});

describe("BR17: pending REJECT follow-up count", () => {
    test("counts the PENDING follow-ups of the PO and not the closed ones", async () => {
        const { po, reject, rejectLot } = await seedAc2();
        expect((await detailOf(po)).pending_reject_followup_count).toBe(0);

        const followup = await seedFollowup(po, reject, rejectLot, 500);
        const detail = await detailOf(po);

        expect(detail.pending_reject_followup_count).toBe(1);
        expect(detail.indicators).toContain("DELIVERY_ISSUE");

        await prisma.purchaseRejectFollowup.update({ where: { id: followup.id }, data: { status: "DONE", outcome: "CLOSE_SHORT", reason: "Tutup kurang", decided_by: "seed@test.local", decided_at: new Date() } });
        expect((await detailOf(po)).pending_reject_followup_count).toBe(0);
    });
});

describe("BR3, BR15: a cancelled incoming does not count", () => {
    /** One lot whose incoming is cancelled afterwards (data.md → Read calculations: lots of incomings that are not cancelled). */
    const seedCancelledLot = async (po: ItemQcPo, receipt: ItemReceipt, lot: { hold?: number; status?: "HOLD" | null }) => {
        const created = await seedLot(po, receipt, lot);
        await prisma.qCIncoming.update({
            where: { id: created.incoming_id },
            data: { status: "CANCELLED", cancel_reason: "Salah input", cancelled_by: ITEM_QC_ACTOR, cancelled_at: new Date() },
        });
        return created;
    };

    test("the HOLD quantity of a cancelled incoming does not keep a fully received PO off Selesai in the list", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        const good = await seedItemReceipt(po, { qty: 10_000 });
        await seedLot(po, good, { good: 10_000, status: "RELEASE" });
        const cancelled = await seedItemReceipt(po, { qty: 300 });
        await seedCancelledLot(po, cancelled, { hold: 300, status: "HOLD" });

        const history = await trackingService.list({ tab: "history", page: 1, take: 50 }, TRACKING_READER, NOW);

        expect(history.items.find((item) => item.slug === po.po_slug)).toMatchObject({ tracking_status: "COMPLETED" });
    });

    test("the lot quantities of a cancelled incoming do not show in the detail", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        const good = await seedItemReceipt(po, { qty: 6_000 });
        await seedLot(po, good, { good: 6_000, status: "RELEASE" });
        const cancelled = await seedItemReceipt(po, { qty: 300 });
        await seedCancelledLot(po, cancelled, { hold: 300, status: "HOLD" });

        const detail = await detailOf(po);

        expect(detail.items[0]?.qc).toMatchObject({ undecided_qty: 0, hold_qty: 0, good_qty: 6_000, reject_qty: 0 });
    });
});

describe("AC21, BR16: the reads write nothing", () => {
    const snapshotOf = async (po: ItemTrackingPoFixture) => {
        const items = { po_item: { po_id: po.po_id } };
        const incomings = { incoming: { po_id: po.po_id } };
        return JSON.stringify({
            lots: await prisma.qCLot.findMany({ where: incomings, select: { id: true, version: true, good_qty: true, hold_qty: true, reject_qty: true, updated_at: true }, orderBy: { id: "asc" } }),
            decisions: await prisma.qCDecision.count({ where: { incoming_id: { in: (await prisma.qCIncoming.findMany({ where: { po_id: po.po_id }, select: { id: true } })).map((row) => row.id) } } }),
            followups: await prisma.purchaseRejectFollowup.findMany({ where: { po_id: po.po_id }, select: { id: true, status: true, updated_at: true }, orderBy: { id: "asc" } }),
            receipts: await prisma.purchaseReceiptItem.count({ where: items }),
            corrections: await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: po.po_id } }),
            po: await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { status: true, version: true, updated_at: true } }),
            changes: await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } }),
        });
    };

    test("a list read and a detail read leave every lot, decision, follow-up, receipt, correction, and the PO as they were", async () => {
        const { po, reject, rejectLot } = await seedAc2();
        await seedFollowup(po, reject, rejectLot, 500);
        const before = await snapshotOf(po);

        await trackingService.list({ tab: "active", page: 1, take: 50 }, TRACKING_READER, NOW);
        await trackingService.list({ tab: "history", page: 1, take: 50 }, TRACKING_READER, NOW);
        await detailOf(po);
        await detailOf(po, TRACKING_WRITER);

        expect(await snapshotOf(po)).toBe(before);
    });
});
