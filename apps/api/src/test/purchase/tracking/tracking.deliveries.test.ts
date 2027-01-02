import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponsePurchaseTrackingDeliveryListSchema } from "../../../modules/application/purchase/tracking/tracking.schema.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import {
    ALL_CATEGORY_READ,
    TRACKING_PERMS,
    TRACKING_READER,
    cleanupTracking,
    day,
    seedShipment,
    seedItemTrackingPo as seedTrackingPo,
    trackingActor,
} from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.deliveries.test.ts
// Covers AC33, AC44, AB4 and BR25 (termin-tracking S3, GET /deliveries).
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;
const NOW = new Date("2027-04-02T05:00:00.000Z"); // 2027-04-02 in Asia/Jakarta
const LOCAL_READER = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.localRead], "local-reader");

const tokens = { reader: "", noTracking: "", noCategory: "" };
beforeAll(async () => {
    const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", is_system: false, email: "staff@test.local", perms });
    tokens.reader = await token([P.trackingRead, ...ALL_CATEGORY_READ]);
    tokens.noTracking = await token(ALL_CATEGORY_READ);
    tokens.noCategory = await token([P.trackingRead]);
});
beforeEach(cleanupTracking);
afterEach(cleanupTracking);

type Query = Parameters<typeof trackingService.listDeliveries>[0];
const query = (over: Partial<Query> = {}): Query => ({ tab: "in_transit", page: 1, take: 50, ...over });
const itemsOf = async (over: Partial<Query> = {}, actor = TRACKING_READER) => (await trackingService.listDeliveries(query(over), actor, NOW)).items;
const get = (t: string, path = "") => app.request(`${BASE}/deliveries${path}`, { headers: { Authorization: `Bearer ${t}` } });

describe("401 and 403", () => {
    test("401 without a token", async () => {
        expect((await app.request(`${BASE}/deliveries`)).status).toBe(401);
    });

    test("403 without the tracking read key, and 403 without any PO category read key", async () => {
        expect((await get(tokens.noTracking)).status).toBe(403);
        expect((await get(tokens.noCategory)).status).toBe(403);
    });

    test("the static path answers before /:poSlug and the body matches the shared schema; 400 on a bad query", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        await seedShipment(po, { shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 10 }] });

        const response = await get(tokens.reader);

        expect(response.status).toBe(200);
        expect(ResponsePurchaseTrackingDeliveryListSchema.parse((await response.json() as { data: unknown }).data)).toMatchObject({ total: 1, page: 1, take: 50 });
        expect((await get(tokens.reader, "?tab=bogus")).status).toBe(400);
        expect((await get(tokens.reader, "?page=0")).status).toBe(400);
    });
});

describe("rows (BR25: AC33)", () => {
    test("AC33: two shipments of one PO show two rows with ETA, ATA, transit days, and late days", async () => {
        const po = await seedTrackingPo({ quantities: [100, 50], category: "IMPORT" });
        // One arrived 5 days after its ETA; the other is still on the way and 3 days past its ETA.
        const arrived = await seedShipment(po, {
            transport_method: "SEA", reference: "BL-A", shipped_on: day("2027-03-01"), eta_date: day("2027-03-20"), transit_days: 19,
            arrived_on: day("2027-03-25"), items: [{ index: 0, qty: 60 }, { index: 1, qty: 10 }],
        });
        const late = await seedShipment(po, {
            transport_method: "AIR", reference: "AWB-B", shipped_on: day("2027-03-05"), eta_date: day("2027-03-30"), items: [{ index: 0, qty: 40 }],
        });

        const rows = await itemsOf({ tab: "all" });

        expect(rows).toHaveLength(2);
        const byRef = new Map(rows.map((row) => [row.reference, row]));
        expect(byRef.get("BL-A")).toMatchObject({
            slug: arrived.slug, transport_method: "SEA", shipped_on: day("2027-03-01"), eta_date: day("2027-03-20"), transit_days: 19,
            arrived_on: day("2027-03-25"), status: "ARRIVED", late_days: 5, item_count: 2,
            po: { slug: po.po_slug, po_number: po.po_number, category: "IMPORT", status: "ORDERED", supplier: { slug: po.supplier_slug, name: po.supplier_name } },
        });
        expect(byRef.get("AWB-B")).toMatchObject({ slug: late.slug, arrived_on: null, transit_days: null, status: "LATE", late_days: 3, item_count: 1 });
    });

    test("AC44: tab in_transit lists only the shipped shipment without ATA; tab all lists both", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const onTheWay = await seedShipment(po, { shipped_on: day("2027-03-30"), eta_date: day("2027-04-10"), items: [{ index: 0, qty: 10 }] });
        const arrived = await seedShipment(po, { shipped_on: day("2027-03-01"), eta_date: day("2027-03-20"), arrived_on: day("2027-03-18"), items: [{ index: 0, qty: 10 }] });

        const transit = await itemsOf({ tab: "in_transit" });
        const all = await itemsOf({ tab: "all" });

        expect(transit.map((row) => row.slug)).toEqual([onTheWay.slug]);
        expect(all.map((row) => row.slug).sort()).toEqual([arrived.slug, onTheWay.slug].sort());
        expect(transit[0]).toMatchObject({ status: "IN_TRANSIT", late_days: 0 });
        expect(all.find((row) => row.slug === arrived.slug)).toMatchObject({ status: "ARRIVED", late_days: 0 });
    });

    test("the route defaults to tab in_transit", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const onTheWay = await seedShipment(po, { shipped_on: day("2027-03-30"), items: [{ index: 0, qty: 10 }] });
        await seedShipment(po, { shipped_on: day("2027-03-01"), arrived_on: day("2027-03-18"), items: [{ index: 0, qty: 10 }] });

        const body = ResponsePurchaseTrackingDeliveryListSchema.parse((await (await get(tokens.reader)).json() as { data: unknown }).data);

        expect(body.items.map((row) => row.slug)).toEqual([onTheWay.slug]);
    });

    test("status LATE and late_days follow the fixed today; a shipment without a ship date is NOT_SHIPPED", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const onTime = await seedShipment(po, { shipped_on: day("2027-03-30"), eta_date: day("2027-04-02"), items: [{ index: 0, qty: 10 }] });
        const late = await seedShipment(po, { shipped_on: day("2027-03-20"), eta_date: day("2027-03-31"), items: [{ index: 0, qty: 10 }] });
        const noEta = await seedShipment(po, { shipped_on: day("2027-03-20"), items: [{ index: 0, qty: 10 }] });
        const planned = await seedShipment(po, { items: [{ index: 0, qty: 10 }] });

        const all = await itemsOf({ tab: "all" });
        const of = (slug: string) => all.find((row) => row.slug === slug)!;

        expect(of(onTime.slug)).toMatchObject({ status: "IN_TRANSIT", late_days: 0 });
        expect(of(late.slug)).toMatchObject({ status: "LATE", late_days: 2 });
        expect(of(noEta.slug)).toMatchObject({ status: "IN_TRANSIT", late_days: null });
        expect(of(planned.slug)).toMatchObject({ status: "NOT_SHIPPED", late_days: null, shipped_on: null });
        // A planned shipment is not in transit.
        expect((await itemsOf({ tab: "in_transit" })).map((row) => row.slug)).not.toContain(planned.slug);
    });

    test("the PO scope of the tracking detail applies: draft and pending approval POs are out, a received PO is in", async () => {
        for (const status of ["DRAFT", "PENDING_APPROVAL"] as const) {
            const po = await seedTrackingPo({ quantities: [100], status });
            await seedShipment(po, { shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 10 }] });
        }
        const done = await seedTrackingPo({ quantities: [100], status: "RECEIVED" });
        const shipment = await seedShipment(done, { shipped_on: day("2027-03-01"), arrived_on: day("2027-03-10"), items: [{ index: 0, qty: 100 }] });

        const all = await itemsOf({ tab: "all" });

        expect(all.map((row) => row.slug)).toEqual([shipment.slug]);
    });
});

describe("shipment number in the PO (shipment-eta-list BR5: AC10)", () => {
    /** Entry order 1, 2, 3 by `created_at`, inserted in reverse. Shipment 2 is overdue; only shipment 3 is in transit otherwise. */
    const seedThree = async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const at = (minute: number) => new Date(Date.UTC(2027, 0, 2, 0, minute));
        const third = await seedShipment(po, { reference: "BL-THIRD", shipped_on: day("2027-03-30"), eta_date: day("2027-04-20"), created_at: at(3), items: [{ index: 0, qty: 10 }] });
        const second = await seedShipment(po, { reference: "BL-SECOND", shipped_on: day("2027-03-01"), eta_date: day("2027-03-20"), arrived_on: day("2027-03-22"), created_at: at(2), items: [{ index: 0, qty: 10 }] });
        const first = await seedShipment(po, { reference: "BL-FIRST", shipped_on: day("2027-03-01"), eta_date: day("2027-03-15"), arrived_on: day("2027-03-15"), created_at: at(1), items: [{ index: 0, qty: 10 }] });
        return { po, first, second, third };
    };
    const numbers = (rows: Awaited<ReturnType<typeof itemsOf>>) =>
        Object.fromEntries(rows.map((row) => [row.slug, [row.shipment_no, row.shipment_count]]));

    test("tab all gives each shipment its entry number and the count of all shipments of its PO", async () => {
        const { first, second, third } = await seedThree();

        expect(numbers(await itemsOf({ tab: "all" }))).toEqual({ [first.slug]: [1, 3], [second.slug]: [2, 3], [third.slug]: [3, 3] });
    });

    test("tab in_transit with only shipment 3 in transit still says 3 of 3", async () => {
        const { third } = await seedThree();

        expect(numbers(await itemsOf({ tab: "in_transit" }))).toEqual({ [third.slug]: [3, 3] });
    });

    test("a search and a later page keep the number", async () => {
        const { first, second } = await seedThree();

        expect(numbers(await itemsOf({ tab: "all", search: "BL-SECOND" }))).toEqual({ [second.slug]: [2, 3] });
        // Tab all lists the newest first, so the last page holds shipment 1.
        expect(numbers(await itemsOf({ tab: "all", page: 3, take: 1 }))).toEqual({ [first.slug]: [1, 3] });
    });

    test("each PO counts only its own shipments, and the route body keeps both fields", async () => {
        const { po } = await seedThree();
        const other = await seedTrackingPo({ quantities: [100] });
        const only = await seedShipment(other, { shipped_on: day("2027-03-30"), items: [{ index: 0, qty: 10 }] });

        const body = ResponsePurchaseTrackingDeliveryListSchema.parse((await (await get(tokens.reader, "?tab=all")).json() as { data: unknown }).data);

        expect(body.items.find((row) => row.slug === only.slug)).toMatchObject({ shipment_no: 1, shipment_count: 1 });
        expect(body.items.filter((row) => row.po.slug === po.po_slug).map((row) => row.shipment_count)).toEqual([3, 3, 3]);
    });

    test("AC11, AC12: the order stays with an overdue shipment 2, and a hidden category adds no row", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const first = await seedShipment(po, { shipped_on: day("2027-03-01"), eta_date: day("2027-04-20"), created_at: new Date("2027-01-01T00:00:00Z"), items: [{ index: 0, qty: 10 }] });
        const overdue = await seedShipment(po, { shipped_on: day("2027-03-01"), eta_date: day("2027-03-20"), created_at: new Date("2027-02-01T00:00:00Z"), items: [{ index: 0, qty: 10 }] });
        const imported = await seedTrackingPo({ quantities: [100], category: "IMPORT" });
        await seedShipment(imported, { shipped_on: day("2027-03-01"), eta_date: day("2027-03-10"), items: [{ index: 0, qty: 10 }] });

        const rows = await itemsOf({ tab: "in_transit" }, LOCAL_READER);

        expect(rows.map((row) => [row.slug, row.shipment_no, row.shipment_count, row.late_days])).toEqual([
            [overdue.slug, 2, 2, 13],
            [first.slug, 1, 2, 0],
        ]);
    });
});

describe("arrival status (BR34: AC47, AC48)", () => {
    test("AC47: ETA 2027-04-05 with ATA 2027-04-03 is EARLY -2, 2027-04-08 is LATE 3, 2027-04-05 is ON_TIME", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const arrive = (arrived_on: string) => seedShipment(po, {
            shipped_on: day("2027-03-01"), eta_date: day("2027-04-05"), transit_days: 35, arrived_on: day(arrived_on), items: [{ index: 0, qty: 1 }],
        });
        const early = await arrive("2027-04-03");
        const late = await arrive("2027-04-08");
        const onTime = await arrive("2027-04-05");

        const all = await itemsOf({ tab: "all" });
        const of = (slug: string) => all.find((row) => row.slug === slug)!;

        expect(of(early.slug)).toMatchObject({ arrival_deviation_days: -2, arrival_status: "EARLY" });
        expect(of(late.slug)).toMatchObject({ arrival_deviation_days: 3, arrival_status: "LATE" });
        expect(of(onTime.slug)).toMatchObject({ arrival_deviation_days: 0, arrival_status: "ON_TIME" });
    });

    test("AC48: a legacy ETA without transit days counts: ETA 2027-01-11 and ATA 2027-01-10 is EARLY -1", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const legacy = await seedShipment(po, {
            shipped_on: day("2027-01-01"), eta_date: day("2027-01-11"), arrived_on: day("2027-01-10"), items: [{ index: 0, qty: 1 }],
        });

        const [row] = await itemsOf({ tab: "all" });

        expect(row).toMatchObject({ slug: legacy.slug, transit_days: null, arrival_deviation_days: -1, arrival_status: "EARLY" });
    });

    test("without an ATA or without an ETA there is no arrival status", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const onTheWay = await seedShipment(po, { shipped_on: day("2027-03-30"), eta_date: day("2027-04-10"), items: [{ index: 0, qty: 1 }] });
        const noEta = await seedShipment(po, { shipped_on: day("2027-03-01"), arrived_on: day("2027-03-18"), items: [{ index: 0, qty: 1 }] });

        const all = await itemsOf({ tab: "all" });
        const of = (slug: string) => all.find((row) => row.slug === slug)!;

        expect(of(onTheWay.slug)).toMatchObject({ arrival_deviation_days: null, arrival_status: null });
        expect(of(noEta.slug)).toMatchObject({ arrival_deviation_days: null, arrival_status: null });
    });
});

describe("order", () => {
    test("tab in_transit orders by ETA ascending with an empty ETA last", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const none = await seedShipment(po, { shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 1 }] });
        const later = await seedShipment(po, { shipped_on: day("2027-03-01"), eta_date: day("2027-04-20"), items: [{ index: 0, qty: 1 }] });
        const sooner = await seedShipment(po, { shipped_on: day("2027-03-01"), eta_date: day("2027-04-05"), items: [{ index: 0, qty: 1 }] });

        expect((await itemsOf({ tab: "in_transit" })).map((row) => row.slug)).toEqual([sooner.slug, later.slug, none.slug]);
    });

    test("tab all orders by creation time, newest first", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const oldest = await seedShipment(po, { created_at: new Date("2027-01-01T00:00:00Z"), items: [{ index: 0, qty: 1 }] });
        const newest = await seedShipment(po, { created_at: new Date("2027-03-01T00:00:00Z"), items: [{ index: 0, qty: 1 }] });
        const middle = await seedShipment(po, { created_at: new Date("2027-02-01T00:00:00Z"), items: [{ index: 0, qty: 1 }] });

        expect((await itemsOf({ tab: "all" })).map((row) => row.slug)).toEqual([newest.slug, middle.slug, oldest.slug]);
    });
});

describe("search", () => {
    test("search matches the shipment reference and the PO number, case-insensitive; a wildcard matches literally", async () => {
        const first = await seedTrackingPo({ quantities: [100] });
        const second = await seedTrackingPo({ quantities: [100] });
        const a = await seedShipment(first, { reference: "BL-ALPHA-9", shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 1 }] });
        const b = await seedShipment(second, { reference: "AWB-BETA-1", shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 1 }] });

        const third = await seedTrackingPo({ quantities: [100] });
        const lower = await seedShipment(third, { reference: "awb-gamma-2", shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 1 }] });

        expect((await itemsOf({ search: "alpha-9" })).map((row) => row.slug)).toEqual([a.slug]);
        expect((await itemsOf({ search: "ALPHA-9" })).map((row) => row.slug)).toEqual([a.slug]);
        expect((await itemsOf({ search: "AWB-GAMMA" })).map((row) => row.slug)).toEqual([lower.slug]);
        expect((await itemsOf({ search: "awb-gamma" })).map((row) => row.slug)).toEqual([lower.slug]);
        expect((await itemsOf({ search: second.po_number.toLowerCase() })).map((row) => row.slug)).toEqual([b.slug]);
        expect(await itemsOf({ search: "%" })).toHaveLength(0);
        expect(await itemsOf({ search: "tidak-ada" })).toHaveLength(0);
    });
});

describe("scope (AB4) and paging", () => {
    test("AB4: a local-only reader sees no import shipment, a category filter outside the scope is empty, and total excludes it", async () => {
        const local = await seedTrackingPo({ quantities: [100], category: "LOCAL" });
        const imported = await seedTrackingPo({ quantities: [100], category: "IMPORT" });
        const own = await seedShipment(local, { shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 1 }] });
        await seedShipment(imported, { shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 1 }] });

        const scoped = await trackingService.listDeliveries(query(), LOCAL_READER, NOW);
        const outside = await trackingService.listDeliveries(query({ category: "IMPORT" }), LOCAL_READER, NOW);
        const all = await trackingService.listDeliveries(query(), TRACKING_READER, NOW);

        expect(scoped.items.map((row) => row.slug)).toEqual([own.slug]);
        expect(scoped.total).toBe(1);
        expect([outside.items.length, outside.total]).toEqual([0, 0]);
        expect(all.total).toBe(2);
    });

    test("page 2 with take 2 returns the next rows and the full total", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        for (let index = 0; index < 5; index += 1) {
            await seedShipment(po, { shipped_on: day("2027-03-01"), eta_date: day(`2027-04-${String(10 + index).padStart(2, "0")}`), items: [{ index: 0, qty: 1 }] });
        }

        const page = await trackingService.listDeliveries(query({ page: 2, take: 2 }), TRACKING_READER, NOW);

        expect([page.total, page.page, page.take, page.items.map((row) => row.eta_date?.toISOString().slice(0, 10))]).toEqual([5, 2, 2, ["2027-04-12", "2027-04-13"]]);
    });
});
