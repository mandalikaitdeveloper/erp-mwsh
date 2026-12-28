import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { cancelPurchaseOrder } from "../../../modules/application/purchase/po/po.service.js";
import {
    ResponsePurchaseTrackingDeliveryListSchema,
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingListSchema,
    ResponsePurchaseTrackingShipmentListSchema,
} from "../../../modules/application/purchase/tracking/tracking.schema.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { countBody, countedAs, countItem, NO_WEIGHT } from "../../qc/incoming/incoming.count-body.fixture.js";
import { cleanupCoverage, countLot, incomingOf, receivePhysical, seedCountPo, seedCoverageWarehouse } from "../../qc/incoming/incoming.coverage.fixture.js";
import { jakartaDate, saveShipmentDocuments, SYSTEM_ACTOR } from "../../qc/incoming/incoming.fixture.js";
import { TRACKING_PERMS, TRACKING_READER, day, seedShipment, trackingActor, type ItemTrackingPoFixture as TrackingPoFixture } from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.quantity-flag.test.ts
// The quantity flags and the count result of a shipment that Purchasing reads (docs/modules/qc/lot-inspection BR28 to BR33).
const REASON = "Supplier mengirim lebih";

beforeEach(cleanupCoverage);
afterEach(cleanupCoverage);

/**
 * One shipment of `qty` for the first PO item with its documents, not received yet. The Incoming keeps the rule DIRECT of
 * every new shipment, and `unit` is the unit that the count uses. Returns the slug of the Incoming.
 */
const arriveDirect = async (po: TrackingPoFixture, qty: number, warehouse: string, unit = "PCS"): Promise<string> => {
    const reference = `SJ-${crypto.randomUUID().slice(0, 6)}`;
    const shipment = await seedShipment(po, { reference, shipped_on: day("2026-11-10"), items: [{ index: 0, qty }] });
    const { arrival } = await saveShipmentDocuments(po.po_slug, shipment.slug, { destination_warehouse_slug: warehouse, delivery_note_number: reference, delivery_note_date: jakartaDate() });
    await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug: arrival.qc_incoming.slug } }, data: { uom_snapshot: unit } });
    return arrival.qc_incoming.slug;
};

/** One shipment, received in full; `counted` also counts it. */
const ship = async (po: TrackingPoFixture, warehouse: string, qty: number, counted?: number): Promise<string> => {
    const incoming = await arriveDirect(po, qty, warehouse);
    await receivePhysical(po, incoming, qty);
    if (counted !== undefined) await countLot(incoming, countedAs(counted, undefined, REASON));
    return incoming;
};
const detailOf = async (po: TrackingPoFixture) => ResponsePurchaseTrackingDetailSchema.parse(await trackingService.detail(po.po_slug, TRACKING_READER));
const flagOf = async (po: TrackingPoFixture) => (await detailOf(po)).items[0]!.quantity_flag;
const listRowOf = async (po: TrackingPoFixture, tab: "active" | "history", actor = TRACKING_READER) =>
    ResponsePurchaseTrackingListSchema.parse(await trackingService.list({ tab, page: 1, take: 100 }, actor)).items.find((row) => row.slug === po.po_slug);
const deliveriesOf = async (po: TrackingPoFixture, actor = TRACKING_READER) =>
    ResponsePurchaseTrackingDeliveryListSchema.parse(await trackingService.listDeliveries({ tab: "all", page: 1, take: 100 }, actor)).items
        .filter((row) => row.po.slug === po.po_slug);
/** The count result of each shipment of the PO, by its shipped quantity. */
const resultsOf = async (po: TrackingPoFixture) => {
    const page = ResponsePurchaseTrackingShipmentListSchema.parse(await trackingService.listShipments(po.po_slug, { page: 1, take: 50 }, TRACKING_READER));
    return new Map(page.items.map((shipment) => [shipment.items[0]!.quantity, shipment.items[0]!.count_result]));
};

describe("Surplus (BR28, BR29)", () => {
    test("AC31: a completed PO that received more than its net order shows SURPLUS in both lists and in the detail", async () => {
        const po = await seedCountPo(9000);
        const warehouse = await seedCoverageWarehouse();
        await ship(po, warehouse, 1800, 1860);
        await ship(po, warehouse, 7200, 7200);

        const detail = await detailOf(po);
        expect(detail).toMatchObject({ status: "RECEIVED", quantity_flags: ["SURPLUS"] });
        expect(detail.items[0]).toMatchObject({ received_qty: 9060, quantity_flag: "SURPLUS", count_surplus_qty: 60 });
        // PU4 BR1: a RECEIVED PO whose lots are counted but not decided is not Selesai, so it stays on the first tab.
        expect((await listRowOf(po, "active"))?.quantity_flags).toEqual(["SURPLUS"]);
        expect((await deliveriesOf(po)).map((row) => row.quantity_flags)).toEqual([["SURPLUS"], ["SURPLUS"]]);
    });

    test.each([[2700, 9900, "SURPLUS"], [2730, 9930, "SURPLUS_OVER_TOLERANCE"]] as const)(
        "AC32: Udara counted as %p gives received %p and the flag %p",
        async (counted, received, flag) => {
            const po = await seedCountPo(9000);
            const warehouse = await seedCoverageWarehouse();
            const udara = await arriveDirect(po, 1800, warehouse);
            await ship(po, warehouse, 7200, 7200);
            await receivePhysical(po, udara, 1800);
            await countLot(udara, { ...countedAs(counted, undefined, REASON), confirm_over_tolerance: true });

            const [item] = (await detailOf(po)).items;

            expect(item).toMatchObject({ received_qty: received, quantity_flag: flag });
        },
    );

    test("AC35: a surplus of Udara hides the shortage of Laut, and each shipment keeps its own difference", async () => {
        const po = await seedCountPo(9000);
        const warehouse = await seedCoverageWarehouse();
        await ship(po, warehouse, 1800, 1860);
        await ship(po, warehouse, 7200, 7170);

        const results = await resultsOf(po);

        expect((await listRowOf(po, "active"))?.quantity_flags).toEqual(["SURPLUS"]);
        expect([results.get(1800)?.difference_qty, results.get(7200)?.difference_qty]).toEqual([60, -30]);
    });

    test("AC55: a PO that a surplus completed still shows SURPLUS after the last shipment is received", async () => {
        const po = await seedCountPo(1900);
        const warehouse = await seedCoverageWarehouse();
        const laut = await arriveDirect(po, 100, warehouse);
        await ship(po, warehouse, 1800, 1920);

        await receivePhysical(po, laut, 100);

        expect(await flagOf(po)).toBe("SURPLUS");
    });
});

describe("Shortage (BR30)", () => {
    /** AC33 start: 9.000 ordered, Udara counted as 1.760, Laut 7.200 on the way. */
    const seedShortage = async () => {
        const po = await seedCountPo(9000);
        const warehouse = await seedCoverageWarehouse();
        await arriveDirect(po, 7200, warehouse);
        await ship(po, warehouse, 1800, 1760);
        return po;
    };

    test("AC33: a short count shows SHORTAGE until a follow-up shipment covers it", async () => {
        const po = await seedShortage();
        expect(await flagOf(po)).toBe("SHORTAGE");
        expect((await listRowOf(po, "active"))?.quantity_flags).toEqual(["SHORTAGE"]);
        expect((await deliveriesOf(po)).map((row) => row.quantity_flags)).toEqual([["SHORTAGE"], ["SHORTAGE"]]);

        await seedShipment(po, { shipped_on: day("2026-11-12"), items: [{ index: 0, qty: 40 }] });

        expect(await flagOf(po)).toBeNull();
        expect((await deliveriesOf(po)).flatMap((row) => row.quantity_flags)).toEqual([]);
    });

    test("AC34: closing the remainder ends SHORTAGE, and the shipment still shows -40", async () => {
        const po = await seedShortage();
        const { version } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } });

        await cancelPurchaseOrder(po.po_slug, {
            expected_version: version, reason: "Kekurangan tidak dikirim ulang",
            cancellations: [{ item_slug: po.po_item_slugs[0]!, cancel_qty: 40, allocation_cancellations: [], manual_cancel_qty: 40 }],
        }, SYSTEM_ACTOR, SYSTEM_ACTOR.email);

        expect(await flagOf(po)).toBeNull();
        expect((await resultsOf(po)).get(1800)?.difference_qty).toBe(-40);
    });

    test("AC38: a full count with Laut on the way shows no flag, and Laut has no count result", async () => {
        const po = await seedCountPo(9000);
        const warehouse = await seedCoverageWarehouse();
        await arriveDirect(po, 7200, warehouse);
        await ship(po, warehouse, 1800, 1800);

        const results = await resultsOf(po);

        expect(await flagOf(po)).toBeNull();
        expect(results.get(7200)).toBeNull();
        expect(results.get(1800)).toMatchObject({ counted_qty: 1800, difference_qty: 0 });
    });

    test("BR33: a received shipment without a count is not short", async () => {
        const po = await seedCountPo(9000);
        await ship(po, await seedCoverageWarehouse(), 1800);

        expect(await flagOf(po)).toBeNull();
        expect((await resultsOf(po)).get(1800)).toEqual({ received_qty: 1800, counted_qty: null, difference_qty: null, lots: [] });
    });
});

describe("Count result of a shipment (BR32)", () => {
    test("a save of a received shipment answers with the count result that the reads show", async () => {
        const po = await seedCountPo(1800);
        await ship(po, await seedCoverageWarehouse(), 1800, 1860);
        const [before] = (await trackingService.listShipments(po.po_slug, { page: 1, take: 50 }, TRACKING_READER)).items;

        const { shipment } = await trackingService.updateShipment(
            po.po_slug, before!.slug, { idempotency_key: crypto.randomUUID(), expected_revision: before!.revision, reference: "AWB-BARU", note: "Koreksi nomor AWB" }, SYSTEM_ACTOR,
        );

        expect(shipment.reference).toBe("AWB-BARU");
        expect(shipment.items[0]!.count_result).toMatchObject({ received_qty: 1800, counted_qty: 1860, difference_qty: 60 });
        expect(shipment.items[0]!.count_result).toEqual(before!.items[0]!.count_result);
    });

    test("AC37: Dikirim, Diterima, Hasil hitung, the difference, the note, and the typed reasons", async () => {
        const po = await seedCountPo(1800);
        await ship(po, await seedCoverageWarehouse(), 1800, 1860);

        const result = (await resultsOf(po)).get(1800);

        expect(result).toMatchObject({ received_qty: 1800, counted_qty: 1860, difference_qty: 60 });
        expect(result?.lots).toEqual([
            { lot_code: expect.any(String), note: expect.any(String), opened_box_reason: null, over_receipt_reason: REASON },
        ]);
    });

    test("a Cek ulang or a Hold is no count result: only the Release shows its note (final-decision BR5, BR7)", async () => {
        const po = await seedCountPo(1800);
        const incoming = await ship(po, await seedCoverageWarehouse(), 1800);
        await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug: incoming } }, data: { uom_snapshot: "PCS" } });
        for (const outcome of ["RECHECK", "HOLD"] as const) {
            const view = await incomingOf(incoming);
            const lot = view.items![0]!.lots[0]!;
            await incomingService.recordCounts(incoming, countBody(view, [{ ...countItem(lot, { ...countedAs(1760), ...NO_WEIGHT }), outcome }]), SYSTEM_ACTOR);
            expect((await resultsOf(po)).get(1800)).toEqual({ received_qty: 1800, counted_qty: null, difference_qty: null, lots: [] });
        }
    });

    test("a corrected count answers with the latest count only", async () => {
        const po = await seedCountPo(9000);
        const incoming = await ship(po, await seedCoverageWarehouse(), 1800, 1760);
        const counted = await incomingOf(incoming);
        const lot = counted.items![0]!.lots[0]!;

        await incomingService.correct(incoming, {
            expected_version: counted.version, expected_po_version: counted.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT", source_event_slug: lot.counts.at(-1)!.slug, reason: "Salah hitung", count_items: [countItem(lot, { ...countedAs(1790), ...NO_WEIGHT })],
        }, SYSTEM_ACTOR);

        const result = (await resultsOf(po)).get(1800);
        expect(result).toMatchObject({ counted_qty: 1790, difference_qty: -10 });
        expect(result?.lots.map((row) => row.lot_code)).toEqual([lot.lot_code]);
    });
});

describe("Cancelled PO, scope, and query count", () => {
    test("AC36: a PO cancelled before any receive shows no flag", async () => {
        const po = await seedCountPo(9000);
        await prisma.purchaseOrderItem.updateMany({ where: { po_id: po.po_id }, data: { cancelled_qty: 9000 } });
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "CANCELLED" } });

        expect(await flagOf(po)).toBeNull();
        expect((await listRowOf(po, "history"))?.quantity_flags).toEqual([]);
    });

    test("AB7: an account without the PO category key sees no row, no flag, and no count result", async () => {
        const po = await seedCountPo(9000);
        await ship(po, await seedCoverageWarehouse(), 1800, 1760);
        const importOnly = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.importRead], "import-only");

        expect(await listRowOf(po, "active", importOnly)).toBeUndefined();
        expect(await deliveriesOf(po, importOnly)).toEqual([]);
        await expect(trackingService.detail(po.po_slug, importOnly)).rejects.toMatchObject({ statusCode: 404 });
        await expect(trackingService.listShipments(po.po_slug, { page: 1, take: 10 }, importOnly)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("D09: the lists and the shipment page use the same number of queries for one PO as for three", async () => {
        const warehouse = await seedCoverageWarehouse();
        const query = spyOn(Client.prototype, "query");
        const queriesOf = async (read: () => Promise<unknown>): Promise<number> => {
            query.mockClear();
            await read();
            return query.mock.calls.length;
        };
        const reads = (po: TrackingPoFixture) => [
            () => trackingService.list({ tab: "active", page: 1, take: 100 }, TRACKING_READER),
            () => trackingService.listDeliveries({ tab: "all", page: 1, take: 100 }, TRACKING_READER),
            () => trackingService.listShipments(po.po_slug, { page: 1, take: 50 }, TRACKING_READER),
        ];
        const measure = async (po: TrackingPoFixture): Promise<number[]> => {
            const counts: number[] = [];
            for (const read of reads(po)) counts.push(await queriesOf(read));
            return counts;
        };
        try {
            const first = await seedCountPo(9000);
            await ship(first, warehouse, 1800, 1760);
            const one = await measure(first);
            for (const ordered of [5000, 6000]) await ship(await seedCountPo(ordered), warehouse, 900, 890);
            await ship(first, warehouse, 700, 690);

            expect(one.every((count) => count > 0)).toBe(true);
            expect(await measure(first)).toEqual(one);
        } finally {
            query.mockRestore();
        }
    });
});
