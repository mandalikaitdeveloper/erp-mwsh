import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { seedItemTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { addFgLine, seedMainWarehouses, shipItemPo, type MainWarehouses } from "../qc-item.fixture.js";
import { QC_WAREHOUSE_PREFIX, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupDirectScenario, qtyAt, receiveRequest, seedDirectScenario, tag } from "./incoming.direct.fixture.js";

// S4-2b T11: the destination rules on ITEM rows (the successor of incoming.direct-destination.test.ts).
// Retired with their rule (L234): BE-B-02 "the arrival override and the receive need an active Kertas Tester pair" (5 cases). The
// FG option now keys on the item type and the main FG holder, so the pair no longer decides (BR13, BR28); its cases are AC12 in
// tracking.item-lines.test.ts and the cases below. Kept with their intent: beb-s2 (D14) at Q, AB7 (default destination), AC30 and
// AC31 (destination per item), AB7 (override kinds), and A7 (the one QC Warehouse, BR35).
const WRITER = "item-destination@test.local";

beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

describe("beb-s2: a receive re-checks the QC Warehouse after its lock (D14, BR35, BR44)", () => {
    test("a receive whose QC Warehouse lost the QC_INCOMING role is refused and posts nothing", async () => {
        const s = await seedDirectScenario();
        await prisma.warehouse.update({ where: { id: s.qc.id }, data: { stock_role: "STANDARD" } });

        await expect(incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }]), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "WAREHOUSE_STOCK_ROLE_INVALID" });

        expect(await qtyAt(s.itemIds[0]!, s.qc.id)).toBe(0);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: s.po.po_id } })).toBe(0);
        const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: s.incoming.slug }, select: { status: true } });
        expect(incoming.status).toBe("AWAITING_RECEIPT");
        await prisma.warehouse.update({ where: { id: s.qc.id }, data: { stock_role: "QC_INCOMING" } });
    });

    test("a stored destination that lost its main mark after the arrival is kept (BR44): the receive posts at Q and leaves it", async () => {
        const s = await seedDirectScenario();
        await prisma.warehouse.update({ where: { id: s.w1.id }, data: { main_kind: null } });

        await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }]), SYSTEM_ACTOR);

        expect(await qtyAt(s.itemIds[0]!, s.qc.id, "HOLD")).toBe(60);
        expect(await qtyAt(s.itemIds[0]!, s.qc.id)).toBe(0);
        const item = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming: { slug: s.incoming.slug }, po_item_id: s.poItemIds[0] } });
        expect(item.destination_warehouse_id).toBe(s.w1.id);
    });
});

// ─── Destination rules through the shipment save (shipment-arrival T11, BR12, BR13) ──────────────────────────────────
const seedWarehouseOf = (over: { name: string; type?: Array<"RAW_MATERIAL" | "FINISH_GOODS">; deleted?: boolean }) =>
    prisma.warehouse.create({
        data: {
            slug: `${QC_WAREHOUSE_PREFIX}${tag()}`, name: `${over.name} ${tag()}`, type: over.type ?? ["RAW_MATERIAL"], stock_role: "STANDARD",
            deleted_at: over.deleted ? new Date() : null, updated_by: WRITER,
        },
        select: { id: true, slug: true },
    });

const inTransitSlug = async (): Promise<string> =>
    (await prisma.warehouse.findFirstOrThrow({ where: { stock_role: "IN_TRANSIT" }, select: { slug: true } })).slug;

/** An item PO with an RM item (60) and an FG item (50): both on one shipment save, before any document exists. */
const seedSaveSetup = async () => {
    const warehouses: MainWarehouses = await seedMainWarehouses();
    const po = await seedItemTrackingPo({ quantities: [60] });
    const fgLine = await addFgLine(po, 50);
    return { po, fgLine, warehouses };
};
type SaveSetup = Awaited<ReturnType<typeof seedSaveSetup>>;

const saveWith = (s: SaveSetup, destination: string, fgDestination?: string, rmDestination?: string) =>
    shipItemPo(s.po, {
        destination,
        items: [
            { po_item_slug: s.po.po_item_slugs[0]!, quantity: 60, ...(rmDestination !== undefined && { destination_warehouse_slug: rmDestination }) },
            { po_item_slug: s.fgLine.po_item_slug, quantity: 50, ...(fgDestination !== undefined && { destination_warehouse_slug: fgDestination }) },
        ],
    });
const expectNothingStored = async (s: SaveSetup) => {
    expect(await prisma.qCIncoming.count({ where: { po_id: s.po.po_id } })).toBe(0);
    expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: s.po.po_id } })).toBe(0);
};

describe("AB7: the default destination of a shipment save must be the main RM Warehouse (BR12, BR13)", () => {
    test.each([
        ["the system IN_TRANSIT warehouse", () => inTransitSlug()],
        ["the QC Warehouse", async (s: SaveSetup) => s.warehouses.qc.slug],
        ["an inactive RM warehouse", async () => (await seedWarehouseOf({ name: "AB7 retired RM", deleted: true })).slug],
        ["the main FG warehouse", async (s: SaveSetup) => s.warehouses.f1.slug],
        ["an RM warehouse that is not the main one", async (s: SaveSetup) => s.warehouses.w2.slug],
        ["an unknown slug", async () => "no-such-warehouse"],
    ])("AB7: a destination that is %s answers 422 QC_DESTINATION_NOT_ALLOWED and changes nothing", async (_label, make) => {
        const s = await seedSaveSetup();

        await expect(saveWith(s, await make(s))).rejects.toMatchObject({ statusCode: 422, code: "QC_DESTINATION_NOT_ALLOWED" });

        await expectNothingStored(s);
    });
});

describe("AC30, AC31: the destination of each item through the shipment save (BR12, BR13)", () => {
    test("AC30: W1 for the RM item and F1 for the FG item saves the RM item to W1 and the FG item to F1", async () => {
        const s = await seedSaveSetup();

        const { incoming } = await saveWith(s, s.warehouses.w1.slug, s.warehouses.f1.slug);

        expect(incoming).toMatchObject({ coverage_rule: "DIRECT" });
        const items = await prisma.qCIncomingItem.findMany({ where: { incoming_id: incoming.id }, select: { po_item_id: true, destination_warehouse_id: true, destination_kind: true } });
        expect(items.find((item) => item.po_item_id === s.po.po_item_ids[0])).toMatchObject({ destination_warehouse_id: s.warehouses.w1.id, destination_kind: "RM" });
        expect(items.find((item) => item.po_item_id === s.fgLine.po_item_id)).toMatchObject({ destination_warehouse_id: s.warehouses.f1.id, destination_kind: "FG" });
    });

    test("AC31: the main FG warehouse sent for an RM item answers 422 on that item and creates no incoming", async () => {
        const s = await seedSaveSetup();

        await expect(saveWith(s, s.warehouses.w1.slug, undefined, s.warehouses.f1.slug)).rejects.toMatchObject({ statusCode: 422, code: "QC_DESTINATION_NOT_ALLOWED" });

        await expectNothingStored(s);
    });

    test.each([
        ["the QC Warehouse", async (s: SaveSetup) => s.warehouses.qc.slug],
        ["the system IN_TRANSIT warehouse", () => inTransitSlug()],
        ["an inactive FG warehouse", async () => (await seedWarehouseOf({ name: "AB7 retired FG", type: ["FINISH_GOODS"], deleted: true })).slug],
        ["an FG warehouse that is not the main one", async (s: SaveSetup) => s.warehouses.f2.slug],
        ["an RM warehouse", async (s: SaveSetup) => s.warehouses.w2.slug],
    ])("AB7: an FG item with %s answers 422 QC_DESTINATION_NOT_ALLOWED and creates no incoming", async (_label, make) => {
        const s = await seedSaveSetup();

        await expect(saveWith(s, s.warehouses.w1.slug, await make(s))).rejects.toMatchObject({ statusCode: 422, code: "QC_DESTINATION_NOT_ALLOWED" });

        await expectNothingStored(s);
    });
});

// The rule "several active QC_INCOMING warehouses: the first by name wins" (A7) no longer exists: exactly one QC_INCOMING
// row can exist, live or trashed (BR35, warehouses_one_qc_incoming_key). The tests below prove the replacement rules.
describe("A7: the shipment save stores the one QC_INCOMING warehouse (BR35)", () => {
    test("the incoming stores the one QC Warehouse", async () => {
        const s = await seedSaveSetup();

        const { incoming } = await saveWith(s, s.warehouses.w1.slug);

        const stored = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: incoming.id }, select: { qc_warehouse_id: true } });
        expect(stored.qc_warehouse_id).toBe(s.warehouses.qc.id);
    });

    test("a second QC_INCOMING row, live or trashed, is refused by the unique index", async () => {
        await seedMainWarehouses();

        // An async wrapper: Bun does not run a Prisma query that is only passed to expect (L050).
        const live = async () => { await prisma.warehouse.create({ data: { slug: `${QC_WAREHOUSE_PREFIX}${tag()}`, name: "AAA A7 QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", updated_by: WRITER } }); };
        const trashed = async () => { await prisma.warehouse.create({ data: { slug: `${QC_WAREHOUSE_PREFIX}${tag()}`, name: "0 A7 retired", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", deleted_at: new Date(), updated_by: WRITER } }); };

        await expect(live()).rejects.toMatchObject({ code: "P2002" });
        await expect(trashed()).rejects.toMatchObject({ code: "P2002" });
    });
});
