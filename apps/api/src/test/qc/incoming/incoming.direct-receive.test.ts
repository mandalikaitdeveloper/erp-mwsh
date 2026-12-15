import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { setMainWarehouse } from "../../fixtures/main-warehouse.js";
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
import { jakartaDate, SYSTEM_ACTOR } from "./incoming.fixture.js";

// Part B (BR14–BR16, S11, D12) on ITEM rows (S4-2b T11): `Terima Fisik` posts GOOD at the QC Warehouse Q in the item ledger, not
// at the destination (BR14). The old DIRECT assertion "GOOD at the destination" is the Q assertion of BR14 (flow.md → Main path
// (S4-2)); the destination stays the target of `Penyerahan` (T16). Scenario (`incoming.direct.fixture.ts`): an RM item (100
// ordered, 60 shipped to the main RM Warehouse W1) and an FG item (50 ordered and shipped to the main FG Warehouse F1).
// Cases retired with their rule (L234): BR20 "an old COUNT incoming posts HOLD at QC" and BR15 "Kertas Tester to an FG warehouse"
// (QC_FG_QTY_NOT_WHOLE) and AC4 remove-qc-handover "FG pair removed". An item row posts GOOD at Q for every coverage rule (BR14),
// the whole-quantity rule keys on the item type (BR15: QC_ITEM_UNIT_QTY_INVALID, incoming.item-receive.test.ts), and the Kertas Tester
// pair serves old rows only (BR28).

beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

describe("AC32: the QC change of the destination (BR13, BR14, BR44)", () => {
    test("AC32: a QC change to the new main RM Warehouse snapshots it on the item and lot, and GOOD posts at Q", async () => {
        const s = await seedDirectScenario();
        // The main RM mark moves to W2 after the save: the stored destination stays W1 (BR44) until the QC change names W2.
        await setMainWarehouse("RAW_MATERIAL", s.w2.id);

        const { incoming, replayed } = await incomingService.receive(s.incoming.slug, receiveRequest(s, [
            { index: 0, qty: 60, destination: s.w2.slug },
            { index: 1, qty: 50 },
        ]), SYSTEM_ACTOR);

        expect(replayed).toBe(false);
        expect(await qtyAt(s.itemIds[0]!, s.qc.id)).toBe(60);
        expect(await qtyAt(s.itemIds[0]!, s.w2.id)).toBe(0);
        expect(await qtyAt(s.itemIds[0]!, s.w1.id)).toBe(0);
        const header = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: s.incoming.slug }, select: { id: true } });
        const item = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming_id: header.id, po_item_id: s.poItemIds[0] } });
        expect(item).toMatchObject({ destination_warehouse_id: s.w2.id, destination_kind: "RM" });
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming_item_id: item.id } });
        expect(lot.destination_warehouse_id).toBe(s.w2.id);
        expect(Number(lot.hold_qty)).toBe(60);
        expect(incoming.items?.find((row) => row.po_item_slug === s.poItemSlugs[0])?.destination_warehouse)
            .toMatchObject({ slug: s.w2.slug, kind: "RM" });
    });
});

describe("AC33: receive posts GOOD at Q and lowers PO Open (BR14, BR16)", () => {
    test("AC33: RM item 60 and FG item 50 post GOOD at Q, none at W1 or F1, no HOLD, PO Open RM 40 and FG 0", async () => {
        const s = await seedDirectScenario();

        const { incoming } = await incomingService.receive(s.incoming.slug, receiveRequest(s, [
            { index: 0, qty: 60 },
            { index: 1, qty: 50 },
        ]), SYSTEM_ACTOR);

        expect(await qtyAt(s.itemIds[0]!, s.qc.id)).toBe(60);
        expect(await qtyAt(s.itemIds[1]!, s.qc.id)).toBe(50);
        expect(await qtyAt(s.itemIds[0]!, s.w1.id)).toBe(0);
        expect(await qtyAt(s.itemIds[1]!, s.f1.id)).toBe(0);
        expect(await qtyAt(s.itemIds[0]!, s.qc.id, "HOLD")).toBe(0);
        expect(await qtyAt(s.itemIds[1]!, s.qc.id, "HOLD")).toBe(0);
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
        expect(await qtyAt(s.itemIds[0]!, s.qc.id)).toBe(60);
        expect(await qtyAt(s.itemIds[1]!, s.qc.id)).toBe(50);
        expect(await movementsOf(s.itemIds[0]!, s.qc.id)).toBe(1);
        expect(await movementsOf(s.itemIds[1]!, s.qc.id)).toBe(1);
    });

    test("AB8: two parallel identical receives post one GOOD quantity per item", async () => {
        const s = await seedDirectScenario();
        const body = receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]);

        const settled = await Promise.allSettled([
            incomingService.receive(s.incoming.slug, body, SYSTEM_ACTOR),
            incomingService.receive(s.incoming.slug, body, SYSTEM_ACTOR),
        ]);

        expect(settled.some((row) => row.status === "fulfilled" && row.value.replayed === false)).toBe(true);
        expect(await qtyAt(s.itemIds[0]!, s.qc.id)).toBe(60);
        expect(await qtyAt(s.itemIds[1]!, s.qc.id)).toBe(50);
        expect(await movementsOf(s.itemIds[0]!, s.qc.id)).toBe(1);
        expect(await movementsOf(s.itemIds[1]!, s.qc.id)).toBe(1);
    });

    test("S11: the same key with another destination answers 409 and posts nothing more", async () => {
        const s = await seedDirectScenario();
        const key = crypto.randomUUID();
        await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }], key), SYSTEM_ACTOR);
        await setMainWarehouse("RAW_MATERIAL", s.w2.id);

        const other = receiveRequest(s, [{ index: 0, qty: 60, destination: s.w2.slug }, { index: 1, qty: 50 }], key);
        await expect(incomingService.receive(s.incoming.slug, other, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409 });
        expect(await movementsOf(s.itemIds[0]!, s.qc.id)).toBe(1);
        expect(await qtyAt(s.itemIds[0]!, s.w2.id)).toBe(0);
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
