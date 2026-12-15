import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { seedTrackingPo, seedShipment, day } from "../../purchase/tracking/tracking.fixture.js";
import {
    balanceOf,
    cleanupQcIncoming,
    jakartaDate,
    jakartaPeriod,
    QC_WAREHOUSE_PREFIX,
    seedQcWarehouse,
    saveShipmentDocuments,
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
    saveShipmentDocuments(s.po.po_slug, s.shipment.slug, {
        destination_warehouse_slug: s.gudangRmA.slug,
        sj_number: `SJ-${tag()}`,
        sj_date: jakartaDate(),
        destinations: [{ po_item_slug: s.po.po_item_slugs[1]!, destination_warehouse_slug: s.gudangFgA.slug }],
    });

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
        // A second QC_INCOMING row cannot exist (BR35), so the stored destination of the item points to the one QC Warehouse.
        await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug: s.incoming.slug } }, data: { destination_warehouse_id: s.qcWarehouse.id } });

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

// ─── Destination rules through the shipment save (shipment-arrival T11, plan N4, L234) ────────────────────────────────
// The removed Tandai Tiba tests proved these rules (arrival-document BR12, BR13): AB7 default destination, AC30 and AC31
// destination per item, AB7 override kinds, A7 QC warehouse. The shipment save with documents now carries them.
const SAVE_WRITER = "direct-destination-save@test.local";

const seedWarehouseOf = (over: { name: string; type?: Array<"RAW_MATERIAL" | "FINISH_GOODS">; role?: "STANDARD" | "QC_INCOMING"; deleted?: boolean }) =>
    prisma.warehouse.create({
        data: {
            slug: `${QC_WAREHOUSE_PREFIX}${tag()}`,
            name: `${over.name} ${tag()}`,
            type: over.type ?? ["RAW_MATERIAL"],
            stock_role: over.role ?? "STANDARD",
            deleted_at: over.deleted ? new Date() : null,
            updated_by: SAVE_WRITER,
        },
        select: { id: true, slug: true },
    });

const inTransitSlug = async (): Promise<string> =>
    (await prisma.warehouse.findFirstOrThrow({ where: { stock_role: "IN_TRANSIT" }, select: { slug: true } })).slug;

/** RM-1 (60 kg) and KT-1 (50 pcs, a Kertas Tester) on one shipment without documents; one active QC_INCOMING warehouse exists. */
const seedSaveSetup = async () => {
    const po = await seedTrackingPo({ quantities: [60, 50] });
    await seedKertasTester(po.rm_ids[1]!);
    const qc = await seedQcWarehouse();
    const gudangRmA = await seedWarehouse("Gudang RM A", ["RAW_MATERIAL"]);
    const gudangFgA = await seedWarehouse("Gudang FG A", ["FINISH_GOODS"]);
    const shipment = await seedShipment(po, {
        reference: `SJ-SUP-${tag()}`,
        shipped_on: day("2026-11-10"),
        items: [{ index: 0, qty: 60 }, { index: 1, qty: 50 }],
    });
    return { po, qc, gudangRmA, gudangFgA, shipment };
};
type SaveSetup = Awaited<ReturnType<typeof seedSaveSetup>>;

const saveWith = (s: SaveSetup, destination: string, override?: string) =>
    saveShipmentDocuments(s.po.po_slug, s.shipment.slug, {
        destination_warehouse_slug: destination,
        sj_number: `SJ-${tag()}`,
        sj_date: jakartaDate(),
        ...(override !== undefined && { destinations: [{ po_item_slug: s.po.po_item_slugs[1]!, destination_warehouse_slug: override }] }),
    });
const itemsOf = (poId: string) => prisma.qCIncomingItem.findMany({ where: { incoming: { po_id: poId } }, select: { po_item_id: true, destination_warehouse_id: true, destination_kind: true } });
const expectNoIncoming = async (s: SaveSetup) => {
    expect(await prisma.qCIncoming.count({ where: { po_id: s.po.po_id } })).toBe(0);
    expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: s.shipment.id } })).revision).toBe(1);
};

describe("AB7: the default destination of a shipment save must be an active STANDARD RM warehouse (BR12)", () => {
    test.each([
        ["the system IN_TRANSIT warehouse", () => inTransitSlug()],
        ["a QC_INCOMING warehouse", async () => (await seedQcWarehouse()).slug],
        ["an inactive RM warehouse", async () => (await seedWarehouseOf({ name: "AB7 retired RM", deleted: true })).slug],
        ["an FG warehouse", async () => (await seedWarehouseOf({ name: "AB7 FG", type: ["FINISH_GOODS"] })).slug],
        ["an unknown slug", async () => "no-such-warehouse"],
    ])("AB7: a destination that is %s answers 422 WAREHOUSE_STOCK_ROLE_INVALID and changes nothing", async (_label, make) => {
        const s = await seedSaveSetup();

        await expect(saveWith(s, await make())).rejects.toMatchObject({ statusCode: 422, code: "WAREHOUSE_STOCK_ROLE_INVALID" });

        await expectNoIncoming(s);
    });
});

describe("AC30, AC31: the destination of each item through the shipment save (BR12, BR13)", () => {
    test("AC30: Gudang RM A for RM-1 and Gudang FG A for KT-1 saves RM-1 to Gudang RM A and KT-1 to Gudang FG A", async () => {
        const s = await seedSaveSetup();

        const { arrival } = await saveWith(s, s.gudangRmA.slug, s.gudangFgA.slug);

        const [incoming] = await prisma.qCIncoming.findMany({ where: { po_id: s.po.po_id }, select: { slug: true, coverage_rule: true } });
        expect(incoming).toMatchObject({ slug: arrival.qc_incoming.slug, coverage_rule: "DIRECT" });
        const items = await itemsOf(s.po.po_id);
        expect(items.find((item) => item.po_item_id === s.po.po_item_ids[0])).toMatchObject({ destination_warehouse_id: s.gudangRmA.id, destination_kind: "RM" });
        expect(items.find((item) => item.po_item_id === s.po.po_item_ids[1])).toMatchObject({ destination_warehouse_id: s.gudangFgA.id, destination_kind: "FG" });
    });

    test("AC31: an FG warehouse sent for an item that is not a Kertas Tester answers 422 on that item and creates no incoming", async () => {
        const s = await seedSaveSetup();
        await prisma.rawMaterial.update({ where: { id: s.po.rm_ids[1]! }, data: { paired_fg_id: null } });

        await expect(saveWith(s, s.gudangRmA.slug, s.gudangFgA.slug)).rejects.toMatchObject({ statusCode: 422, code: "QC_DESTINATION_NOT_ALLOWED" });

        await expectNoIncoming(s);
    });

    test.each([
        ["a QC_INCOMING warehouse", async () => (await seedQcWarehouse()).slug],
        ["the system IN_TRANSIT warehouse", () => inTransitSlug()],
        ["an inactive FG warehouse", async () => (await seedWarehouseOf({ name: "AB7 retired FG", type: ["FINISH_GOODS"], deleted: true })).slug],
        ["an RM warehouse", async () => (await seedWarehouseOf({ name: "AB7 RM override" })).slug],
    ])("AB7: a Kertas Tester item with %s answers 422 QC_DESTINATION_NOT_ALLOWED and creates no incoming", async (_label, make) => {
        const s = await seedSaveSetup();

        await expect(saveWith(s, s.gudangRmA.slug, await make())).rejects.toMatchObject({ statusCode: 422, code: "QC_DESTINATION_NOT_ALLOWED" });

        await expectNoIncoming(s);
    });
});

// The rule "several active QC_INCOMING warehouses: the first by name wins" (A7) no longer exists: exactly one QC_INCOMING
// row can exist, live or trashed (BR35, warehouses_one_qc_incoming_key). The tests below prove the replacement rules.
describe("A7: the shipment save stores the one QC_INCOMING warehouse (BR35)", () => {
    test("the incoming stores the one QC Warehouse", async () => {
        const po = await seedTrackingPo({ quantities: [40] });
        const shipment = await seedShipment(po, { reference: `SJ-SUP-${tag()}`, shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 40 }] });
        const destination = await seedWarehouse("Gudang RM A7", ["RAW_MATERIAL"]);
        const qc = await seedQcWarehouse();

        const { arrival } = await saveShipmentDocuments(po.po_slug, shipment.slug, { destination_warehouse_slug: destination.slug, sj_number: `SJ-${tag()}`, sj_date: jakartaDate() });

        const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: arrival.qc_incoming.slug }, select: { qc_warehouse_id: true } });
        expect(incoming.qc_warehouse_id).toBe(qc.id);
    });

    test("a second QC_INCOMING row, live or trashed, is refused by the unique index", async () => {
        await seedQcWarehouse();

        // An async wrapper: Bun does not run a Prisma query that is only passed to expect (L050).
        const live = async () => { await prisma.warehouse.create({ data: { slug: `${QC_WAREHOUSE_PREFIX}${tag()}`, name: "AAA A7 QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", updated_by: SAVE_WRITER } }); };
        const trashed = async () => { await prisma.warehouse.create({ data: { slug: `${QC_WAREHOUSE_PREFIX}${tag()}`, name: "0 A7 retired", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", deleted_at: new Date(), updated_by: SAVE_WRITER } }); };

        await expect(live()).rejects.toMatchObject({ code: "P2002" });
        await expect(trashed()).rejects.toMatchObject({ code: "P2002" });
    });
});
