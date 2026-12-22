import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { setMainWarehouse } from "../../fixtures/main-warehouse.js";
import { day, seedShipment, type ItemTrackingPoFixture } from "../../purchase/tracking/tracking.fixture.js";
import {
    cleanupDirectScenario,
    movementsOf,
    openQtyOf,
    qtyAt,
    receiveLinked,
    receiveRequest,
    seedDirectScenario,
    seedLinkedIncoming,
} from "./incoming.direct.fixture.js";
import { ARRIVER, cleanupCoverage, countLot, coverageOf, incomingOf, receivePhysical, seedCountPo, seedCoverageWarehouse } from "./incoming.coverage.fixture.js";
import { countedAs } from "./incoming.count-body.fixture.js";
import { jakartaDate, saveShipmentDocuments, SYSTEM_ACTOR } from "./incoming.fixture.js";

/**
 * One shipment of `qty` for the single PO item (a new shipment of the same PO each call), saved with its documents. The incoming keeps the
 * rule DIRECT of every new shipment: `arriveShipmentOf` of the coverage fixture forces the old COUNT rule, whose receipts count at the count.
 * Returns the slug of its Incoming.
 */
const arriveDirect = async (po: ItemTrackingPoFixture, qty: number, warehouse: string): Promise<string> => {
    const reference = `SJ-${crypto.randomUUID().slice(0, 6)}`;
    const shipment = await seedShipment(po, { reference, shipped_on: day("2026-11-10"), items: [{ index: 0, qty }] });
    const { arrival } = await saveShipmentDocuments(po.po_slug, shipment.slug, { destination_warehouse_slug: warehouse, delivery_note_number: reference, delivery_note_date: jakartaDate(), actor: ARRIVER });
    return arrival.qc_incoming.slug;
};

// lot-release BR1, BR2 (it replaces arrival-document BR15) on ITEM rows (back-merge T6e, BR2, BR5, BR13): Terima Fisik posts HOLD at the
// QC Warehouse Q in the item ledger and nothing at the destination. The destination of each row (BR14) stays on its item and its lot for
// the Penyerahan. Scenario (`incoming.direct.fixture.ts`): an RM item (100 ordered, 60 shipped to the main RM Warehouse W1) and an FG item
// (50 ordered and shipped to the main FG Warehouse F1). Port of main's file: RM-1 is the RM item, KT-1 the FG item (no FG pair, BR13).
// Dropped by BR13: AC4 (remove-qc-handover) "a Kertas Tester whose FG pair was removed is refused at Terima Fisik": an FG item has no pair.

beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

/** HOLD of one item of the scenario at Q (index 0 the RM item, index 1 the FG item). */
const holdOf = (s: Awaited<ReturnType<typeof seedDirectScenario>>, index: number) => qtyAt(s.itemIds[index]!, s.qc.id, "HOLD");

describe("AC32: the QC change of the destination (BR14)", () => {
    test("AC32: a QC change of the RM item to the new main RM Warehouse W2 snapshots the destination, and the goods wait at Q", async () => {
        const s = await seedDirectScenario();
        // The main RM mark moves to W2 after the save: the stored destination stays W1 (BR44) until the QC change names W2.
        await setMainWarehouse("RAW_MATERIAL", s.w2.id);

        const { incoming, replayed } = await incomingService.receive(s.incoming.slug, receiveRequest(s, [
            { index: 0, qty: 60, destination: s.w2.slug },
            { index: 1, qty: 50 },
        ]), SYSTEM_ACTOR);

        expect(replayed).toBe(false);
        expect(await holdOf(s, 0)).toBe(60);
        expect(await qtyAt(s.itemIds[0]!, s.w2.id)).toBe(0);
        expect(await qtyAt(s.itemIds[0]!, s.w1.id)).toBe(0);
        const header = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: s.incoming.slug }, select: { id: true } });
        const item = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming_id: header.id, po_item_id: s.poItemIds[0] } });
        expect(item).toMatchObject({ destination_warehouse_id: s.w2.id, destination_kind: "RM" });
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming_item_id: item.id } });
        expect(lot).toMatchObject({ destination_warehouse_id: s.w2.id, stock_place: "QC_WAREHOUSE" });
        expect(Number(lot.hold_qty)).toBe(60);
        expect(incoming.items?.find((row) => row.po_item_slug === s.poItemSlugs[0])?.destination_warehouse)
            .toMatchObject({ slug: s.w2.slug, kind: "RM" });
    });
});

describe("lot-release AC1: the received goods are HOLD at Q and lower PO Open (BR1, BR2)", () => {
    test("AC1: the RM item 60 and the FG item 50 are HOLD at Q, both destinations hold nothing, PO Open RM 40 and FG 0", async () => {
        const s = await seedDirectScenario();

        const { incoming } = await incomingService.receive(s.incoming.slug, receiveRequest(s, [
            { index: 0, qty: 60 },
            { index: 1, qty: 50 },
        ]), SYSTEM_ACTOR);

        expect([await holdOf(s, 0), await holdOf(s, 1)]).toEqual([60, 50]);
        expect(await qtyAt(s.itemIds[0]!, s.w1.id)).toBe(0);
        expect(await qtyAt(s.itemIds[1]!, s.f1.id)).toBe(0);
        expect(await movementsOf(s.itemIds[0]!, s.w1.id)).toBe(0);
        // The two items have no fixed order in the answer.
        const lots = s.poItemSlugs.map((slug) => incoming.items!.find((item) => item.po_item_slug === slug)!.lots[0]!);
        expect(lots.map((lot) => [lot.stock_place, lot.hold_qty])).toEqual([["QC_WAREHOUSE", 60], ["QC_WAREHOUSE", 50]]);
        expect(await openQtyOf(s, 0)).toBe(40);
        expect(await openQtyOf(s, 1)).toBe(0);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: s.po.po_id }, select: { status: true } });
        expect(po.status).toBe("PARTIALLY_RECEIVED");
        expect(incoming.status).toBe("QUANTITY_CHECK");
    });
});

describe("AC2: PO Open after a receive and a count", () => {
    beforeEach(cleanupCoverage);
    afterEach(cleanupCoverage);

    test("AC2: a PO of 1.000 received in full has Open 0; a count of 990 leaves HOLD 990 at Q and Open 10", async () => {
        const po = await seedCountPo(1000);
        const incomingSlug = await arriveDirect(po, 1000, await seedCoverageWarehouse());
        await receivePhysical(po, incomingSlug, 1000);
        expect((await coverageOf(po)).open_qty.toNumber()).toBe(0);

        await countLot(incomingSlug, countedAs(990));

        expect((await coverageOf(po)).open_qty.toNumber()).toBe(10);
        const stocks = await prisma.itemStockBalance.findMany({ where: { item_id: po.item_ids[0]! }, select: { stock_condition: true, qty: true } });
        expect(stocks.map((row) => [row.stock_condition, row.qty.toNumber()])).toEqual([["HOLD", 990]]);
    });
});

describe("AB8: double posting (S11, D12)", () => {
    test("AB8: the same receive sent twice posts one quantity per item and the replay returns the first result", async () => {
        const s = await seedDirectScenario();
        const body = receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]);

        const first = await incomingService.receive(s.incoming.slug, body, SYSTEM_ACTOR);
        const second = await incomingService.receive(s.incoming.slug, body, SYSTEM_ACTOR);

        expect(first.replayed).toBe(false);
        expect(second.replayed).toBe(true);
        expect([await holdOf(s, 0), await holdOf(s, 1)]).toEqual([60, 50]);
        expect(await movementsOf(s.itemIds[0]!, s.qc.id, "HOLD")).toBe(1);
        expect(await movementsOf(s.itemIds[1]!, s.qc.id, "HOLD")).toBe(1);
    });

    test("AB8: two parallel identical receives post one quantity per item", async () => {
        const s = await seedDirectScenario();
        const body = receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]);

        const settled = await Promise.allSettled([
            incomingService.receive(s.incoming.slug, body, SYSTEM_ACTOR),
            incomingService.receive(s.incoming.slug, body, SYSTEM_ACTOR),
        ]);

        expect(settled.map((row) => row.status === "fulfilled" && row.value.replayed).sort()).toEqual([false, true]);
        expect([await holdOf(s, 0), await holdOf(s, 1)]).toEqual([60, 50]);
        expect(await movementsOf(s.itemIds[0]!, s.qc.id, "HOLD")).toBe(1);
        expect(await movementsOf(s.itemIds[1]!, s.qc.id, "HOLD")).toBe(1);
    });

    test("S11: the same key with another destination answers 409 and posts nothing more", async () => {
        const s = await seedDirectScenario();
        const key = crypto.randomUUID();
        await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }], key), SYSTEM_ACTOR);
        await setMainWarehouse("RAW_MATERIAL", s.w2.id);

        const other = receiveRequest(s, [{ index: 0, qty: 60, destination: s.w2.slug }, { index: 1, qty: 50 }], key);
        await expect(incomingService.receive(s.incoming.slug, other, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409 });
        expect(await holdOf(s, 0)).toBe(60);
        expect(await movementsOf(s.itemIds[0]!, s.qc.id, "HOLD")).toBe(1);
    });
});

describe("BR15, BR20: old flow and whole quantities of an FG item", () => {
    test("BR20: an incoming with the COUNT rule posts HOLD at Q and no GOOD at the destination", async () => {
        const s = await seedDirectScenario();
        await prisma.qCIncoming.update({ where: { slug: s.incoming.slug }, data: { coverage_rule: "COUNT" } });

        await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]), SYSTEM_ACTOR);

        expect(await holdOf(s, 0)).toBe(60);
        expect(await qtyAt(s.itemIds[0]!, s.w1.id)).toBe(0);
        expect(await qtyAt(s.itemIds[1]!, s.f1.id)).toBe(0);
    });

    test("BR15: an FG item row refuses a fractional quantity with QC_ITEM_UNIT_QTY_INVALID (the item type decides, BR13)", async () => {
        const s = await seedDirectScenario();

        await expect(incomingService.receive(s.incoming.slug, receiveRequest(s, [
            { index: 0, qty: 60 },
            { index: 1, qty: 50.5 },
        ]), SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 422, code: "QC_ITEM_UNIT_QTY_INVALID" });
        expect([await holdOf(s, 0), await holdOf(s, 1)]).toEqual([0, 0]);
    });
});

describe("shipment-arrival BR15, BR16, N3: Terima Fisik of a linked incoming", () => {
    const shipmentOf = (id: string) => prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id } });

    test("AC20 BR15: a receive date before the ship date is refused with a field error on received_on", async () => {
        const linked = await seedLinkedIncoming({ delivery_note_date: jakartaDate(-3) });
        // The old arrival command refuses a ship date after its arrival date, so the date moves after the seed.
        await prisma.purchaseTrackingShipment.update({ where: { id: linked.shipment.id }, data: { shipped_on: new Date(`${jakartaDate(1)}T00:00:00.000Z`), arrived_on: null } });

        const result = incomingService.receive(linked.incoming.slug, receiveLinked(linked, jakartaDate()), SYSTEM_ACTOR);

        await expect(result).rejects.toMatchObject({
            statusCode: 422,
            code: "VALIDATION_ERROR",
            message: `Tanggal terima tidak boleh sebelum tanggal kirim ${jakartaDate(1)}.`,
            details: [{ path: ["received_on"], message: `Tanggal terima tidak boleh sebelum tanggal kirim ${jakartaDate(1)}.` }],
        });
        const stored = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: linked.incoming.slug } });
        expect(stored.status).toBe("AWAITING_RECEIPT");
        expect((await shipmentOf(linked.shipment.id)).arrived_on).toBeNull();
    });

    test("BR15: a receive date equal to the ship date is accepted", async () => {
        const linked = await seedLinkedIncoming({ shipped_on: new Date(`${jakartaDate(-1)}T00:00:00.000Z`), delivery_note_date: jakartaDate(-3) });

        const { incoming } = await incomingService.receive(linked.incoming.slug, receiveLinked(linked, jakartaDate(-1)), SYSTEM_ACTOR);

        expect(incoming.status).toBe("QUANTITY_CHECK");
    });

    test("AC21 BR16: the receive sets the shipment ATA to the receive date and bumps its revision", async () => {
        const linked = await seedLinkedIncoming({ delivery_note_date: jakartaDate(-3) });
        const before = await shipmentOf(linked.shipment.id);

        await incomingService.receive(linked.incoming.slug, receiveLinked(linked, jakartaDate(-1)), SYSTEM_ACTOR);

        const after = await shipmentOf(linked.shipment.id);
        expect(after.arrived_on?.toISOString().slice(0, 10)).toBe(jakartaDate(-1));
        expect(after.revision).toBe(before.revision + 1);
    });

    test("a receive refused after the ATA write leaves the ATA as it was (same transaction)", async () => {
        const linked = await seedLinkedIncoming({ delivery_note_date: jakartaDate(-3) });
        // 1000 kg is above the shipment without a reason (receive-quantity-difference BR2); the refusal comes after the ATA write.
        const request = { ...receiveLinked(linked, jakartaDate(-1)), items: [{ po_item_slug: linked.po.po_item_slugs[0]!, received_qty: 1000 }] };
        const before = await shipmentOf(linked.shipment.id);

        await expect(incomingService.receive(linked.incoming.slug, request, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH" });

        const shipment = await shipmentOf(linked.shipment.id);
        expect(shipment.arrived_on).toBeNull();
        expect(shipment.revision).toBe(before.revision);
    });

    test("N3: the receive waits for a held shipment lock and then finishes", async () => {
        const linked = await seedLinkedIncoming({ delivery_note_date: jakartaDate(-3) });
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM purchase_tracking_shipments WHERE id = ${linked.shipment.id} FOR UPDATE`;
            taken();
            await released;
        }, { timeout: 30_000 });
        await lockTaken;

        let settled = false;
        const receive = incomingService.receive(linked.incoming.slug, receiveLinked(linked, jakartaDate(-1)), SYSTEM_ACTOR).finally(() => { settled = true; });
        for (let attempt = 0; attempt < 250; attempt += 1) {
            const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
                SELECT COUNT(*)::int AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
            if ((row?.waiting ?? 0) >= 1) break;
            await Bun.sleep(20);
        }
        await Bun.sleep(100);
        expect(settled).toBe(false);
        release();
        await holder;
        await receive;

        expect((await shipmentOf(linked.shipment.id)).arrived_on?.toISOString().slice(0, 10)).toBe(jakartaDate(-1));
    });
});

describe("Terima Fisik compares each item with its own shipment (lot-inspection BR26)", () => {
    beforeEach(cleanupCoverage);
    afterEach(cleanupCoverage);

    /** Terima Fisik of the single PO item with an optional reason for a receipt above the shipment (the fixture helper takes none). */
    const receiveWithReason = async (po: ItemTrackingPoFixture, incomingSlug: string, qty: number, reason?: string) => {
        const current = await incomingOf(incomingSlug);
        return (await incomingService.receive(incomingSlug, {
            expected_version: current.version,
            expected_po_version: current.po.version,
            idempotency_key: crypto.randomUUID(),
            received_on: jakartaDate(),
            items: [{ po_item_slug: po.po_item_slugs[0]!, received_qty: qty, ...(reason !== undefined && { over_receipt_reason: reason }) }],
        }, SYSTEM_ACTOR)).incoming;
    };

    /** Udara is received and counted with a surplus; Laut is still on the way. */
    const seedUdaraSurplus = async (input: { ordered: number; laut: number; counted: number }) => {
        const po = await seedCountPo(input.ordered);
        const warehouse = await seedCoverageWarehouse();
        const udara = await arriveDirect(po, 1800, warehouse);
        const laut = await arriveDirect(po, input.laut, warehouse);
        await receivePhysical(po, udara, 1800);
        await countLot(udara, countedAs(input.counted, "Kelebihan Udara", "Supplier mengirim lebih"));
        return { po, laut };
    };
    const refused = { statusCode: 400, code: "QC_QUANTITY_MISMATCH" };

    test("AC28: after the surplus of Udara, Laut 7.200 is received without a reason", async () => {
        const { po, laut } = await seedUdaraSurplus({ ordered: 9000, laut: 7200, counted: 1860 });

        const received = await receivePhysical(po, laut, 7200);

        expect(received.summary.received_qty).toBe(7200);
        expect((await coverageOf(po)).supplier_received_qty.toNumber()).toBe(9060);
    });

    test("AC29: 7.300 needs a reason, 7.920 with a reason is saved (exactly 110%, receive-quantity-difference AC5)", async () => {
        const { po, laut } = await seedUdaraSurplus({ ordered: 9000, laut: 7200, counted: 1800 });

        await expect(receivePhysical(po, laut, 7300)).rejects.toMatchObject(refused);
        expect((await incomingOf(laut)).status).toBe("AWAITING_RECEIPT");

        const received = await receiveWithReason(po, laut, 7920, "Supplier mengirim lebih");
        expect(received.items![0]!.lots[0]).toMatchObject({ received_qty: 7920, accepted_qty: 7920 });
    });

    test("receive-quantity-difference AC1, AC4: 7.921 with a reason needs the confirmation, then saves against the shipment", async () => {
        const { po, laut } = await seedUdaraSurplus({ ordered: 9000, laut: 7200, counted: 1800 });

        await expect(receivePhysical(po, laut, 7921, { over_receipt_reason: "Supplier mengirim lebih" })).rejects.toMatchObject({
            statusCode: 422, code: "QC_RECEIVE_CONFIRMATION_REQUIRED",
            details: { items: [{ po_item_slug: po.po_item_slugs[0], reference_qty: 7200, received_qty: 7921 }] },
        });
        expect((await incomingOf(laut)).status).toBe("AWAITING_RECEIPT");

        const received = await receivePhysical(po, laut, 7921, { over_receipt_reason: "Supplier mengirim lebih", confirm_over_tolerance: true });
        expect(received.items![0]!.lots[0]).toMatchObject({ received_qty: 7921, accepted_qty: 7921 });
        // BR1: the reference of an Incoming with a shipment is the shipment quantity.
        const stored = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming: { slug: laut } }, select: { receive_reference_qty: true, allocated_qty: true } });
        expect([stored.receive_reference_qty?.toNumber(), stored.allocated_qty.toNumber()]).toEqual([7200, 0]);
    });

    test("AC29: 7.300 with a reason is saved, and the receipt keeps the reason", async () => {
        const { po, laut } = await seedUdaraSurplus({ ordered: 9000, laut: 7200, counted: 1800 });

        await receiveWithReason(po, laut, 7300, "Supplier mengirim lebih");

        const receipt = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { po_id: po.po_id, qty: 7300 } });
        expect(receipt.over_receipt_reason).toBe("Supplier mengirim lebih");
    });

    test("AC55: a surplus completed the PO, and the shipment on the way is still received without a reason", async () => {
        const { po, laut } = await seedUdaraSurplus({ ordered: 1900, laut: 100, counted: 1920 });
        expect((await incomingOf(laut)).po.status).toBe("RECEIVED");

        const received = await receivePhysical(po, laut, 100);

        expect(received.po.status).toBe("RECEIVED");
        expect((await coverageOf(po)).supplier_received_qty.toNumber()).toBe(2020);
    });

    test("a cancelled PO stays refused", async () => {
        const { po, laut } = await seedUdaraSurplus({ ordered: 9000, laut: 7200, counted: 1800 });
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "CANCELLED" } });

        await expect(receivePhysical(po, laut, 7200)).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
    });
});
