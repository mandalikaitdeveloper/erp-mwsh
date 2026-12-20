import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingListSchema,
    ResponsePurchaseTrackingShipmentListSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "../../../modules/application/purchase/tracking/tracking.schema.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { derivePurchaseOrderStatusFromDb } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import prisma from "../../../config/prisma.js";
import { ForbiddenError, NotFoundError } from "../../../lib/errors.js";
import * as receiptService from "../../../modules/application/purchase/po/receipt/receipt.service.js";
import { seedLegacyReceipt } from "../receipt/receipt.fixtures.js";
import { seedCountCorrection, type CoverageReceiptTarget } from "../../qc/qc.fixture.js";
import {
    TRACKING_PERMS,
    TRACKING_READER,
    TRACKING_SYSTEM,
    TRACKING_WRITER,
    cleanupTracking,
    day,
    seedProduction,
    seedShipment,
    seedTrackingPo,
    trackingActor,
} from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.read.test.ts
// Covers AC1, AC4–AC7, AC9–AC10, AC14, AC20, AC25–AC27, AC31, AC36–AC37, AC39–AC40, AC43 and scoped counts (T7).
const NOW = new Date("2026-01-12T05:00:00.000Z"); // 12 January 12:00 in Asia/Jakarta

beforeEach(cleanupTracking);
afterEach(cleanupTracking);

const listQuery = (overrides: Partial<Parameters<typeof trackingService.list>[0]> = {}): Parameters<typeof trackingService.list>[0] => ({
    tab: "active",
    page: 1,
    take: 25,
    ...overrides,
});

// The list searches by PO number; look it up so the row of one PO is found among the others.
const row = async (poSlug: string, query = listQuery()) => {
    const { po_number } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: poSlug }, select: { po_number: true } });
    const result = await trackingService.list({ ...query, search: po_number! }, TRACKING_READER, NOW);
    return result.items.find((item) => item.slug === poSlug);
};

describe("list: status, tabs and categories", () => {
    test("AC1: an issued PO of each category shows supplier, item and ordered quantity", async () => {
        const importPo = await seedTrackingPo({ quantities: [1000], category: "IMPORT" });
        const localPo = await seedTrackingPo({ quantities: [500], category: "LOCAL" });
        const fragrancePo = await seedTrackingPo({ quantities: [20], category: "FRAGRANCE" });

        const result = await trackingService.list(listQuery(), TRACKING_READER, NOW);

        expect(result.total).toBe(3);
        for (const [po, category, ordered] of [[importPo, "IMPORT", 1000], [localPo, "LOCAL", 500], [fragrancePo, "FRAGRANCE", 20]] as const) {
            const found = result.items.find((item) => item.slug === po.po_slug);
            expect(found?.category).toBe(category);
            expect(found?.supplier).toEqual({ slug: po.supplier_slug, name: po.supplier_name });
            expect(found?.po_number).toBe(po.po_number);
            expect(found?.totals).toEqual([expect.objectContaining({ unit: "KG", ordered_qty: ordered })]);
        }
        ResponsePurchaseTrackingListSchema.parse(result);
    });

    test("the active tab holds ORDERED and PARTIALLY_RECEIVED, history holds RECEIVED and CANCELLED, never drafts", async () => {
        const ordered = await seedTrackingPo({ quantities: [10], status: "ORDERED" });
        const partial = await seedTrackingPo({ quantities: [10], status: "PARTIALLY_RECEIVED" });
        const received = await seedTrackingPo({ quantities: [10], status: "RECEIVED" });
        const cancelled = await seedTrackingPo({ quantities: [10], status: "CANCELLED" });
        await seedTrackingPo({ quantities: [10], status: "DRAFT" });
        await seedTrackingPo({ quantities: [10], status: "PENDING_APPROVAL" });

        const active = await trackingService.list(listQuery({ tab: "active" }), TRACKING_READER, NOW);
        const history = await trackingService.list(listQuery({ tab: "history" }), TRACKING_READER, NOW);

        expect(active.items.map((item) => item.slug).sort()).toEqual([ordered.po_slug, partial.po_slug].sort());
        expect(active.total).toBe(2);
        expect(history.items.map((item) => item.slug).sort()).toEqual([received.po_slug, cancelled.po_slug].sort());
        expect(history.total).toBe(2);

        const onlyCancelled = await trackingService.list(listQuery({ tab: "history", status: "CANCELLED" }), TRACKING_READER, NOW);
        expect(onlyCancelled.items.map((item) => item.slug)).toEqual([cancelled.po_slug]);
        const onlyPartial = await trackingService.list(listQuery({ status: "PARTIALLY_RECEIVED" }), TRACKING_READER, NOW);
        expect(onlyPartial.items.map((item) => item.slug)).toEqual([partial.po_slug]);
    });

    test("AC26: a fully shipped PO that awaits physical receipt stays in the active list", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-20"), items: [{ index: 0, qty: 1000 }] });

        const found = await row(po.po_slug);

        expect(found?.totals[0]).toMatchObject({ shipped_qty: 1000, remaining_to_ship_qty: 0, received_qty: 0 });
    });

    test("AC27 and AC36: history shows recorded progress and POs closed before rollout", async () => {
        const tracked = await seedTrackingPo({ quantities: [100], status: "RECEIVED" });
        await seedShipment(tracked, { shipped_on: day("2026-01-02"), arrived_on: day("2026-01-08"), items: [{ index: 0, qty: 100 }] });
        const legacy = await seedTrackingPo({ quantities: [100], status: "CANCELLED" });

        const history = await trackingService.list(listQuery({ tab: "history" }), TRACKING_READER, NOW);

        const trackedRow = history.items.find((item) => item.slug === tracked.po_slug);
        const legacyRow = history.items.find((item) => item.slug === legacy.po_slug);
        expect(trackedRow?.tracking_available).toBe(true);
        expect(trackedRow?.totals[0]?.shipped_qty).toBe(100);
        expect(legacyRow?.tracking_available).toBe(false);
        expect(legacyRow?.totals[0]?.shipped_qty).toBeNull();
        expect(history.items.every((item) => item.follow_up.length === 0)).toBe(true);
    });

    test("AB6 and AC39: a posted receipt reversal reopens coverage and returns the PO from History to Active", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), arrived_on: day("2026-01-05"), items: [{ index: 0, qty: 100 }] });
        const receipt = await seedLegacyReceipt(po, [{ item_index: 0, qty: 100 }]);
        // The posted receipt closed the PO: it sits in History with its coverage received in full.
        expect((await trackingService.list(listQuery({ tab: "history" }), TRACKING_READER, NOW)).items.map((item) => item.slug)).toEqual([po.po_slug]);
        expect((await trackingService.detail(po.po_slug, TRACKING_READER, NOW)).items[0]).toMatchObject({ received_qty: 100, supplier_open_qty: 0 });
        expect((await trackingService.list(listQuery(), TRACKING_READER, NOW)).total).toBe(0);

        // The real reversal service: it moves the PO status itself; the test never writes the status.
        await receiptService.reverseReceiptWithReplayInfo(receipt.receipt_slug, {
            expected_version: receipt.po_version,
            idempotency_key: crypto.randomUUID(),
            receipt_item_slug: receipt.items[0]!.slug,
            reason: "Koreksi penerimaan",
        }, TRACKING_SYSTEM.email, TRACKING_SYSTEM);

        const active = await trackingService.list(listQuery(), TRACKING_READER, NOW);
        expect(active.items.map((item) => item.slug)).toEqual([po.po_slug]);
        expect(active.items[0]).toMatchObject({ status: "ORDERED" });
        expect(active.items[0]?.totals[0]).toMatchObject({ received_qty: 0, supplier_open_qty: 100, shipped_qty: 100 });
        expect((await trackingService.list(listQuery({ tab: "history" }), TRACKING_READER, NOW)).total).toBe(0);
        expect((await trackingService.detail(po.po_slug, TRACKING_READER, NOW)).items[0]).toMatchObject({ received_qty: 0, supplier_open_qty: 100 });
    });

    test("BR4 (separate evidence, not a receipt reversal): a QC count correction reopens coverage and the recalculated status moves the PO to Active", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const receipt = await seedLegacyReceipt(po, [{ item_index: 0, qty: 100 }]);
        expect((await trackingService.list(listQuery({ tab: "history" }), TRACKING_READER, NOW)).items.map((item) => item.slug)).toEqual([po.po_slug]);

        const target: CoverageReceiptTarget = {
            po_id: po.po_id,
            po_item_id: po.po_item_ids[0]!,
            rm_id: po.rm_ids[0]!,
            destination_warehouse_id: po.warehouse_id,
            receipt_id: receipt.receipt_id,
            receipt_item_id: receipt.items[0]!.id,
            received_qty: 100,
        };
        await seedCountCorrection(target, 90);
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: await derivePurchaseOrderStatusFromDb(prisma, po.po_id) } });

        const active = await trackingService.list(listQuery(), TRACKING_READER, NOW);
        expect(active.items.map((item) => item.slug)).toEqual([po.po_slug]);
        expect(active.items[0]?.status).toBe("PARTIALLY_RECEIVED");
    });
});

describe("list: scope, paging and search", () => {
    test("AC7 and AC20: rows and counts cover only the PO categories the actor can read", async () => {
        const importPo = await seedTrackingPo({ quantities: [10], category: "IMPORT" });
        const localPo = await seedTrackingPo({ quantities: [10], category: "LOCAL" });
        await seedTrackingPo({ quantities: [10], category: "FRAGRANCE" });
        const localOnly = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.localRead], "local-only");
        const importLocal = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.localRead, TRACKING_PERMS.importRead], "import-local");

        const local = await trackingService.list(listQuery(), localOnly, NOW);
        expect(local.items.map((item) => item.slug)).toEqual([localPo.po_slug]);
        expect(local.total).toBe(1);

        const both = await trackingService.list(listQuery(), importLocal, NOW);
        expect(both.items.map((item) => item.slug).sort()).toEqual([importPo.po_slug, localPo.po_slug].sort());
        expect(both.total).toBe(2);

        const all = await trackingService.list(listQuery(), TRACKING_READER, NOW);
        expect(all.total).toBe(3);
        expect((await trackingService.list(listQuery(), TRACKING_SYSTEM, NOW)).total).toBe(3);
    });

    test("a category filter outside the scope returns an empty list; an actor with no category grant is forbidden", async () => {
        await seedTrackingPo({ quantities: [10], category: "IMPORT" });
        const localOnly = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.localRead], "local-only");

        const filtered = await trackingService.list(listQuery({ category: "IMPORT" }), localOnly, NOW);
        expect(filtered).toMatchObject({ items: [], total: 0, page: 1, take: 25 });

        const noCategory = trackingActor([TRACKING_PERMS.read], "no-category");
        await expect(trackingService.list(listQuery(), noCategory, NOW)).rejects.toBeInstanceOf(ForbiddenError);
    });

    test("paging uses PO date descending with an ID tie-break and a stable filtered count", async () => {
        const newest = await seedTrackingPo({ quantities: [1], po_date: day("2026-01-05") });
        const sameDayA = await seedTrackingPo({ quantities: [1], po_date: day("2026-01-03") });
        const sameDayB = await seedTrackingPo({ quantities: [1], po_date: day("2026-01-03") });
        const oldest = await seedTrackingPo({ quantities: [1], po_date: day("2026-01-01") });
        const tied = [sameDayA, sameDayB].sort((a, b) => b.po_id.localeCompare(a.po_id));
        const expected = [newest, ...tied, oldest].map((po) => po.po_slug);

        const first = await trackingService.list(listQuery({ page: 1, take: 2 }), TRACKING_READER, NOW);
        const second = await trackingService.list(listQuery({ page: 2, take: 2 }), TRACKING_READER, NOW);

        expect(first.items.map((item) => item.slug)).toEqual(expected.slice(0, 2));
        expect(second.items.map((item) => item.slug)).toEqual(expected.slice(2));
        expect([first.total, second.total]).toEqual([4, 4]);
        expect(second).toMatchObject({ page: 2, take: 2 });
    });

    test("search matches the PO number", async () => {
        const target = await seedTrackingPo({ quantities: [1] });
        await seedTrackingPo({ quantities: [1] });

        const result = await trackingService.list(listQuery({ search: target.po_number.toLowerCase() }), TRACKING_READER, NOW);

        expect(result.items.map((item) => item.slug)).toEqual([target.po_slug]);
        expect(result.total).toBe(1);
    });
});

describe("list: quantities, receipt coverage and payment", () => {
    test("baseline for an active PO with no shipment: zero shipped, the net ordered quantity remains", async () => {
        const po = await seedTrackingPo({ quantities: [1000], cancelled: [100] });

        const found = await row(po.po_slug);

        expect(found?.tracking_available).toBe(true);
        expect(found?.totals).toEqual([{
            unit: "KG", ordered_qty: 900, shipped_qty: 0, remaining_to_ship_qty: 900, excess_shipped_qty: 0, received_qty: 0, supplier_open_qty: 900,
        }]);
        expect(found).toMatchObject({ next_eta_date: null, overdue_days: null, missing_eta: false, follow_up: [] });
    });

    test("AC3, AC4 and AC40: split shipments sum, and only confirmed shipments count", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-20"), items: [{ index: 0, qty: 600 }] });
        await seedShipment(po, { eta_date: day("2026-01-25"), items: [{ index: 0, qty: 400 }] }); // not confirmed

        const found = await row(po.po_slug);

        expect(found?.totals[0]).toMatchObject({ shipped_qty: 600, remaining_to_ship_qty: 400, excess_shipped_qty: 0, received_qty: 0 });

        await seedShipment(po, { shipped_on: day("2026-01-03"), eta_date: day("2026-01-26"), items: [{ index: 0, qty: 400 }] });
        const full = await row(po.po_slug);
        expect(full?.totals[0]).toMatchObject({ shipped_qty: 1000, remaining_to_ship_qty: 0 });
    });

    test("AC25: shipped above the net ordered quantity shows the excess, without a follow-up of its own (lot-inspection BR28)", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), arrived_on: day("2026-01-05"), items: [{ index: 0, qty: 1025 }] });

        const found = await row(po.po_slug);

        expect(found?.totals[0]).toMatchObject({ shipped_qty: 1025, remaining_to_ship_qty: 0, excess_shipped_qty: 25 });
        expect(found?.follow_up).toEqual([]);
        expect(found?.quantity_flags).toEqual([]);
    });

    test("AC43: a cancelled PO shows no excess shipped quantity", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), arrived_on: day("2026-01-05"), items: [{ index: 0, qty: 1000 }] });
        // Cancellation sets the cancelled quantity so the net ordered quantity is 0.
        await prisma.purchaseOrderItem.updateMany({ where: { po_id: po.po_id }, data: { cancelled_qty: 1000 } });
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "CANCELLED" } });

        const detail = await trackingService.detail(po.po_slug, TRACKING_READER, NOW);
        const found = await row(po.po_slug, listQuery({ tab: "history" }));

        expect(detail.items[0]).toMatchObject({ net_ordered_qty: 0, shipped_qty: 1000, remaining_to_ship_qty: 0, excess_shipped_qty: 0 });
        expect(detail.totals[0]).toMatchObject({ shipped_qty: 1000, excess_shipped_qty: 0 });
        expect(found?.totals[0]).toMatchObject({ shipped_qty: 1000, excess_shipped_qty: 0 });
        expect(detail.follow_up).not.toContain("EXCESS_SHIPPED");
        expect(found?.follow_up).not.toContain("EXCESS_SHIPPED");
    });

    test("AC10: totals group by unit after scope", async () => {
        const po = await seedTrackingPo({ quantities: [30, 5, 8], units: ["PCS", "L", "PCS"] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-20"), items: [{ index: 0, qty: 18 }, { index: 1, qty: 3 }] });

        const found = await row(po.po_slug);

        expect(found?.totals).toHaveLength(2);
        expect(found?.totals.find((total) => total.unit === "PCS")).toMatchObject({ ordered_qty: 38, shipped_qty: 18, remaining_to_ship_qty: 20 });
        expect(found?.totals.find((total) => total.unit === "L")).toMatchObject({ ordered_qty: 5, shipped_qty: 3, remaining_to_ship_qty: 2 });
    });

    test("AC5: physical receipt and the open supplier quantity come from supplier coverage", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        await seedLegacyReceipt(po, [{ item_index: 0, qty: 903 }]);

        const found = await row(po.po_slug);

        expect(found?.status).toBe("PARTIALLY_RECEIVED");
        expect(found?.totals[0]).toMatchObject({ received_qty: 903, supplier_open_qty: 97 });
    });

    test("AC14: an arrived shipment without a posted receipt still shows zero received", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), arrived_on: day("2026-01-08"), items: [{ index: 0, qty: 1000 }] });

        const found = await row(po.po_slug);

        expect(found?.totals[0]).toMatchObject({ shipped_qty: 1000, received_qty: 0, supplier_open_qty: 1000 });
    });

    test("QC count corrections change the received quantity", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const receipt = await seedLegacyReceipt(po, [{ item_index: 0, qty: 100 }]);
        await seedCountCorrection({
            po_id: po.po_id,
            po_item_id: po.po_item_ids[0]!,
            rm_id: po.rm_ids[0]!,
            destination_warehouse_id: po.warehouse_id,
            receipt_id: receipt.receipt_id,
            receipt_item_id: receipt.items[0]!.id,
            received_qty: 100,
        }, 98);

        const detail = await trackingService.detail(po.po_slug, TRACKING_READER, NOW);

        expect(detail.items[0]).toMatchObject({ received_qty: 98, supplier_open_qty: 2 });
    });

    test("AC9: the row carries the PO payment status", async () => {
        const po = await seedTrackingPo({ quantities: [10], payment_status: "PARTIALLY_PAID" });

        expect((await row(po.po_slug))?.payment_status).toBe("PARTIALLY_PAID");
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { payment_status: "PAID" } });
        expect((await row(po.po_slug))?.payment_status).toBe("PAID");
    });
});

describe("list: overdue and follow-up", () => {
    test("AC31: ETA 10 January without arrival shows two days overdue on 12 January", async () => {
        const po = await seedTrackingPo({ quantities: [10] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-10"), items: [{ index: 0, qty: 10 }] });

        const found = await row(po.po_slug);

        expect(found).toMatchObject({ overdue_days: 2, missing_eta: false, next_eta_date: day("2026-01-10") });
        expect(found?.follow_up).toEqual(["OVERDUE_ARRIVAL"]);
    });

    test("overdue days count Asia/Jakarta calendar days", async () => {
        const po = await seedTrackingPo({ quantities: [10] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-10"), items: [{ index: 0, qty: 10 }] });
        const query = listQuery({ search: po.po_number });

        // 12 January 23:59 in Jakarta is 16:59 UTC; 13 January 00:00 in Jakarta is 17:00 UTC.
        const beforeMidnight = await trackingService.list(query, TRACKING_READER, new Date("2026-01-12T16:59:59.000Z"));
        const afterMidnight = await trackingService.list(query, TRACKING_READER, new Date("2026-01-12T17:00:00.000Z"));
        const onEtaDay = await trackingService.list(query, TRACKING_READER, new Date("2026-01-10T16:59:00.000Z"));

        expect(beforeMidnight.items[0]?.overdue_days).toBe(2);
        expect(afterMidnight.items[0]?.overdue_days).toBe(3);
        expect(onEtaDay.items[0]?.overdue_days).toBeNull();
    });

    test("AC6: an open shipment without an ETA is flagged separately and shows no overdue duration", async () => {
        const po = await seedTrackingPo({ quantities: [10] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 10 }] });

        const found = await row(po.po_slug);

        expect(found).toMatchObject({ missing_eta: true, overdue_days: null, next_eta_date: null });
        expect(found?.follow_up).toEqual([]);
    });

    test("an arrived shipment is no longer overdue or missing an ETA", async () => {
        const po = await seedTrackingPo({ quantities: [10] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-10"), arrived_on: day("2026-01-11"), items: [{ index: 0, qty: 5 }] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), arrived_on: day("2026-01-11"), items: [{ index: 0, qty: 5 }] });

        expect(await row(po.po_slug)).toMatchObject({ overdue_days: null, missing_eta: false, next_eta_date: null, follow_up: [] });
    });

    test("next ETA is the earliest open ETA and the overdue duration is the longest", async () => {
        const po = await seedTrackingPo({ quantities: [30] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-09"), items: [{ index: 0, qty: 10 }] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-11"), items: [{ index: 0, qty: 10 }] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-30"), items: [{ index: 0, qty: 10 }] });

        expect(await row(po.po_slug)).toMatchObject({ overdue_days: 3, next_eta_date: day("2026-01-09") });
    });

    test("F2: open shipments reduce to one grouped result per PO and never load shipment rows", async () => {
        const mixed = await seedTrackingPo({ quantities: [100] });
        await seedShipment(mixed, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-11"), items: [{ index: 0, qty: 10 }] });
        await seedShipment(mixed, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-08"), items: [{ index: 0, qty: 10 }] });
        await seedShipment(mixed, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 10 }] }); // open, no ETA
        await seedShipment(mixed, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-01"), arrived_on: day("2026-01-05"), items: [{ index: 0, qty: 10 }] }); // arrived
        await seedShipment(mixed, { shipped_on: day("2026-01-02"), arrived_on: day("2026-01-05"), items: [{ index: 0, qty: 10 }] }); // arrived, no ETA
        const noEta = await seedTrackingPo({ quantities: [100] });
        await seedShipment(noEta, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 10 }] });
        const allArrived = await seedTrackingPo({ quantities: [100] });
        await seedShipment(allArrived, { shipped_on: day("2026-01-02"), arrived_on: day("2026-01-05"), items: [{ index: 0, qty: 10 }] });
        const history = await seedTrackingPo({ quantities: [100], status: "RECEIVED" });
        await seedShipment(history, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-03"), items: [{ index: 0, qty: 10 }] });

        const active = await trackingService.list(listQuery(), TRACKING_READER, NOW);
        const past = await trackingService.list(listQuery({ tab: "history" }), TRACKING_READER, NOW);

        // STRUCTURAL evidence only (the Prisma client offers no query hook here). It asserts on the service source that
        // the open-shipment read is exactly one groupBy by po_id with the earliest ETA and the ETA count, and that no
        // shipment rows are materialized. Query count and database cost are NOT measured by this test.
        const source = await Bun.file(new URL("../../../modules/application/purchase/tracking/tracking.service.ts", import.meta.url)).text();
        const loadFacts = source.slice(source.indexOf("const loadFacts"), source.indexOf("// ─── List"));
        const openRead = loadFacts.match(/db\.purchaseTrackingShipment\.groupBy\(\{[^}]*arrived_on: null[\s\S]*?\}\);/g) ?? [];
        expect(openRead).toHaveLength(1);
        expect(openRead[0]).toContain('by: ["po_id"]');
        expect(openRead[0]).toContain("_min: { eta_date: true }");
        expect(openRead[0]).toContain("_count: { _all: true, eta_date: true }");
        expect(loadFacts.match(/purchaseTrackingShipment\.groupBy\(/g) ?? []).toHaveLength(2); // shipment count and open ETA
        expect(loadFacts).not.toContain("purchaseTrackingShipment.findMany");

        const rowOf = (slug: string) => active.items.find((item) => item.slug === slug);
        expect(rowOf(mixed.po_slug)).toMatchObject({ next_eta_date: day("2026-01-08"), overdue_days: 4, missing_eta: true, follow_up: ["OVERDUE_ARRIVAL"] });
        expect(rowOf(noEta.po_slug)).toMatchObject({ next_eta_date: null, overdue_days: null, missing_eta: true });
        expect(rowOf(allArrived.po_slug)).toMatchObject({ next_eta_date: null, overdue_days: null, missing_eta: false });
        expect(past.items.find((item) => item.slug === history.po_slug)).toMatchObject({ next_eta_date: null, overdue_days: null, missing_eta: false, follow_up: [] });
    });

    test("a production blocker raises PRODUCTION_BLOCKER; a PO on history carries no follow-up", async () => {
        const po = await seedTrackingPo({ quantities: [10, 10] });
        await seedProduction(po, 0, { stage: "WAITING", blocker_note: "Bahan baku terlambat" });
        await seedProduction(po, 1, { stage: "IN_PRODUCTION" });
        const done = await seedTrackingPo({ quantities: [10], status: "RECEIVED" });
        await seedProduction(done, 0, { blocker_note: "Lama" });

        expect((await row(po.po_slug))?.follow_up).toEqual(["PRODUCTION_BLOCKER"]);
        expect((await row(done.po_slug, listQuery({ tab: "history" })))?.follow_up).toEqual([]);
    });
});

describe("detail", () => {
    test("AC1, AC4 and AC40: detail returns items with quantities, production and capabilities", async () => {
        const po = await seedTrackingPo({ quantities: [1000, 50], units: ["KG", "L"], cancelled: [0, 10] });
        await seedProduction(po, 0, { stage: "READY_TO_SHIP", planned_finish_date: day("2026-01-05") });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-20"), items: [{ index: 0, qty: 600 }] });

        const detail = await trackingService.detail(po.po_slug, TRACKING_WRITER, NOW);

        ResponsePurchaseTrackingDetailSchema.parse(detail);
        expect(detail).toMatchObject({
            slug: po.po_slug,
            shipment_data_available: true,
            capabilities: { mode: "EDIT", can_write: true },
        });
        expect(detail.items).toHaveLength(2);
        const first = detail.items.find((item) => item.slug === po.po_item_slugs[0]);
        const second = detail.items.find((item) => item.slug === po.po_item_slugs[1]);
        expect(first).toMatchObject({
            ordered_qty: 1000, cancelled_qty: 0, net_ordered_qty: 1000, shipped_qty: 600, remaining_to_ship_qty: 400, excess_shipped_qty: 0,
            received_qty: 0, supplier_open_qty: 1000, unit: "KG",
            production: expect.objectContaining({ po_item_slug: po.po_item_slugs[0], stage: "READY_TO_SHIP", revision: 1, planned_finish_date: day("2026-01-05") }),
        });
        expect(first?.rm.slug).toBe(po.rm_slugs[0]);
        expect(second).toMatchObject({ ordered_qty: 50, cancelled_qty: 10, net_ordered_qty: 40, shipped_qty: 0, remaining_to_ship_qty: 40, production: null, unit: "L" });
    });

    test("AC37: a history PO without a shipment marks shipment data unavailable and keeps production and receipt facts", async () => {
        const po = await seedTrackingPo({ quantities: [100], status: "RECEIVED" });
        await seedLegacyReceipt(po, [{ item_index: 0, qty: 100 }]);
        await seedProduction(po, 0, { stage: "READY_TO_SHIP" });

        const detail = await trackingService.detail(po.po_slug, TRACKING_READER, NOW);

        expect(detail.shipment_data_available).toBe(false);
        expect(detail.tracking_available).toBe(true);
        expect(detail.items[0]).toMatchObject({
            shipped_qty: null, remaining_to_ship_qty: null, excess_shipped_qty: null, received_qty: 100, supplier_open_qty: 0,
            production: expect.objectContaining({ stage: "READY_TO_SHIP" }),
        });
        expect(detail.totals[0]).toMatchObject({ shipped_qty: null, remaining_to_ship_qty: null, excess_shipped_qty: null, received_qty: 100 });
    });

    test("an active PO with no tracking keeps shipment data available at the baseline", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const detail = await trackingService.detail(po.po_slug, TRACKING_READER, NOW);

        expect(detail.shipment_data_available).toBe(true);
        expect(detail.items[0]).toMatchObject({ shipped_qty: 0, remaining_to_ship_qty: 100, production: null });
    });

    test("capabilities follow the PO status and the write grant", async () => {
        const active = await seedTrackingPo({ quantities: [1] });
        const completed = await seedTrackingPo({ quantities: [1], status: "RECEIVED" });
        const cancelled = await seedTrackingPo({ quantities: [1], status: "CANCELLED" });

        const modes = async (slug: string, actor = TRACKING_WRITER) => (await trackingService.detail(slug, actor, NOW)).capabilities;

        expect(await modes(active.po_slug)).toEqual({ mode: "EDIT", can_write: true });
        expect(await modes(completed.po_slug)).toEqual({ mode: "CORRECTION", can_write: true });
        expect(await modes(cancelled.po_slug)).toEqual({ mode: "READ_ONLY", can_write: false });
        expect(await modes(active.po_slug, TRACKING_READER)).toEqual({ mode: "READ_ONLY", can_write: false });
        expect(await modes(completed.po_slug, TRACKING_SYSTEM)).toEqual({ mode: "CORRECTION", can_write: true });
    });

    test("AC7: a PO outside the category scope, a draft and a missing PO answer 404", async () => {
        const importPo = await seedTrackingPo({ quantities: [1], category: "IMPORT" });
        const draft = await seedTrackingPo({ quantities: [1], status: "DRAFT" });
        const pending = await seedTrackingPo({ quantities: [1], status: "PENDING_APPROVAL" });
        const localOnly = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.localRead], "local-only");

        await expect(trackingService.detail(importPo.po_slug, localOnly, NOW)).rejects.toBeInstanceOf(NotFoundError);
        await expect(trackingService.detail(draft.po_slug, TRACKING_READER, NOW)).rejects.toBeInstanceOf(NotFoundError);
        await expect(trackingService.detail(pending.po_slug, TRACKING_READER, NOW)).rejects.toBeInstanceOf(NotFoundError);
        await expect(trackingService.detail("missing-po", TRACKING_READER, NOW)).rejects.toBeInstanceOf(NotFoundError);
        await expect(trackingService.detail(importPo.po_slug, trackingActor([TRACKING_PERMS.read], "none"), NOW)).rejects.toBeInstanceOf(ForbiddenError);
    });
});

describe("shipments and changes", () => {
    test("the shipment list pages newest first with an ID tie-break and per-shipment overdue values", async () => {
        const po = await seedTrackingPo({ quantities: [30] });
        const oldest = await seedShipment(po, { created_at: new Date("2026-01-01T00:00:00.000Z"), shipped_on: day("2026-01-02"), eta_date: day("2026-01-10"), items: [{ index: 0, qty: 10 }] });
        const sameA = await seedShipment(po, { created_at: new Date("2026-01-03T00:00:00.000Z"), shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 10 }] });
        const sameB = await seedShipment(po, { created_at: new Date("2026-01-03T00:00:00.000Z"), shipped_on: day("2026-01-02"), arrived_on: day("2026-01-05"), items: [{ index: 0, qty: 10 }] });
        const tied = [sameA, sameB].sort((a, b) => b.id.localeCompare(a.id));

        const first = await trackingService.listShipments(po.po_slug, { page: 1, take: 2 }, TRACKING_READER, NOW);
        const second = await trackingService.listShipments(po.po_slug, { page: 2, take: 2 }, TRACKING_READER, NOW);

        ResponsePurchaseTrackingShipmentListSchema.parse(first);
        expect(first.items.map((item) => item.slug)).toEqual(tied.map((item) => item.slug));
        expect(second.items.map((item) => item.slug)).toEqual([oldest.slug]);
        expect([first.total, second.total]).toEqual([3, 3]);
        expect(second.items[0]).toMatchObject({ overdue_days: 2, missing_eta: false, is_shipped: true, po_slug: po.po_slug });
        const noEta = first.items.find((item) => item.slug === sameA.slug);
        const arrived = first.items.find((item) => item.slug === sameB.slug);
        expect(noEta).toMatchObject({ missing_eta: true, overdue_days: null });
        expect(arrived).toMatchObject({ missing_eta: false, overdue_days: null });
    });

    test("one shipment returns its items and revision; a shipment of another PO answers 404", async () => {
        const po = await seedTrackingPo({ quantities: [10, 20], units: ["PCS", "L"] });
        const other = await seedTrackingPo({ quantities: [10] });
        const shipment = await seedShipment(po, {
            transport_method: "AIR", reference: "AWB-1", shipped_on: day("2026-01-02"), eta_date: day("2026-01-20"),
            items: [{ index: 0, qty: 4 }, { index: 1, qty: 6 }],
        });
        const foreign = await seedShipment(other, { items: [{ index: 0, qty: 1 }] });

        const found = await trackingService.getShipment(po.po_slug, shipment.slug, TRACKING_READER, NOW);

        ResponsePurchaseTrackingShipmentSchema.parse(found);
        expect(found).toMatchObject({
            slug: shipment.slug, po_slug: po.po_slug, transport_method: "AIR", reference: "AWB-1", revision: 1,
            is_shipped: true, created_by: "seed@test.local", updated_by: "seed@test.local",
        });
        expect(found.items).toHaveLength(2);
        expect(found.items.find((item) => item.po_item_slug === po.po_item_slugs[1])).toMatchObject({ quantity: 6, unit: "L", rm_name: expect.any(String) });
        await expect(trackingService.getShipment(po.po_slug, foreign.slug, TRACKING_READER, NOW)).rejects.toBeInstanceOf(NotFoundError);
        await expect(trackingService.getShipment(po.po_slug, "missing", TRACKING_READER, NOW)).rejects.toBeInstanceOf(NotFoundError);
    });

    test("shipment and change reads apply the category scope", async () => {
        const importPo = await seedTrackingPo({ quantities: [1], category: "IMPORT" });
        const localOnly = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.localRead], "local-only");

        await expect(trackingService.listShipments(importPo.po_slug, { page: 1, take: 25 }, localOnly, NOW)).rejects.toBeInstanceOf(NotFoundError);
        await expect(trackingService.listChanges(importPo.po_slug, { page: 1, take: 25 }, localOnly)).rejects.toBeInstanceOf(NotFoundError);
    });

    test("L4: events with equal timestamps page by descending id, with no gap or repeat across the page boundary", async () => {
        const po = await seedTrackingPo({ quantities: [1], status: "RECEIVED" });
        const at = new Date("2026-01-05T00:00:00.000Z");
        const ids = ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000000003"];
        const older = new Date("2026-01-01T00:00:00.000Z");
        for (const [index, id] of ids.entries()) {
            await prisma.purchaseTrackingChange.create({
                data: {
                    id, po_id: po.po_id, target: "SHIPMENT", target_id: `tie-${index}`, operation: "UPDATE", idempotency_key: crypto.randomUUID(),
                    request_hash: "a".repeat(64), actor_id: "actor-1", created_by: "a@test.local", after: {}, response: {}, created_at: at,
                },
            });
        }
        await prisma.purchaseTrackingChange.create({
            data: {
                id: "00000000-0000-4000-8000-000000000009", po_id: po.po_id, target: "SHIPMENT", target_id: "older", operation: "CREATE", idempotency_key: crypto.randomUUID(),
                request_hash: "a".repeat(64), actor_id: "actor-1", created_by: "a@test.local", after: {}, response: {}, created_at: older,
            },
        });

        const first = await trackingService.listChanges(po.po_slug, { page: 1, take: 2 }, TRACKING_READER);
        const second = await trackingService.listChanges(po.po_slug, { page: 2, take: 2 }, TRACKING_READER);

        expect(first.items.map((item) => item.id)).toEqual([ids[2]!, ids[1]!]);
        expect(second.items.map((item) => item.id)).toEqual([ids[0]!, "00000000-0000-4000-8000-000000000009"]);
        expect([first.total, second.total]).toEqual([4, 4]);
    });

    test("the change journal pages newest first and keeps actor, reason, before and after", async () => {
        const po = await seedTrackingPo({ quantities: [1], status: "RECEIVED" });
        const base = { po_id: po.po_id, target: "SHIPMENT", target_id: "s-1", actor_id: "actor-1", created_by: "a@test.local", request_hash: "a".repeat(64), response: {} };
        await prisma.purchaseTrackingChange.createMany({
            data: [
                { ...base, operation: "CREATE", idempotency_key: crypto.randomUUID(), after: { eta: "2026-01-10" }, created_at: new Date("2026-01-01T00:00:00.000Z") },
                { ...base, operation: "UPDATE", idempotency_key: crypto.randomUUID(), reason: "Salah input", before: { eta: "2026-01-10" }, after: { eta: "2026-01-12" }, act_as_target_email: "t@test.local", created_at: new Date("2026-01-02T00:00:00.000Z") },
            ],
        });

        const page = await trackingService.listChanges(po.po_slug, { page: 1, take: 1 }, TRACKING_READER);

        expect(page).toMatchObject({ total: 2, page: 1, take: 1 });
        expect(page.items[0]).toMatchObject({
            operation: "UPDATE", target: "SHIPMENT", actor_email: "a@test.local", act_as_target_email: "t@test.local",
            reason: "Salah input", before: { eta: "2026-01-10" }, after: { eta: "2026-01-12" },
        });
        expect(page.items[0]).not.toHaveProperty("response");
        expect(page.items[0]).not.toHaveProperty("request_hash");
        const next = await trackingService.listChanges(po.po_slug, { page: 2, take: 1 }, TRACKING_READER);
        expect(next.items[0]).toMatchObject({ operation: "CREATE", before: null, reason: null });
    });

    test("a draft PO has no tracking shipments or changes to read", async () => {
        const draft = await seedTrackingPo({ quantities: [1], status: "DRAFT" });

        await expect(trackingService.listShipments(draft.po_slug, { page: 1, take: 25 }, TRACKING_READER, NOW)).rejects.toBeInstanceOf(NotFoundError);
        await expect(trackingService.listChanges(draft.po_slug, { page: 1, take: 25 }, TRACKING_READER)).rejects.toBeInstanceOf(NotFoundError);
    });
});

describe("list: ETA, ATA, and remark columns (shipment-arrival T10, BR17, BR18, BR21)", () => {
    test("AC25: ETA is the earliest ETA of the open shipments; ATA is the latest receive date", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        await seedShipment(po, { shipped_on: day("2026-01-01"), eta_date: day("2026-01-20"), items: [{ index: 0, qty: 10 }] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-18"), items: [{ index: 0, qty: 10 }] });
        await seedShipment(po, { shipped_on: day("2026-01-03"), eta_date: day("2026-01-09"), arrived_on: day("2026-01-10"), items: [{ index: 0, qty: 10 }] });
        await seedShipment(po, { shipped_on: day("2026-01-03"), eta_date: day("2026-01-05"), arrived_on: day("2026-01-08"), items: [{ index: 0, qty: 10 }] });

        const found = await row(po.po_slug);

        expect(found).toMatchObject({ eta_date: day("2026-01-18"), ata_date: day("2026-01-10") });
    });

    test("a PO without shipments shows no ETA and no ATA", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const found = await row(po.po_slug);

        expect(found).toMatchObject({ eta_date: null, ata_date: null, remark: null });
    });

    test("AC23: an open shipment with ETA 2026-01-09 shows 3 days late on 12 January; a received one is not late", async () => {
        const open = await seedTrackingPo({ quantities: [100] });
        await seedShipment(open, { shipped_on: day("2026-01-01"), eta_date: day("2026-01-09"), items: [{ index: 0, qty: 10 }] });
        const received = await seedTrackingPo({ quantities: [100] });
        await seedShipment(received, { shipped_on: day("2026-01-01"), eta_date: day("2026-01-09"), arrived_on: day("2026-01-11"), items: [{ index: 0, qty: 10 }] });

        expect(await row(open.po_slug)).toMatchObject({ overdue_days: 3, eta_date: day("2026-01-09") });
        expect(await row(received.po_slug)).toMatchObject({ overdue_days: null, eta_date: null, ata_date: day("2026-01-11") });
    });

    test("the list and the detail carry the remark of the PO (BR21)", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        await prisma.purchaseTrackingPoRemark.create({ data: { po_id: po.po_id, remark: "Menunggu dokumen", version: 3, updated_by: "buyer@test.local" } });

        const found = await row(po.po_slug);
        const detail = ResponsePurchaseTrackingDetailSchema.parse(await trackingService.detail(po.po_slug, TRACKING_READER, NOW));

        expect(found?.remark).toMatchObject({ text: "Menunggu dokumen", version: 3, updated_by: "buyer@test.local" });
        expect(detail.remark).toMatchObject({ text: "Menunggu dokumen", version: 3 });
    });
});
