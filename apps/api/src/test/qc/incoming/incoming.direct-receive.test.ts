import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import prisma from "../../../config/prisma.js";
import { loadSupplierCoverage, type SupplierCoverageRow } from "../../../lib/purchase-coverage/coverage.js";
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

// Part B (BR14–BR16, BR20, S11, D12): a DIRECT incoming posts GOOD on its destination at Terima Fisik.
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

const movementsOf = (entityId: string, locationId: string) =>
    prisma.stockMovement.count({ where: { entity_type: { in: ["RM", "FG"] }, entity_id: entityId, location_id: locationId, stock_condition: "GOOD" } });

const openQtyOf = async (s: Scenario, index: number): Promise<number> => {
    const rows = await loadSupplierCoverage(prisma, [s.po.po_id]);
    const row = rows.find((line: SupplierCoverageRow) => line.po_item_id === s.po.po_item_ids[index]);
    return Number(row?.open_qty ?? -1);
};

describe("AC32: the QC change of the destination (BR14)", () => {
    test("AC32: a QC change of RM-1 to Gudang RM B posts GOOD there and snapshots the destination", async () => {
        const s = await seedDirectScenario();

        const { incoming, replayed } = await incomingService.receive(s.incoming.slug, receiveRequest(s, [
            { index: 0, qty: 60, destination: s.gudangRmB.slug },
            { index: 1, qty: 50 },
        ]), SYSTEM_ACTOR);

        expect(replayed).toBe(false);
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmB.id, "GOOD", jakartaPeriod())).toBe(60);
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBeNull();
        const header = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: s.incoming.slug }, select: { id: true } });
        const item = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming_id: header.id, po_item_id: s.po.po_item_ids[0] } });
        expect(item).toMatchObject({ destination_warehouse_id: s.gudangRmB.id, destination_kind: "RM" });
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming_item_id: item.id } });
        expect(lot.destination_warehouse_id).toBe(s.gudangRmB.id);
        expect(Number(lot.hold_qty)).toBe(60);
        expect(incoming.items?.find((row) => row.po_item_slug === s.po.po_item_slugs[0])?.destination_warehouse)
            .toMatchObject({ slug: s.gudangRmB.slug, kind: "RM" });
    });
});

describe("AC33: receive posts GOOD on the destinations and lowers PO Open (BR15, BR16)", () => {
    test("AC33: RM-1 60 kg and KT-1 50 pcs post GOOD at Gudang RM A and Gudang FG A, no HOLD at QC, PO-B Open RM-1 40 and KT-1 0", async () => {
        const s = await seedDirectScenario();

        const { incoming } = await incomingService.receive(s.incoming.slug, receiveRequest(s, [
            { index: 0, qty: 60 },
            { index: 1, qty: 50 },
        ]), SYSTEM_ACTOR);

        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(60);
        expect(await fgBalance(s.ktFgId, s.gudangFgA.id)).toBe(50);
        expect(await balanceOf(s.po.rm_ids[0]!, s.qcWarehouse.id, "HOLD", jakartaPeriod())).toBeNull();
        expect(await balanceOf(s.po.rm_ids[1]!, s.qcWarehouse.id, "HOLD", jakartaPeriod())).toBeNull();
        expect(await openQtyOf(s, 0)).toBe(40);
        expect(await openQtyOf(s, 1)).toBe(0);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: s.po.po_id }, select: { status: true } });
        expect(po.status).toBe("PARTIALLY_RECEIVED");
        expect(incoming.status).toBe("QUANTITY_CHECK");
    });
});

describe("AB8: double posting (S11, D12)", () => {
    test("AB8: the same receive sent twice posts one GOOD quantity per item and the replay returns the first result", async () => {
        const s = await seedDirectScenario();
        const body = receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]);

        const first = await incomingService.receive(s.incoming.slug, body, SYSTEM_ACTOR);
        const second = await incomingService.receive(s.incoming.slug, body, SYSTEM_ACTOR);

        expect(first.replayed).toBe(false);
        expect(second.replayed).toBe(true);
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(60);
        expect(await fgBalance(s.ktFgId, s.gudangFgA.id)).toBe(50);
        expect(await movementsOf(s.po.rm_ids[0]!, s.gudangRmA.id)).toBe(1);
        expect(await movementsOf(s.ktFgId, s.gudangFgA.id)).toBe(1);
    });

    test("AB8: two parallel identical receives post one GOOD quantity per item", async () => {
        const s = await seedDirectScenario();
        const body = receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]);

        const settled = await Promise.allSettled([
            incomingService.receive(s.incoming.slug, body, SYSTEM_ACTOR),
            incomingService.receive(s.incoming.slug, body, SYSTEM_ACTOR),
        ]);

        expect(settled.some((row) => row.status === "fulfilled" && row.value.replayed === false)).toBe(true);
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(60);
        expect(await fgBalance(s.ktFgId, s.gudangFgA.id)).toBe(50);
        expect(await movementsOf(s.po.rm_ids[0]!, s.gudangRmA.id)).toBe(1);
        expect(await movementsOf(s.ktFgId, s.gudangFgA.id)).toBe(1);
    });

    test("S11: the same key with another destination answers 409 and posts nothing more", async () => {
        const s = await seedDirectScenario();
        const key = crypto.randomUUID();
        await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }], key), SYSTEM_ACTOR);

        const other = receiveRequest(s, [{ index: 0, qty: 60, destination: s.gudangRmB.slug }, { index: 1, qty: 50 }], key);
        await expect(incomingService.receive(s.incoming.slug, other, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409 });
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmB.id, "GOOD", jakartaPeriod())).toBeNull();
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
        expect(await fgBalance(s.ktFgId, s.gudangFgA.id)).toBe(0);
    });

    test("AC4 (remove-qc-handover): a Kertas Tester whose FG pair was removed is refused at Terima Fisik and posts nothing", async () => {
        const s = await seedDirectScenario();
        await prisma.rawMaterial.update({ where: { id: s.po.rm_ids[1]! }, data: { paired_fg_id: null } });

        await expect(incomingService.receive(s.incoming.slug, receiveRequest(s, [
            { index: 0, qty: 60 },
            { index: 1, qty: 50 },
        ]), SYSTEM_ACTOR)).rejects.toMatchObject({ message: "Gudang FG hanya untuk RM Kertas Tester dengan FG pasangan aktif" });
        expect(await fgBalance(s.ktFgId, s.gudangFgA.id)).toBe(0);
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBeNull();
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
        // 1000 kg exceeds the PO remainder; the refusal comes after the ATA write.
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
