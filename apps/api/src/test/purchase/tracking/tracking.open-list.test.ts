import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
    QueryPurchaseTrackingSchema,
    ResponsePurchaseTrackingListSchema,
} from "../../../modules/application/purchase/tracking/tracking.schema.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { derivePurchaseOrderStatusFromDb } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import { decideRejectFollowup } from "../../../modules/application/purchase/po/reject-followup/reject-followup.service.js";
import { BUYER_A, followupBody } from "../po/reject-followup.fixture.js";
import { cleanupCoverage, seedCoverageWarehouse } from "../../qc/incoming/incoming.coverage.fixture.js";
import { arrivalFiles, saveShipmentDocuments } from "../../qc/incoming/incoming.fixture.js";
import { seedItemCountCorrection, seedItemReceipt, ITEM_QC_ACTOR, type ItemQcPo, type ItemReceipt } from "../po/po-item-qc.fixture.js";
import {
    TRACKING_PERMS,
    TRACKING_READER,
    day,
    seedItemTrackingPo,
    seedShipment,
    trackingActor,
    type ItemTrackingPoFixture,
} from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.open-list.test.ts
// The per-PO list of PO Tracking: tab `PO Terbuka` and `Riwayat` (PU4 T14: AC1, AC3 row, AC4–AC10, AC12, AC18, AC19, AC22, AC23, AC29).
const NOW = new Date("2026-01-12T05:00:00.000Z"); // 12 January 12:00 in Asia/Jakarta
const LOCAL_ONLY = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.localRead], "local-only");

beforeEach(cleanupCoverage);
afterEach(cleanupCoverage);

type ListQuery = Parameters<typeof trackingService.list>[0];
const query = (overrides: Partial<ListQuery> = {}): ListQuery => ({ tab: "active", page: 1, take: 50, ...overrides });

const listOf = async (overrides: Partial<ListQuery> = {}, actor = TRACKING_READER) =>
    ResponsePurchaseTrackingListSchema.parse(await trackingService.list(query(overrides), actor, NOW));

/** The row of one PO: the search by its PO number isolates it from the other POs of the test. */
const rowOf = async (po: ItemTrackingPoFixture, overrides: Partial<ListQuery> = {}) =>
    (await listOf({ search: po.po_number, ...overrides })).items.find((item) => item.slug === po.po_slug);

/** A lot of one receipt of an item PO with its quantities and quality status; `shipment_id` links the arrival incoming. */
const seedLot = async (
    po: ItemQcPo,
    receipt: ItemReceipt,
    lot: { good?: number; hold?: number; reject?: number; status?: "HOLD" | "RELEASE" | "REJECT" | null; shipment_id?: string; accepted?: number },
) => {
    const tag = crypto.randomUUID().slice(0, 8);
    const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: receipt.po_item_id }, select: { item_id: true, item_type: true } });
    const incoming = await prisma.qCIncoming.create({ data: {
        slug: `piqc-in-${tag}`, incoming_number: `QCI-PIQC-${tag}`.slice(0, 30), po_id: po.po_id, qc_warehouse_id: po.qc_warehouse_id,
        destination_warehouse_id: po.warehouse_id, coverage_rule: "LEGACY", delivery_note_number: `SJ-${tag}`, delivery_note_date: new Date(),
        status: "QUALITY_CHECK", received_on: new Date(), receipt_id: receipt.receipt_id, created_by: ITEM_QC_ACTOR, created_by_id: "po-item-qc-fixture",
        ...(lot.shipment_id && { tracking_shipment_id: lot.shipment_id }),
    } });
    const incomingItem = await prisma.qCIncomingItem.create({ data: {
        slug: `piqc-in-item-${tag}`, incoming_id: incoming.id, po_id: po.po_id, po_item_id: receipt.po_item_id, item_id: line.item_id, item_type: line.item_type,
        delivery_note_qty: receipt.received_qty, received_qty: receipt.received_qty,
    } });
    return prisma.qCLot.create({ data: {
        slug: `piqc-lot-${tag}`, lot_code: `LOT-PIQC-${tag}`, incoming_id: incoming.id, incoming_item_id: incomingItem.id, po_item_id: receipt.po_item_id,
        item_id: line.item_id, item_type: line.item_type, qc_warehouse_id: po.qc_warehouse_id, destination_warehouse_id: po.warehouse_id,
        receipt_item_id: receipt.receipt_item_id, received_qty: receipt.received_qty, accepted_qty: lot.accepted ?? receipt.received_qty,
        good_qty: lot.good ?? 0, hold_qty: lot.hold ?? 0, reject_qty: lot.reject ?? 0, stock_place: "QC_WAREHOUSE", counted_at: new Date(),
        quality_status: lot.status ?? null,
    } });
};

/** A PENDING REJECT follow-up of a lot, with the decision it needs (the shape of `seedItemRejectScenario`). */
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

/** PO of 10,000 fully received in two receipts: `first` quantity decided GOOD, the rest (`second`) in the given state. */
const seedReceivedPo = async (second: { qty: number; good?: number; hold?: number; reject?: number; status: "HOLD" | "RELEASE" | "REJECT" | null }) => {
    const po = await seedItemTrackingPo({ quantities: [10_000] });
    const first = await seedItemReceipt(po, { qty: 10_000 - second.qty });
    await seedLot(po, first, { good: 10_000 - second.qty, status: "RELEASE" });
    const receipt = await seedItemReceipt(po, { qty: second.qty });
    const lot = await seedLot(po, receipt, second);
    return { po, receipt, lot };
};

describe("AC1: quantities per unit and Delivery Progress", () => {
    test("S1 4,000, S2 3,000, S3 2,000 shipped and none received: shipped 9,000, Belum dikirim 1,000, in transit 9,000, outstanding 10,000", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        for (const [qty, eta] of [[4_000, "2026-01-20"], [3_000, "2026-01-22"], [2_000, "2026-01-25"]] as const) {
            await seedShipment(po, { shipped_on: day("2026-01-05"), eta_date: day(eta), items: [{ index: 0, qty }] });
        }

        const found = await rowOf(po);

        expect(found?.totals).toEqual([{
            unit: "KG", ordered_qty: 10_000, shipped_qty: 9_000, remaining_to_ship_qty: 1_000, excess_shipped_qty: 0,
            in_transit_qty: 9_000, received_qty: 0, supplier_open_qty: 10_000,
        }]);
        expect(found).toMatchObject({ tracking_status: "IN_TRANSIT", item_count: 1 });
    });

    test("a shipment that is received no longer counts in transit", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-05"), arrived_on: day("2026-01-05"), items: [{ index: 0, qty: 4_000 }] });
        await seedShipment(po, { shipped_on: day("2026-01-03"), eta_date: day("2026-01-20"), items: [{ index: 0, qty: 1_000 }] });

        expect((await rowOf(po))?.totals[0]).toMatchObject({ shipped_qty: 5_000, in_transit_qty: 1_000 });
    });
});

describe("AC3, AC4, AC5, AC6: QC state and the status of a received PO", () => {
    test("AC3: a received shipment without a QC decision shows Pending QC and the next action Pantau QC", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-05"), arrived_on: day("2026-01-05"), items: [{ index: 0, qty: 7_000 }] });
        const receipt = await seedItemReceipt(po, { qty: 7_000 });
        await seedLot(po, receipt, { hold: 7_000, status: null, shipment_id: shipment.id });

        const found = await rowOf(po);

        expect(found).toMatchObject({ tracking_status: "PARTIALLY_RECEIVED", next_action: "MONITOR_QC" });
        expect(found?.indicators).toContain("PENDING_QC");
    });

    test("AC4: a fully received PO with 200 not decided is Diterima Seluruhnya, stays on the first tab, and is not in the Selesai card", async () => {
        const { po } = await seedReceivedPo({ qty: 200, hold: 200, status: null });

        const open = await listOf();
        const found = open.items.find((item) => item.slug === po.po_slug);

        expect(found).toMatchObject({ status: "RECEIVED", tracking_status: "FULLY_RECEIVED" });
        expect(found?.indicators).toContain("PENDING_QC");
        expect(open.summary?.cards).toMatchObject({ open: 1, completed: 0 });
        expect((await listOf({ tab: "history" })).items).toEqual([]);
    });

    test("AC4: a HOLD quantity keeps the PO off Selesai as well", async () => {
        const { po } = await seedReceivedPo({ qty: 200, hold: 200, status: "HOLD" });

        expect(await rowOf(po)).toMatchObject({ tracking_status: "FULLY_RECEIVED" });
    });

    test("AC5: after QC decides the 200 as GOOD and no follow-up is PENDING, the PO is Selesai and moves to Riwayat", async () => {
        const { po } = await seedReceivedPo({ qty: 200, good: 200, status: "RELEASE" });

        expect((await listOf()).items).toEqual([]);
        const history = await listOf({ tab: "history" });
        expect(history.items.map((item) => item.slug)).toEqual([po.po_slug]);
        expect(history.items[0]).toMatchObject({ tracking_status: "COMPLETED", indicators: [], next_action: "MONITOR", latest_eta_date: null });
        expect(history.summary?.cards).toMatchObject({ open: 0, completed: 1 });
    });

    test("AC6: fully received with REJECT 500 and a PENDING follow-up is Diterima Seluruhnya, not Selesai", async () => {
        const { po, receipt, lot } = await seedReceivedPo({ qty: 500, reject: 500, status: "REJECT" });
        await seedFollowup(po, receipt, lot, 500);

        const found = await rowOf(po);

        expect(found).toMatchObject({ tracking_status: "FULLY_RECEIVED", next_action: "DECIDE_REJECT_FOLLOWUP" });
        expect(found?.indicators).toContain("DELIVERY_ISSUE");
        expect((await listOf({ tab: "history" })).items).toEqual([]);
    });

    test("AC6: after the REPLACE decision (minta pengganti) of the PENDING follow-up, the PO is Diterima Sebagian with outstanding 500", async () => {
        const { po, receipt, lot } = await seedReceivedPo({ qty: 500, reject: 500, status: "REJECT" });
        const followup = await seedFollowup(po, receipt, lot, 500);
        const { version } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } });

        await decideRejectFollowup(po.po_slug, followup.slug, followupBody(version), BUYER_A);

        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { status: true } });
        const found = await rowOf(po);
        expect(stored.status).toBe("PARTIALLY_RECEIVED");
        expect(found).toMatchObject({ status: "PARTIALLY_RECEIVED", tracking_status: "PARTIALLY_RECEIVED" });
        expect(found?.totals[0]).toMatchObject({ supplier_open_qty: 500, received_qty: 9_500 });
        expect(await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: po.po_id, source_kind: "REJECT_REPLACE" } })).toBe(1);
    });

    test("AC6: after the replacement reopens 500, the PO is Diterima Sebagian with outstanding 500", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        const receipt = await seedItemReceipt(po, { qty: 10_000 });
        await seedItemCountCorrection(po, receipt, 9_500);
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: await derivePurchaseOrderStatusFromDb(prisma, po.po_id) } });

        const found = await rowOf(po);

        expect(found).toMatchObject({ status: "PARTIALLY_RECEIVED", tracking_status: "PARTIALLY_RECEIVED" });
        expect(found?.totals[0]).toMatchObject({ supplier_open_qty: 500, received_qty: 9_500 });
    });
});

describe("AC7: one status and the progress of a partly received PO", () => {
    test("S1 5,000 received and S2 3,000 open: Diterima Sebagian only, with 3,000 in transit", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-05"), arrived_on: day("2026-01-05"), items: [{ index: 0, qty: 5_000 }] });
        await seedShipment(po, { shipped_on: day("2026-01-06"), eta_date: day("2026-01-25"), items: [{ index: 0, qty: 3_000 }] });
        await seedItemReceipt(po, { qty: 5_000 });

        const found = await rowOf(po);

        expect(found?.tracking_status).toBe("PARTIALLY_RECEIVED");
        expect(found?.totals[0]).toMatchObject({ received_qty: 5_000, in_transit_qty: 3_000, remaining_to_ship_qty: 2_000 });
    });
});

describe("AC8: the seven cards and the card filters", () => {
    const seedFour = async () => {
        const x = await seedItemTrackingPo({ quantities: [100] });
        await seedShipment(x, { shipped_on: day("2026-01-05"), eta_date: day("2026-01-13"), items: [{ index: 0, qty: 100 }] });
        const y = await seedItemTrackingPo({ quantities: [100] });
        await seedShipment(y, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-10"), items: [{ index: 0, qty: 100 }] });
        await seedItemReceipt(y, { qty: 40 });
        const z = await seedItemTrackingPo({ quantities: [100] });
        const w = await seedItemTrackingPo({ quantities: [100], status: "RECEIVED" });
        return { x, y, z, w };
    };

    test("X in transit with ETA tomorrow, Y partly received and overdue 2 days, Z ordered, W Selesai: the counts of AC8", async () => {
        await seedFour();

        const result = await listOf();

        expect(result.summary?.cards).toEqual({ open: 3, waiting_shipment: 0, in_transit: 1, upcoming_eta: 1, overdue: 1, partially_received: 1, completed: 1 });
        expect(result.total).toBe(3);
    });

    test("a click on Terlambat lists only Y; the cards keep their counts", async () => {
        const { y } = await seedFour();

        const result = await listOf({ indicator: "OVERDUE" });

        expect(result.items.map((item) => item.slug)).toEqual([y.po_slug]);
        expect(result.items[0]).toMatchObject({ overdue_days: 2, indicators: expect.arrayContaining(["OVERDUE"]), next_action: "FOLLOW_UP_SUPPLIER" });
        expect(result.total).toBe(1);
        expect(result.summary?.cards.open).toBe(3);
    });

    test("a click on ETA Mendekati lists only X; a click on a status lists that status", async () => {
        const { x, z } = await seedFour();

        expect((await listOf({ indicator: "UPCOMING_ETA" })).items.map((item) => item.slug)).toEqual([x.po_slug]);
        expect((await listOf({ tracking_status: "IN_TRANSIT" })).items.map((item) => item.slug)).toEqual([x.po_slug]);
        expect((await listOf({ tracking_status: "ORDERED" })).items.map((item) => item.slug)).toEqual([z.po_slug]);
    });

    test("a click on Selesai opens Riwayat filtered to Selesai and lists only W", async () => {
        const { w } = await seedFour();

        const result = await listOf({ tab: "history", tracking_status: "COMPLETED" });

        expect(result.items.map((item) => item.slug)).toEqual([w.po_slug]);
    });

    test("the active tab orders by the latest ETA ascending with no ETA last", async () => {
        const { x, y, z } = await seedFour();

        expect((await listOf()).items.map((item) => item.slug)).toEqual([y.po_slug, x.po_slug, z.po_slug]);
    });

    test("the cards count over the search, not over the status filter", async () => {
        const { x } = await seedFour();

        const result = await listOf({ search: x.po_number, tracking_status: "ORDERED" });

        expect(result.items).toEqual([]);
        expect(result.summary?.cards).toMatchObject({ open: 1, in_transit: 1 });
    });
});

describe("AC9, AB4: the category scope applies to rows and counts", () => {
    test("a Local-only reader sees no Import PO in rows or cards; a direct request answers 404", async () => {
        const importPo = await seedItemTrackingPo({ quantities: [100], category: "IMPORT" });
        const localPo = await seedItemTrackingPo({ quantities: [100], category: "LOCAL" });

        const result = await listOf({}, LOCAL_ONLY);

        expect(result.items.map((item) => item.slug)).toEqual([localPo.po_slug]);
        expect(result.summary?.cards.open).toBe(1);
        expect(result.total).toBe(1);
        expect((await listOf({ search: importPo.po_number }, LOCAL_ONLY)).items).toEqual([]);
        await expect(trackingService.detail(importPo.po_slug, LOCAL_ONLY, NOW)).rejects.toMatchObject({ statusCode: 404 });
        expect((await listOf({ category: "IMPORT" }, LOCAL_ONLY)).summary?.cards.open).toBe(0);
    });
});

describe("AC18, AC19: Packing List indicator and the reference search", () => {
    test("a shipment with a Packing List shows no Missing PL; a legacy shipment with an SJ file only shows Missing PL and Lengkapi PL", async () => {
        const warehouse = await seedCoverageWarehouse();
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-05"), eta_date: day("2026-01-25"), items: [{ index: 0, qty: 10_000 }] });
        await saveShipmentDocuments(po.po_slug, shipment.slug, { destination_warehouse_slug: warehouse, files: arrivalFiles("pl") });

        expect((await rowOf(po))?.indicators).not.toContain("MISSING_PACKING_LIST");

        // Legacy shape, saved before the release: its incoming holds a Surat Jalan file and no Packing List. Direct rows, because
        // a shipment save after PU4 refuses a save without a Packing List (BR10).
        const legacy = await seedItemTrackingPo({ quantities: [10_000] });
        const legacyShipment = await seedShipment(legacy, { shipped_on: day("2026-01-05"), eta_date: day("2026-01-25"), items: [{ index: 0, qty: 10_000 }] });
        const tag = crypto.randomUUID().slice(0, 8);
        const incoming = await prisma.qCIncoming.create({ data: {
            slug: `piqc-in-${tag}`, incoming_number: `QCI-PIQC-${tag}`.slice(0, 30), po_id: legacy.po_id, qc_warehouse_id: legacy.qc_warehouse_id,
            tracking_shipment_id: legacyShipment.id, coverage_rule: "COUNT", delivery_note_number: `SJ-${tag}`, delivery_note_date: new Date(),
            status: "AWAITING_RECEIPT", created_by: ITEM_QC_ACTOR, created_by_id: "po-item-qc-fixture",
        } });
        await prisma.qCAttachment.create({ data: {
            slug: `piqc-att-${tag}`, owner_type: "INCOMING", incoming_id: incoming.id, document_type: "DELIVERY_NOTE", title: "Surat Jalan", file_key: `piqc/${tag}/sj.pdf`,
            original_name: "sj.pdf", mime_type: "application/pdf", size_bytes: 31, uploaded_by: ITEM_QC_ACTOR, idempotency_key: crypto.randomUUID(), request_hash: "0".repeat(64),
        } });

        const found = await rowOf(legacy);
        expect(found?.indicators).toContain("MISSING_PACKING_LIST");
        expect(found?.next_action).toBe("COMPLETE_PACKING_LIST");
    });

    test("a shipment before Terima Fisik without any incoming has no Packing List", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        await seedShipment(po, { shipped_on: day("2026-01-05"), eta_date: day("2026-01-25"), items: [{ index: 0, qty: 5_000 }] });

        expect((await rowOf(po))?.indicators).toContain("MISSING_PACKING_LIST");
    });

    test("AC19: the search matches the reference of a shipment, in any case, and only that PO", async () => {
        const target = await seedItemTrackingPo({ quantities: [100] });
        const other = await seedItemTrackingPo({ quantities: [100] });
        await seedShipment(target, { reference: "BL-2027-0001", shipped_on: day("2026-01-05"), eta_date: day("2026-01-25"), items: [{ index: 0, qty: 50 }] });
        await seedShipment(other, { reference: "BL-2027-0002", shipped_on: day("2026-01-05"), eta_date: day("2026-01-25"), items: [{ index: 0, qty: 50 }] });

        const result = await listOf({ search: "BL-2027-0001" });

        expect(result.items.map((item) => item.slug)).toEqual([target.po_slug]);
        expect(result.items[0]?.references).toEqual(["BL-2027-0001"]);
        expect((await listOf({ search: "bl-2027-0001" })).items.map((item) => item.slug)).toEqual([target.po_slug]);
        expect((await listOf({ search: target.po_number })).items.map((item) => item.slug)).toEqual([target.po_slug]);
        // A `%` in the search is a literal character, never a wildcard.
        expect((await listOf({ search: "BL-2027-%" })).items).toEqual([]);
    });

    test("the references are distinct, without null values, and at most ten", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        for (let index = 0; index < 12; index += 1) {
            await seedShipment(po, { reference: `BL-${String(index).padStart(2, "0")}`, shipped_on: day("2026-01-05"), eta_date: day("2026-01-25"), items: [{ index: 0, qty: 10 }] });
        }
        await seedShipment(po, { reference: "BL-00", shipped_on: day("2026-01-05"), eta_date: day("2026-01-25"), items: [{ index: 0, qty: 10 }] });
        await seedShipment(po, { shipped_on: day("2026-01-05"), eta_date: day("2026-01-25"), items: [{ index: 0, qty: 10 }] });

        const references = (await rowOf(po))?.references ?? [];

        expect(references).toHaveLength(10);
        expect(new Set(references).size).toBe(10);
    });
});

describe("AC22, AC23: Delivery Issue", () => {
    test("AC22: a counted shortage (7,000 received, 6,950 counted) shows Delivery Issue", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-05"), arrived_on: day("2026-01-05"), items: [{ index: 0, qty: 7_000 }] });
        const receipt = await seedItemReceipt(po, { qty: 7_000 });
        await seedLot(po, receipt, { good: 6_950, status: "RELEASE", shipment_id: shipment.id, accepted: 6_950 });

        const found = await rowOf(po);

        expect(found?.quantity_flags).toEqual(["SHORTAGE"]);
        expect(found?.indicators).toContain("DELIVERY_ISSUE");
    });

    test("AC23: a PENDING REJECT follow-up shows Delivery Issue; once it is closed and no count flag remains, the indicator is gone", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        const receipt = await seedItemReceipt(po, { qty: 5_000 });
        const lot = await seedLot(po, receipt, { good: 4_500, reject: 500, status: "RELEASE" });
        const followup = await seedFollowup(po, receipt, lot, 500);

        expect((await rowOf(po))?.indicators).toContain("DELIVERY_ISSUE");

        await prisma.purchaseRejectFollowup.update({ where: { id: followup.id }, data: { status: "DONE", outcome: "CLOSE_SHORT", reason: "Tutup kurang", decided_by: "seed@test.local", decided_at: new Date() } });

        expect((await rowOf(po))?.indicators ?? []).not.toContain("DELIVERY_ISSUE");
    });
});

describe("AC29: Menunggu Pengiriman", () => {
    const seedBatch = (po: ItemTrackingPoFixture, quantity: number, finished: boolean) =>
        prisma.purchaseTrackingProductionBatch.create({ data: {
            slug: `pbt-${crypto.randomUUID()}`, po_id: po.po_id, po_item_id: po.po_item_ids[0]!, batch_no: 1, quantity, stage: finished ? "READY_TO_SHIP" : "IN_PRODUCTION",
            actual_start_date: day("2026-01-01"), ...(finished && { actual_finish_date: day("2026-01-05") }), created_by: "seed@test.local", updated_by: "seed@test.local",
        } });

    test("a finished batch of 4,000 and no shipment is Menunggu Pengiriman with the action Buat Pengiriman; without it, Ordered", async () => {
        const waiting = await seedItemTrackingPo({ quantities: [10_000] });
        await seedBatch(waiting, 4_000, true);
        const plain = await seedItemTrackingPo({ quantities: [10_000] });
        const unfinished = await seedItemTrackingPo({ quantities: [10_000] });
        await seedBatch(unfinished, 4_000, false);

        expect(await rowOf(waiting)).toMatchObject({ tracking_status: "WAITING_SHIPMENT", next_action: "CREATE_DELIVERY" });
        expect(await rowOf(plain)).toMatchObject({ tracking_status: "ORDERED", next_action: "MONITOR" });
        expect(await rowOf(unfinished)).toMatchObject({ tracking_status: "ORDERED" });
        expect((await listOf()).summary?.cards.waiting_shipment).toBe(1);
    });

    test("once the finished quantity is shipped, the PO is Dalam Perjalanan", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        await seedBatch(po, 4_000, true);
        await seedShipment(po, { shipped_on: day("2026-01-06"), eta_date: day("2026-01-25"), items: [{ index: 0, qty: 4_000 }] });

        expect((await rowOf(po))?.tracking_status).toBe("IN_TRANSIT");
    });
});

describe("row fields and the query contract", () => {
    test("BR5, N3: `source` is the PO source and `priority` is null; the row keeps the legacy fields", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000, 500] });

        const found = await rowOf(po);

        expect(found).toMatchObject({ source: "MANUAL", priority: null, item_count: 2, tracking_status: "ORDERED", latest_eta_date: null, indicators: [], references: [] });
        expect(found?.totals).toHaveLength(1);
        expect(found?.follow_up).toEqual([]);
    });

    test("the tracked status filter old clients send still works, and RECEIVED is accepted on the first tab", async () => {
        const { po } = await seedReceivedPo({ qty: 200, hold: 200, status: null });

        const result = await listOf({ status: "RECEIVED" });

        expect(result.items.map((item) => item.slug)).toEqual([po.po_slug]);
    });

    test("a tracking status or an indicator outside its tab is a 400 at the field", () => {
        const outside = QueryPurchaseTrackingSchema.safeParse({ tab: "active", tracking_status: "COMPLETED" });
        const inside = QueryPurchaseTrackingSchema.safeParse({ tab: "history", tracking_status: "COMPLETED" });
        const indicatorOnHistory = QueryPurchaseTrackingSchema.safeParse({ tab: "history", indicator: "OVERDUE" });

        expect(outside.success).toBe(false);
        expect(outside.error?.issues[0]?.path).toEqual(["tracking_status"]);
        expect(inside.success).toBe(true);
        expect(indicatorOnHistory.error?.issues[0]?.path).toEqual(["indicator"]);
    });

    test("the paging keeps the cards whole: the second page holds the rest of the rows and the same counts", async () => {
        await seedItemTrackingPo({ quantities: [10] });
        await seedItemTrackingPo({ quantities: [10] });
        await seedItemTrackingPo({ quantities: [10] });

        const first = await listOf({ take: 2 });
        const second = await listOf({ take: 2, page: 2 });

        expect(first.items).toHaveLength(2);
        expect(second.items).toHaveLength(1);
        expect([first.total, second.total]).toEqual([3, 3]);
        expect(second.summary?.cards).toEqual(first.summary?.cards);
        expect(new Set([...first.items, ...second.items].map((item) => item.slug)).size).toBe(3);
    });
});
