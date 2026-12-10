import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { arriveShipment } from "../../../modules/application/purchase/tracking/tracking.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { seedTrackingPo, seedShipment, day } from "../../purchase/tracking/tracking.fixture.js";
import {
    balanceOf,
    arrivalFiles,
    cleanupQcIncoming,
    jakartaDate,
    jakartaPeriod,
    seedQcWarehouse,
    SYSTEM_ACTOR,
} from "./incoming.fixture.js";
import { receiveRequest, seedDirectScenario, seedKertasTester, seedWarehouse, tag } from "./incoming.direct.fixture.js";

// BE-B-02 (BR13, "active paired FG") and beb-s2 (D14): the Kertas Tester pair must be active at the arrival override and
// at the receive, and a DIRECT receive re-checks the destination role and kind after its lock (BR14, S10, D14).

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

/** A PO with RM-1 (100 kg) and KT-1 (50 pcs) and a shipment; the Kertas Tester FG has the given status or deletion. */
const seedArrivalSetup = async (fg: { status?: "DISCONTINUE" | "PENDING"; deleted?: boolean } = {}) => {
    const po = await seedTrackingPo({ quantities: [100, 50] });
    const ktFgId = await seedKertasTester(po.rm_ids[1]!);
    if (fg.status !== undefined) await prisma.finishGood.update({ where: { id: ktFgId }, data: { status: fg.status } });
    if (fg.deleted) await prisma.finishGood.update({ where: { id: ktFgId }, data: { deleted_at: new Date() } });
    await seedQcWarehouse();
    const gudangRmA = await seedWarehouse("Gudang RM A", ["RAW_MATERIAL"]);
    const gudangFgA = await seedWarehouse("Gudang FG A", ["FINISH_GOODS"]);
    const shipment = await seedShipment(po, {
        reference: `SJ-SUP-${tag()}`,
        shipped_on: day("2026-11-10"),
        items: [{ index: 0, qty: 60 }, { index: 1, qty: 50 }],
    });
    return { po, shipment, gudangRmA, gudangFgA };
};

const arriveWithKtOverride = (s: Awaited<ReturnType<typeof seedArrivalSetup>>) =>
    arriveShipment(s.po.po_slug, s.shipment.slug, {
        idempotency_key: crypto.randomUUID(),
        expected_revision: 1,
        arrived_on: jakartaDate(),
        destination_warehouse_slug: s.gudangRmA.slug,
        sj_number: `SJ-${tag()}`,
        sj_date: jakartaDate(),
        items: [{ po_item_slug: s.po.po_item_slugs[1]!, destination_warehouse_slug: s.gudangFgA.slug }],
    }, SYSTEM_ACTOR, arrivalFiles());

describe("BE-B-02: the arrival override needs an active Kertas Tester pair (BR13)", () => {
    test("BE-B-02: an arrival override to FG is refused on the item when the pair FG is DISCONTINUE", async () => {
        const s = await seedArrivalSetup({ status: "DISCONTINUE" });

        await expect(arriveWithKtOverride(s)).rejects.toMatchObject({ statusCode: 422, code: "QC_DESTINATION_NOT_ALLOWED" });
    });

    test("BE-B-02: an arrival override to FG is refused on the item when the pair FG is PENDING", async () => {
        const s = await seedArrivalSetup({ status: "PENDING" });

        await expect(arriveWithKtOverride(s)).rejects.toMatchObject({ statusCode: 422, code: "QC_DESTINATION_NOT_ALLOWED" });
    });

    test("BE-B-02: an arrival override to FG is refused on the item when the pair FG is deleted", async () => {
        const s = await seedArrivalSetup({ deleted: true });

        await expect(arriveWithKtOverride(s)).rejects.toMatchObject({ statusCode: 422, code: "QC_DESTINATION_NOT_ALLOWED" });
    });
});

describe("BE-B-02: the receive needs an active Kertas Tester pair (BR13)", () => {
    test("BE-B-02: a receive of the Kertas Tester row to FG is refused when the pair FG is DISCONTINUE, and posts nothing", async () => {
        const s = await seedDirectScenario();
        await prisma.finishGood.update({ where: { id: s.ktFgId }, data: { status: "DISCONTINUE" } });

        await expect(incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 1, qty: 50 }]), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "QC_DESTINATION_NOT_ALLOWED" });
        expect(await balanceOf(s.po.rm_ids[1]!, s.gudangFgA.id, "GOOD", jakartaPeriod())).toBeNull();
    });

    test("BE-B-02: a receive of the Kertas Tester row to FG is refused when the pair FG is deleted", async () => {
        const s = await seedDirectScenario();
        await prisma.finishGood.update({ where: { id: s.ktFgId }, data: { deleted_at: new Date() } });

        await expect(incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 1, qty: 50 }]), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "QC_DESTINATION_NOT_ALLOWED" });
    });
});

describe("beb-s2: a DIRECT receive re-checks the destination after its lock (D14)", () => {
    test("beb-s2: a receive whose stored destination became QC_INCOMING after the arrival is refused and posts nothing", async () => {
        const s = await seedDirectScenario();
        await prisma.warehouse.update({ where: { id: s.gudangRmA.id }, data: { stock_role: "QC_INCOMING" } });

        await expect(incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }]), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "WAREHOUSE_STOCK_ROLE_INVALID" });
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBeNull();
        expect(await prisma.purchaseReceipt.count({ where: { po_id: s.po.po_id } })).toBe(0);
        const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: s.incoming.slug }, select: { status: true } });
        expect(incoming.status).toBe("AWAITING_RECEIPT");
    });

    test("beb-s2: a receive whose stored destination was deleted after the arrival is refused and posts nothing", async () => {
        const s = await seedDirectScenario();
        await prisma.warehouse.update({ where: { id: s.gudangRmA.id }, data: { deleted_at: new Date() } });

        await expect(incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }]), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "WAREHOUSE_STOCK_ROLE_INVALID" });
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBeNull();
    });

    test("beb-s2: a receive whose stored RM destination became FG-only after the arrival is refused, not posted as FG", async () => {
        const s = await seedDirectScenario();
        await prisma.warehouse.update({ where: { id: s.gudangRmA.id }, data: { type: ["FINISH_GOODS"] } });

        await expect(incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }]), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "WAREHOUSE_STOCK_ROLE_INVALID" });
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBeNull();
    });
});
