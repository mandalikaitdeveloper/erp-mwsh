import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import prisma from "../../../config/prisma.js";
import { loadSupplierCoverage } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";
import { receiveLinked, seedLinkedIncoming } from "./incoming.direct.fixture.js";
import { day, seedShipment, seedTrackingPo, type TrackingPoFixture } from "../../purchase/tracking/tracking.fixture.js";
import {
    balanceOf,
    cleanupQcIncoming,
    jakartaDate,
    jakartaPeriod,
    KT_FG_PREFIX,
    QC_WAREHOUSE_PREFIX,
    saveShipmentDocuments,
    seedQcWarehouse,
    SYSTEM_ACTOR,
} from "./incoming.fixture.js";
import { arriveDirect, cleanupCoverage, countLot, coverageOf, incomingOf, receivePhysical, seedCountPo, seedCoverageWarehouse } from "./incoming.coverage.fixture.js";
import { countedAs } from "./incoming.count-body.fixture.js";

// lot-release BR1, BR2 (it replaces arrival-document BR15): Terima Fisik posts HOLD in Gudang QC, and nothing at the destination.
// The destination of each row (BR14) stays on its item and its lot for the Penyerahan.
// Scenario of AC30 (receipt flow): PO-B has RM-1 (ordered 100 kg) and KT-1 (ordered 50 pcs, Kertas Tester with an
// FG pair FG-1). The shipment save sends RM-1 to Gudang RM A and KT-1 to Gudang FG A.

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const tag = () => crypto.randomUUID().slice(0, 8);
const WRITER = "direct-receive@test.local";

const seedWarehouse = (name: string, type: Array<"RAW_MATERIAL" | "FINISH_GOODS">) =>
    prisma.warehouse.create({
        data: { slug: `${QC_WAREHOUSE_PREFIX}${tag()}`, name: `${name} ${tag()}`, type, stock_role: "STANDARD", updated_by: WRITER },
        select: { id: true, slug: true },
    });

// A Kertas Tester: the RM gets an active FG pair (handover-to-fg BR2, 1:1). The code keeps the prefix the fixture cleanup removes.
const seedKertasTester = async (rmId: string): Promise<string> => {
    const t = tag();
    const fg = await prisma.finishGood.create({
        data: { code: `${KT_FG_PREFIX}${t}`, slug: `${KT_FG_PREFIX}${t}`.toLowerCase(), name: `FG Kertas Tester ${t}`, status: "ACTIVE", updated_by: WRITER },
        select: { id: true },
    });
    await prisma.rawMaterial.update({ where: { id: rmId }, data: { unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id } });
    return fg.id;
};

const fgBalance = async (fgId: string, locationId: string): Promise<number> => {
    const row = await prisma.fGStock.findUnique({
        where: { fg_stock_period_unique: { fg_id: fgId, location_id: locationId, stock_condition: "GOOD", period_month: jakartaPeriod() } },
        select: { qty: true },
    });
    return row?.qty ?? 0;
};

const seedDirectScenario = async () => {
    const po: TrackingPoFixture = await seedTrackingPo({ quantities: [100, 50] });
    const ktFgId = await seedKertasTester(po.rm_ids[1]!);
    const gudangRmA = await seedWarehouse("Gudang RM A", ["RAW_MATERIAL"]);
    const gudangRmB = await seedWarehouse("Gudang RM B", ["RAW_MATERIAL"]);
    const gudangFgA = await seedWarehouse("Gudang FG A", ["FINISH_GOODS"]);
    const qcWarehouse = await seedQcWarehouse();
    const shipment = await seedShipment(po, {
        reference: `SJ-SUP-${tag()}`,
        shipped_on: day("2026-11-10"),
        items: [{ index: 0, qty: 60 }, { index: 1, qty: 50 }],
    });
    const { arrival } = await saveShipmentDocuments(po.po_slug, shipment.slug, {
        destination_warehouse_slug: gudangRmA.slug,
        sj_number: `SJ-${tag()}`,
        sj_date: jakartaDate(),
        destinations: [{ po_item_slug: po.po_item_slugs[1]!, destination_warehouse_slug: gudangFgA.slug }],
    });
    const incoming = await incomingService.detail(arrival.qc_incoming.slug, SYSTEM_ACTOR);
    return { po, ktFgId, gudangRmA, gudangRmB, gudangFgA, qcWarehouse, incoming };
};
type Scenario = Awaited<ReturnType<typeof seedDirectScenario>>;

/** Receive rows by PO item index; `destination` is the QC change of BR14 (a warehouse slug). */
const receiveRequest = (s: Scenario, rows: Array<{ index: number; qty: number; destination?: string }>, key = crypto.randomUUID()) => ({
    expected_version: s.incoming.version,
    expected_po_version: s.incoming.po.version,
    idempotency_key: key,
    received_on: jakartaDate(),
    items: rows.map((row) => ({
        po_item_slug: s.po.po_item_slugs[row.index]!,
        received_qty: row.qty,
        ...(row.destination !== undefined && { destination_warehouse_slug: row.destination }),
    })),
});

const movementsOf = (entityId: string, locationId: string, stock_condition: "GOOD" | "HOLD" = "GOOD") =>
    prisma.stockMovement.count({ where: { entity_type: { in: ["RM", "FG"] }, entity_id: entityId, location_id: locationId, stock_condition } });

/** HOLD of one RM of the scenario in Gudang QC (index 0 = RM-1, index 1 = KT-1). */
const holdOf = (s: Scenario, index: number) => balanceOf(s.po.rm_ids[index]!, s.qcWarehouse.id, "HOLD", jakartaPeriod());

const openQtyOf = async (s: Scenario, index: number): Promise<number> => {
    const rows = await loadSupplierCoverage(prisma, [s.po.po_id]);
    const row = rows.find((line) => line.po_item_id === s.po.po_item_ids[index]);
    return Number(row?.open_qty ?? -1);
};

describe("AC32: the QC change of the destination (BR14)", () => {
    test("AC32: a QC change of RM-1 to Gudang RM B snapshots the destination, and the goods wait in Gudang QC", async () => {
        const s = await seedDirectScenario();

        const { incoming, replayed } = await incomingService.receive(s.incoming.slug, receiveRequest(s, [
            { index: 0, qty: 60, destination: s.gudangRmB.slug },
            { index: 1, qty: 50 },
        ]), SYSTEM_ACTOR);

        expect(replayed).toBe(false);
        expect(await holdOf(s, 0)).toBe(60);
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmB.id, "GOOD", jakartaPeriod())).toBeNull();
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBeNull();
        const header = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: s.incoming.slug }, select: { id: true } });
        const item = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming_id: header.id, po_item_id: s.po.po_item_ids[0] } });
        expect(item).toMatchObject({ destination_warehouse_id: s.gudangRmB.id, destination_kind: "RM" });
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming_item_id: item.id } });
        expect(lot).toMatchObject({ destination_warehouse_id: s.gudangRmB.id, stock_place: "QC_WAREHOUSE" });
        expect(Number(lot.hold_qty)).toBe(60);
        expect(incoming.items?.find((row) => row.po_item_slug === s.po.po_item_slugs[0])?.destination_warehouse)
            .toMatchObject({ slug: s.gudangRmB.slug, kind: "RM" });
    });
});

describe("lot-release AC1: the received goods are HOLD in Gudang QC and lower PO Open (BR1, BR2)", () => {
    test("AC1: RM-1 60 kg and KT-1 50 pcs are HOLD in Gudang QC, both destinations hold nothing, PO-B Open RM-1 40 and KT-1 0", async () => {
        const s = await seedDirectScenario();

        const { incoming } = await incomingService.receive(s.incoming.slug, receiveRequest(s, [
            { index: 0, qty: 60 },
            { index: 1, qty: 50 },
        ]), SYSTEM_ACTOR);

        expect([await holdOf(s, 0), await holdOf(s, 1)]).toEqual([60, 50]);
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBeNull();
        expect(await fgBalance(s.ktFgId, s.gudangFgA.id)).toBe(0);
        expect(await movementsOf(s.po.rm_ids[0]!, s.gudangRmA.id)).toBe(0);
        // The two items have no fixed order in the answer.
        const lots = s.po.po_item_slugs.map((slug) => incoming.items!.find((item) => item.po_item_slug === slug)!.lots[0]!);
        expect(lots.map((lot) => [lot.stock_place, lot.hold_qty])).toEqual([["QC_WAREHOUSE", 60], ["QC_WAREHOUSE", 50]]);
        expect(await openQtyOf(s, 0)).toBe(40);
        expect(await openQtyOf(s, 1)).toBe(0);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: s.po.po_id }, select: { status: true } });
        expect(po.status).toBe("PARTIALLY_RECEIVED");
        expect(incoming.status).toBe("QUANTITY_CHECK");
    });

    test("AC2: a PO of 1.000 received in full has Open 0; a count of 990 leaves HOLD 990 in Gudang QC and Open 10", async () => {
        const po = await seedCountPo(1000);
        const slug = await arriveDirect(po, 1000, await seedCoverageWarehouse());
        await receivePhysical(po, slug, 1000);
        expect((await coverageOf(po)).open_qty.toNumber()).toBe(0);

        await countLot(slug, countedAs(990));

        expect((await coverageOf(po)).open_qty.toNumber()).toBe(10);
        const stocks = await prisma.rMStock.findMany({ where: { rm_id: po.rm_ids[0]! }, select: { stock_condition: true, qty: true } });
        expect(stocks.map((row) => [row.stock_condition, row.qty.toNumber()])).toEqual([["HOLD", 990]]);
        await cleanupCoverage();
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
        expect(await movementsOf(s.po.rm_ids[0]!, s.qcWarehouse.id, "HOLD")).toBe(1);
        expect(await movementsOf(s.po.rm_ids[1]!, s.qcWarehouse.id, "HOLD")).toBe(1);
    });

    test("AB8: two parallel identical receives post one quantity per item", async () => {
        const s = await seedDirectScenario();
        const body = receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]);

        const results = await Promise.all([1, 2].map(() => incomingService.receive(s.incoming.slug, body, SYSTEM_ACTOR)));

        expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
        expect([await holdOf(s, 0), await holdOf(s, 1)]).toEqual([60, 50]);
        expect(await movementsOf(s.po.rm_ids[0]!, s.qcWarehouse.id, "HOLD")).toBe(1);
        expect(await movementsOf(s.po.rm_ids[1]!, s.qcWarehouse.id, "HOLD")).toBe(1);
    });

    test("S11: the same key with another destination answers 409 and posts nothing more", async () => {
        const s = await seedDirectScenario();
        const key = crypto.randomUUID();
        await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }], key), SYSTEM_ACTOR);

        const other = receiveRequest(s, [{ index: 0, qty: 60, destination: s.gudangRmB.slug }, { index: 1, qty: 50 }], key);
        await expect(incomingService.receive(s.incoming.slug, other, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409 });
        expect(await holdOf(s, 0)).toBe(60);
    });
});

describe("BR15, BR20: old flow and whole FG quantities", () => {
    test("BR20: an old COUNT incoming still posts HOLD on the QC warehouse and no GOOD at the destination", async () => {
        const s = await seedDirectScenario();
        await prisma.qCIncoming.update({ where: { slug: s.incoming.slug }, data: { coverage_rule: "COUNT" } });

        await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]), SYSTEM_ACTOR);

        expect(await balanceOf(s.po.rm_ids[0]!, s.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(60);
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBeNull();
        expect(await fgBalance(s.ktFgId, s.gudangFgA.id)).toBe(0);
    });

    test("BR15: a Kertas Tester row to an FG warehouse refuses a fractional quantity with QC_FG_QTY_NOT_WHOLE", async () => {
        const s = await seedDirectScenario();

        await expect(incomingService.receive(s.incoming.slug, receiveRequest(s, [
            { index: 0, qty: 60 },
            { index: 1, qty: 50.5 },
        ]), SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 422, code: "QC_FG_QTY_NOT_WHOLE" });
        expect(await holdOf(s, 1)).toBeNull();
    });

    test("AC4 (remove-qc-handover): a Kertas Tester whose FG pair was removed is refused at Terima Fisik and posts nothing", async () => {
        const s = await seedDirectScenario();
        await prisma.rawMaterial.update({ where: { id: s.po.rm_ids[1]! }, data: { paired_fg_id: null } });

        await expect(incomingService.receive(s.incoming.slug, receiveRequest(s, [
            { index: 0, qty: 60 },
            { index: 1, qty: 50 },
        ]), SYSTEM_ACTOR)).rejects.toMatchObject({ message: "Gudang FG hanya untuk RM Kertas Tester dengan FG pasangan aktif" });
        expect([await holdOf(s, 0), await holdOf(s, 1)]).toEqual([null, null]);
    });
});

describe("shipment-arrival BR15, BR16, N3: Terima Fisik of a linked incoming", () => {
    const shipmentOf = (id: string) => prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id } });

    test("AC20 BR15: a receive date before the ship date is refused with a field error on received_on", async () => {
        const linked = await seedLinkedIncoming({ sj_date: jakartaDate(-3) });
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
        const linked = await seedLinkedIncoming({ shipped_on: new Date(`${jakartaDate(-1)}T00:00:00.000Z`), sj_date: jakartaDate(-3) });

        const { incoming } = await incomingService.receive(linked.incoming.slug, receiveLinked(linked, jakartaDate(-1)), SYSTEM_ACTOR);

        expect(incoming.status).toBe("QUANTITY_CHECK");
    });

    test("AC21 BR16: the receive sets the shipment ATA to the receive date and bumps its revision", async () => {
        const linked = await seedLinkedIncoming({ sj_date: jakartaDate(-3) });
        const before = await shipmentOf(linked.shipment.id);

        await incomingService.receive(linked.incoming.slug, receiveLinked(linked, jakartaDate(-1)), SYSTEM_ACTOR);

        const after = await shipmentOf(linked.shipment.id);
        expect(after.arrived_on?.toISOString().slice(0, 10)).toBe(jakartaDate(-1));
        expect(after.revision).toBe(before.revision + 1);
    });

    test("a receive refused after the ATA write leaves the ATA as it was (same transaction)", async () => {
        const linked = await seedLinkedIncoming({ sj_date: jakartaDate(-3) });
        // 1000 kg is above the shipment without a reason (receive-quantity-difference BR2); the refusal comes after the ATA write.
        const request = { ...receiveLinked(linked, jakartaDate(-1)), items: [{ po_item_slug: linked.po.po_item_slugs[0]!, received_qty: 1000 }] };
        const before = await shipmentOf(linked.shipment.id);

        await expect(incomingService.receive(linked.incoming.slug, request, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH" });

        const shipment = await shipmentOf(linked.shipment.id);
        expect(shipment.arrived_on).toBeNull();
        expect(shipment.revision).toBe(before.revision);
    });

    test("N3: the receive waits for a held shipment lock and then finishes", async () => {
        const linked = await seedLinkedIncoming({ sj_date: jakartaDate(-3) });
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

        const received = await receivePhysical(po, laut, 7920, { over_receipt_reason: "Supplier mengirim lebih" });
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

        await receivePhysical(po, laut, 7300, { over_receipt_reason: "Supplier mengirim lebih" });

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
