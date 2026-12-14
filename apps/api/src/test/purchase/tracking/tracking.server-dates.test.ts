import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import type {
    RequestPurchaseTrackingProductionDTO,
    RequestPurchaseTrackingShipmentCreateDTO,
    RequestPurchaseTrackingShipmentUpdateDTO,
} from "../../../modules/application/purchase/tracking/tracking.schema.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { TRACKING_READER, TRACKING_WRITER, cleanupTracking, day, seedItemTrackingPo, seedProduction, seedShipment, seedTrackingPo as seedOldRowPo, type TrackingPoCommon as TrackingPoFixture } from "./tracking.fixture.js";
import { cleanupShipping, createShipmentDoc, updateShipmentDoc } from "./tracking.shipping.fixture.js";

// Two PO flavors (S4-1 T13): the production writes and the Delivery list use item POs (BR3 hides an old-row PO from them); the
// shipment save of the old QC flow is the only shipment path in S4-1 (BR22 refuses an item PO), so a `describe` of shipment saves
// sets the old-row flavor in its own `beforeEach`.
let seedFlavor: "item" | "old" = "item";
const seedTrackingPo = (input: Parameters<typeof seedOldRowPo>[0]): Promise<TrackingPoFixture> => (seedFlavor === "item" ? seedItemTrackingPo(input) : seedOldRowPo(input));
beforeEach(() => { seedFlavor = "item"; });
const oldRowShipments = () => beforeEach(() => { seedFlavor = "old"; });

// bun test --serial src/test/purchase/tracking/tracking.server-dates.test.ts
// Covers AC50–AC53 and BR35 (termin-tracking S3 amendment B): the system sets the production start, the ATA, and the ship date.
// Every "today" is jakartaDay(now); the service takes `now` from the caller and the tests freeze it.
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;
const WRITER = TRACKING_WRITER;
/** 12:00 in Asia/Jakarta of the given day. */
const at = (date: string): Date => new Date(`${date}T05:00:00.000Z`);
const text = (value: Date | null | undefined) => value?.toISOString().slice(0, 10) ?? null;

const tokens = { writer: "" };
beforeAll(async () => {
    tokens.writer = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", is_system: false, email: "staff@test.local",
        perms: [P.trackingRead, P.trackingWrite, P.importRead, P.localRead, P.fragranceRead],
    });
});
beforeEach(cleanupTracking);
afterEach(cleanupTracking);
afterEach(cleanupShipping);

const key = (): string => crypto.randomUUID();
const production = (over: Partial<RequestPurchaseTrackingProductionDTO> = {}): RequestPurchaseTrackingProductionDTO => ({
    idempotency_key: key(), expected_revision: 0, stage: "IN_PRODUCTION", ...over,
});
const createBody = (po: TrackingPoFixture, over: Partial<RequestPurchaseTrackingShipmentCreateDTO> = {}): RequestPurchaseTrackingShipmentCreateDTO => ({
    idempotency_key: key(), transport_method: "SEA", items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 60 }], ...over,
});
const update = (revision: number, over: Partial<RequestPurchaseTrackingShipmentUpdateDTO> = {}): RequestPurchaseTrackingShipmentUpdateDTO => ({
    idempotency_key: key(), expected_revision: revision, ...over,
});
const stored = (poId: string) => prisma.purchaseTrackingProduction.findFirstOrThrow({ where: { po_id: poId } });
const changeCount = (poId: string) => prisma.purchaseTrackingChange.count({ where: { po_id: poId } });
const setProduction = (po: TrackingPoFixture, body: RequestPurchaseTrackingProductionDTO, now: Date) =>
    trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, body, WRITER, now);
/** An item auto-started by a payment on 2027-03-05 with 30 days (ETA 2027-04-04). */
const seedStarted = async () => {
    const po = await seedTrackingPo({ quantities: [100] });
    await seedProduction(po, 0, {
        planned_start_date: day("2027-03-05"), actual_start_date: day("2027-03-05"), planned_finish_date: day("2027-04-04"), production_days: 30,
    });
    return po;
};

describe("production start (BR35: AC50)", () => {
    test("AC50: the first save with 30 days on 2027-03-10 sets the start and the actual start to that day and the ETA to 2027-04-09", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const { production: result } = await setProduction(po, production({ production_days: 30 }), at("2027-03-10"));

        expect(result).toMatchObject({ production_days: 30, planned_start_date: day("2027-03-10"), actual_start_date: day("2027-03-10"), planned_finish_date: day("2027-04-09") });
        expect(result.actual_finish_date).toBeNull();
    });

    test("today is the Jakarta day: 2027-03-01T17:30Z is 2027-03-02 in WIB", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const { production: result } = await setProduction(po, production({ production_days: 30 }), new Date("2027-03-01T17:30:00.000Z"));

        expect(result).toMatchObject({ planned_start_date: day("2027-03-02"), actual_start_date: day("2027-03-02"), planned_finish_date: day("2027-04-01") });
    });

    test("a save without days sets no start", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const { production: result } = await setProduction(po, production(), at("2027-03-10"));

        expect(result).toMatchObject({ planned_start_date: null, actual_start_date: null, planned_finish_date: null });
    });

    test("a stored start stays when the days change later (the start is set once)", async () => {
        const po = await seedStarted();

        const { production: result } = await setProduction(po, production({ expected_revision: 1, production_days: 45 }), at("2027-03-10"));

        expect(result).toMatchObject({ planned_start_date: day("2027-03-05"), actual_start_date: day("2027-03-05"), planned_finish_date: day("2027-04-19") });
    });

    test("a row with a start and an empty actual start takes the start as the actual start", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        await seedProduction(po, 0, { planned_start_date: day("2027-03-05"), planned_finish_date: day("2027-04-04"), production_days: 30 });

        const { production: result } = await setProduction(po, production({ expected_revision: 1, production_days: 30, blocker_note: "Tunda" }), at("2027-03-10"));

        expect(result.actual_start_date).toEqual(day("2027-03-05"));
    });
});

describe("Tandai Selesai and Batalkan Selesai (BR35: AC51, A21, A22)", () => {
    test("AC51: finished true on 2027-04-07 sets the ATA, the stage READY_TO_SHIP, and the list shows LATE 3", async () => {
        const po = await seedStarted();

        const { production: result } = await setProduction(po, production({ expected_revision: 1, production_days: 30, finished: true }), at("2027-04-07"));

        expect(result).toMatchObject({ actual_finish_date: day("2027-04-07"), stage: "READY_TO_SHIP", revision: 2 });
        const list = await trackingService.listProductionItems({ page: 1, take: 50 }, TRACKING_READER, at("2027-04-07"));
        expect(list.items[0]).toMatchObject({ finish_deviation_days: 3, finish_status: "LATE", timeline_status: "FINISHED" });
    });

    test("finished true takes the Jakarta day: 2027-04-06T18:00Z is 2027-04-07 in WIB", async () => {
        const po = await seedStarted();

        const { production: result } = await setProduction(po, production({ expected_revision: 1, production_days: 30, finished: true }), new Date("2027-04-06T18:00:00.000Z"));

        expect(result.actual_finish_date).toEqual(day("2027-04-07"));
    });

    test("A21: finished false clears the ATA and sets the stage back to IN_PRODUCTION; an absent finished keeps the ATA", async () => {
        const po = await seedStarted();
        await setProduction(po, production({ expected_revision: 1, production_days: 30, finished: true }), at("2027-04-07"));

        const kept = await setProduction(po, production({ expected_revision: 2, stage: "READY_TO_SHIP", production_days: 30, blocker_note: "Catatan" }), at("2027-04-07"));
        expect(kept.production.actual_finish_date).toEqual(day("2027-04-07"));

        // The body stage is READY_TO_SHIP, yet the undo moves the stage back (A21).
        const undone = await setProduction(po, production({ expected_revision: 3, stage: "READY_TO_SHIP", production_days: 30, finished: false }), at("2027-04-07"));
        expect(undone.production).toMatchObject({ actual_finish_date: null, stage: "IN_PRODUCTION", revision: 4 });
        expect(await stored(po.po_id)).toMatchObject({ actual_finish_date: null, stage: "IN_PRODUCTION" });
    });

    test("finished true on a finished row keeps the first ATA and writes nothing", async () => {
        const po = await seedStarted();
        await setProduction(po, production({ expected_revision: 1, production_days: 30, finished: true }), at("2027-04-07"));

        const again = await setProduction(po, production({ expected_revision: 2, stage: "READY_TO_SHIP", production_days: 30, finished: true }), at("2027-04-09"));

        expect(again.production).toMatchObject({ actual_finish_date: day("2027-04-07"), revision: 2 });
        expect(await changeCount(po.po_id)).toBe(1);
    });

    test("today before the start answers 422 at finished and stores nothing", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        await seedProduction(po, 0, { planned_start_date: day("2027-05-01"), actual_start_date: day("2027-05-01"), planned_finish_date: day("2027-05-31"), production_days: 30 });

        await expect(setProduction(po, production({ expected_revision: 1, production_days: 30, finished: true }), at("2027-04-07")))
            .rejects.toMatchObject({ statusCode: 422, details: [expect.objectContaining({ path: ["finished"] })] });

        expect(await stored(po.po_id)).toMatchObject({ revision: 1, actual_finish_date: null });
        expect(await changeCount(po.po_id)).toBe(0);
    });

    test("replay: the same key and body return the first result; the same key with another finished answers 409", async () => {
        const po = await seedStarted();
        const body = production({ expected_revision: 1, production_days: 30, finished: true });
        const first = await setProduction(po, body, at("2027-04-07"));

        const replay = await setProduction(po, body, at("2027-04-08"));
        await expect(setProduction(po, { ...body, finished: false }, at("2027-04-08"))).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(replay).toEqual({ production: first.production, replayed: true });
        expect(await changeCount(po.po_id)).toBe(1);
    });
});

describe("shipment ship date (BR35: AC53)", () => {
    oldRowShipments();
    test("AC53: a shipment added on 2027-03-01 with 35 days has ship date 2027-03-01 and ETA 2027-04-05; editing the days later keeps the ship date", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const { shipment } = await createShipmentDoc(po.po_slug, createBody(po, { transit_days: 35 }), WRITER, at("2027-03-01"));
        expect(shipment).toMatchObject({ shipped_on: day("2027-03-01"), eta_date: day("2027-04-05"), transit_days: 35, is_shipped: true });

        const edited = await updateShipmentDoc(po.po_slug, shipment.slug, update(1, { transit_days: 10, note: "Rute lebih cepat" }), WRITER, at("2027-03-10"));

        expect(edited.shipment).toMatchObject({ shipped_on: day("2027-03-01"), eta_date: day("2027-03-11"), transit_days: 10 });
    });

    test("the ship date is the Jakarta day: 2027-03-01T17:30Z is 2027-03-02 in WIB", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const { shipment } = await createShipmentDoc(po.po_slug, createBody(po, { transit_days: 35 }), WRITER, new Date("2027-03-01T17:30:00.000Z"));

        expect(shipment).toMatchObject({ shipped_on: day("2027-03-02"), eta_date: day("2027-04-06") });
    });

    test("a shipment without days is shipped today with an empty ETA", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const { shipment } = await createShipmentDoc(po.po_slug, createBody(po), WRITER, at("2027-03-01"));

        expect(shipment).toMatchObject({ shipped_on: day("2027-03-01"), eta_date: null, transit_days: null });
    });

    test("a legacy planned shipment keeps an empty ship date, and days stay refused (422 at transit_days)", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const planned = await seedShipment(po, { items: [{ index: 0, qty: 10 }] });

        await expect(updateShipmentDoc(po.po_slug, planned.slug, update(1, { transit_days: 10 }), WRITER, at("2027-03-01")))
            .rejects.toMatchObject({ statusCode: 422, details: [expect.objectContaining({ path: ["transit_days"] })] });
    });
});

describe("removed date fields answer 422 (BR35: AC52)", () => {
    const send = (method: "PUT" | "POST" | "PATCH", path: string, payload: Record<string, unknown>) => {
        const headers = { Authorization: `Bearer ${tokens.writer}` };
        if (method === "PUT") return app.request(`${BASE}${path}`, { method, headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(payload) });
        const data = new FormData();
        data.set("payload", JSON.stringify(payload));
        return app.request(`${BASE}${path}`, { method, headers, body: data });
    };

    test.each([
        ["planned_start_date", "2027-03-05"],
        ["actual_start_date", "2027-03-05"],
        ["actual_finish_date", "2027-04-07"],
        ["planned_finish_date", "2027-04-04"],
    ])("AC52: a production request with %s answers 422 and stores nothing", async (field, value) => {
        const po = await seedTrackingPo({ quantities: [100] });

        const response = await send("PUT", `/${po.po_slug}/items/${po.po_item_slugs[0]}/production`, { ...production({ production_days: 30 }), [field]: value });

        expect(response.status).toBe(422);
        expect(await prisma.purchaseTrackingProduction.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(await changeCount(po.po_id)).toBe(0);
    });

    test("AC52: a shipment create and update with shipped_on answer 422 and store nothing", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { shipped_on: day("2027-01-01"), items: [{ index: 0, qty: 10 }] });

        const created = await send("POST", `/${po.po_slug}/shipments`, { ...createBody(po, { transit_days: 10 }), shipped_on: "2027-03-01" });
        const updated = await send("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, { ...update(1, { note: "x" }), shipped_on: "2027-03-02" });

        expect([created.status, updated.status]).toEqual([422, 422]);
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(1);
        expect(text((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).shipped_on)).toBe("2027-01-01");
        expect(await changeCount(po.po_id)).toBe(0);
    });
});
