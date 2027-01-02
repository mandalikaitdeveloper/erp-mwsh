import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponsePurchaseTrackingListSchema } from "../../../modules/application/purchase/tracking/tracking.schema.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import {
    TRACKING_PERMS,
    TRACKING_READER,
    cleanupTracking,
    day,
    seedItemTrackingPo,
    seedShipment,
    trackingActor,
    type ItemTrackingPoFixture,
} from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.shipment-etas.test.ts
// ETA per shipment in the PO Tracking lists (shipment-eta-list BR1 to BR3, BR6; AC1 to AC5, AC7, AC11, AC12).
const NOW = new Date("2026-07-01T05:00:00.000Z"); // 1 July 2026 in Asia/Jakarta
const LOCAL_ONLY = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.localRead], "local-only");

beforeEach(cleanupTracking);
afterEach(cleanupTracking);

type ListQuery = Parameters<typeof trackingService.list>[0];
const listOf = async (overrides: Partial<ListQuery> = {}, actor = TRACKING_READER) =>
    ResponsePurchaseTrackingListSchema.parse(await trackingService.list({ tab: "active", page: 1, take: 50, ...overrides }, actor, NOW));

const rowOf = async (po: ItemTrackingPoFixture, overrides: Partial<ListQuery> = {}) =>
    (await listOf({ search: po.po_number, ...overrides })).items.find((item) => item.slug === po.po_slug);

const withPoEta = async (po: ItemTrackingPoFixture, eta: string | null) => {
    await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { expected_delivery_date: eta ? day(eta) : null } });
};

/** Entry order is explicit: `minute` fixes `created_at`, whatever the insert order. */
const enteredAt = (minute: number): Date => new Date(Date.UTC(2026, 0, 2, 0, minute));

const etas = (rows: Array<[no: number, eta: string | null, arrived?: string]>) =>
    rows.map(([no, eta, arrived]) => ({ no, eta_date: eta ? day(eta) : null, arrived_on: arrived ? day(arrived) : null }));

describe("shipment ETAs in entry order (BR1, BR2)", () => {
    test("AC1: an arrived SEA shipment and an open AIR shipment, every quantity shipped", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        await withPoEta(po, "2026-07-20");
        await seedShipment(po, { transport_method: "SEA", shipped_on: day("2026-02-01"), eta_date: day("2026-03-14"), arrived_on: day("2026-04-20"), created_at: enteredAt(1), items: [{ index: 0, qty: 6_000 }] });
        await seedShipment(po, { transport_method: "AIR", shipped_on: day("2026-07-01"), eta_date: day("2026-07-16"), created_at: enteredAt(2), items: [{ index: 0, qty: 4_000 }] });

        const found = await rowOf(po);

        expect(found?.shipment_etas).toEqual(etas([[1, "2026-03-14", "2026-04-20"], [2, "2026-07-16"]]));
        expect(found?.shipment_count).toBe(2);
        expect(found?.unshipped_eta).toBeNull();
    });

    test("AC2: shipment 2 keeps number 2 although its ETA is earlier; created_at decides, not the insert order", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        await seedShipment(po, { transport_method: "AIR", shipped_on: day("2026-12-01"), eta_date: day("2026-12-21"), created_at: enteredAt(2), items: [{ index: 0, qty: 10 }] });
        await seedShipment(po, { transport_method: "SEA", shipped_on: day("2026-11-01"), eta_date: day("2027-01-05"), created_at: enteredAt(1), items: [{ index: 0, qty: 10 }] });

        expect((await rowOf(po))?.shipment_etas).toEqual(etas([[1, "2027-01-05"], [2, "2026-12-21"]]));
    });

    test("BR4: eight shipments give the first three and the count of all", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        for (let index = 8; index >= 1; index -= 1) {
            await seedShipment(po, { shipped_on: day("2026-06-01"), eta_date: day(`2026-07-0${index}`), created_at: enteredAt(index), items: [{ index: 0, qty: 10 }] });
        }

        const found = await rowOf(po);

        expect(found?.shipment_etas).toEqual(etas([[1, "2026-07-01"], [2, "2026-07-02"], [3, "2026-07-03"]]));
        expect(found?.shipment_count).toBe(8);
    });

    test("AC7: a Selesai PO with two arrived shipments shows both ETA and arrival dates in Riwayat", async () => {
        const po = await seedItemTrackingPo({ quantities: [100], status: "RECEIVED" });
        await seedShipment(po, { shipped_on: day("2026-01-05"), eta_date: day("2026-02-01"), arrived_on: day("2026-02-03"), created_at: enteredAt(1), items: [{ index: 0, qty: 60 }] });
        await seedShipment(po, { shipped_on: day("2026-03-05"), eta_date: day("2026-04-01"), arrived_on: day("2026-03-30"), created_at: enteredAt(2), items: [{ index: 0, qty: 40 }] });

        const found = await rowOf(po, { tab: "history" });

        expect(found).toMatchObject({ tracking_status: "COMPLETED", unshipped_eta: null, shipment_count: 2 });
        expect(found?.shipment_etas).toEqual(etas([[1, "2026-02-01", "2026-02-03"], [2, "2026-04-01", "2026-03-30"]]));
    });

    test("the detail row carries the same three fields", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        await withPoEta(po, "2026-07-20");
        await seedShipment(po, { shipped_on: day("2026-06-01"), eta_date: day("2026-07-05"), created_at: enteredAt(1), items: [{ index: 0, qty: 10 }] });

        const found = await trackingService.detail(po.po_slug, TRACKING_READER, NOW);

        expect(found.shipment_etas).toEqual(etas([[1, "2026-07-05"]]));
        expect(found.shipment_count).toBe(1);
        expect(found.unshipped_eta).toEqual({ eta_date: day("2026-07-20") });
    });
});

describe("the PO ETA of the quantity not shipped (BR3)", () => {
    test("AC3: 6,000 of 10,000 shipped gives one shipment and the PO ETA", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        await withPoEta(po, "2026-07-20");
        await seedShipment(po, { shipped_on: day("2026-02-01"), eta_date: day("2026-03-14"), created_at: enteredAt(1), items: [{ index: 0, qty: 6_000 }] });

        const found = await rowOf(po);

        expect(found?.shipment_etas).toEqual(etas([[1, "2026-03-14"]]));
        expect(found?.unshipped_eta).toEqual({ eta_date: day("2026-07-20") });
    });

    test("AC4: an Ordered PO without a shipment shows the PO ETA and no shipment; the revised PO ETA wins", async () => {
        const po = await seedItemTrackingPo({ quantities: [10_000] });
        await withPoEta(po, "2026-07-20");

        const first = await rowOf(po);
        expect(first).toMatchObject({ shipment_etas: [], shipment_count: 0, unshipped_eta: { eta_date: day("2026-07-20") } });

        await prisma.purchaseTrackingPoEta.create({
            data: { po_id: po.po_id, initial_eta_date: day("2026-07-20"), eta_date: day("2026-08-10"), version: 1, updated_by: "seed@test.local" },
        });
        expect((await rowOf(po))?.unshipped_eta).toEqual({ eta_date: day("2026-08-10") });
    });

    test("a PO without a PO ETA gives an unshipped entry with a null date; a planned shipment does not count as shipped", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        await withPoEta(po, null);
        await seedShipment(po, { created_at: enteredAt(1), items: [{ index: 0, qty: 100 }] });

        const found = await rowOf(po);

        expect(found?.shipment_etas).toEqual(etas([[1, null]]));
        expect(found?.unshipped_eta).toEqual({ eta_date: null });
    });

    test("AC5: every quantity shipped gives no unshipped entry", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        await withPoEta(po, "2026-07-20");
        await seedShipment(po, { shipped_on: day("2026-06-01"), eta_date: day("2026-07-05"), created_at: enteredAt(1), items: [{ index: 0, qty: 100 }] });

        expect((await rowOf(po))?.unshipped_eta).toBeNull();
    });

    test("a cancelled PO with a quantity not shipped gives no unshipped entry", async () => {
        const po = await seedItemTrackingPo({ quantities: [100], status: "CANCELLED" });
        await withPoEta(po, "2026-07-20");

        expect((await rowOf(po, { tab: "history" }))?.unshipped_eta).toBeNull();
    });
});

describe("what stays (BR6) and the category scope (AB1)", () => {
    /** An import PO whose shipment 2 is overdue by 11 days, and a local PO with a later ETA. */
    const seedOverdue = async () => {
        const late = await seedItemTrackingPo({ quantities: [10_000], category: "IMPORT" });
        await seedShipment(late, { shipped_on: day("2026-05-01"), eta_date: day("2026-06-01"), arrived_on: day("2026-06-02"), created_at: enteredAt(1), items: [{ index: 0, qty: 5_000 }] });
        await seedShipment(late, { shipped_on: day("2026-05-02"), eta_date: day("2026-06-20"), created_at: enteredAt(2), items: [{ index: 0, qty: 5_000 }] });
        const later = await seedItemTrackingPo({ quantities: [100], category: "LOCAL" });
        await withPoEta(later, "2026-08-01");
        return { late, later };
    };

    test("AC11: the cards, the overdue days, the indicators, and the order stay", async () => {
        const { late, later } = await seedOverdue();

        const list = await listOf();

        expect(list.items.map((item) => item.slug)).toEqual([late.po_slug, later.po_slug]);
        expect(list.items[0]).toMatchObject({ overdue_days: 11, latest_eta_date: day("2026-06-20"), indicators: ["OVERDUE", "MISSING_PACKING_LIST"] });
        expect(list.items[1]).toMatchObject({ overdue_days: null, latest_eta_date: day("2026-08-01"), indicators: ["ON_SCHEDULE"] });
        expect(list.summary?.cards).toEqual({ open: 2, waiting_shipment: 0, in_transit: 1, upcoming_eta: 0, overdue: 1, partially_received: 0, completed: 0 });
        expect(list.items[0]?.shipment_etas).toEqual(etas([[1, "2026-06-01", "2026-06-02"], [2, "2026-06-20"]]));
    });

    test("AC12: a reader without the import read gets neither the import row nor its shipments", async () => {
        const { later } = await seedOverdue();

        const list = await listOf({}, LOCAL_ONLY);

        expect(list.items.map((item) => item.slug)).toEqual([later.po_slug]);
        expect(list.items[0]).toMatchObject({ shipment_etas: [], shipment_count: 0 });
        expect(list.total).toBe(1);
        expect(list.summary?.cards).toMatchObject({ open: 1, overdue: 0, in_transit: 0 });
    });
});
