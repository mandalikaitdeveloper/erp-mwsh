import { afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import {
    PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD,
    PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD,
    PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { QC_ARRIVAL_MAX_TOTAL_BYTES } from "@erp/shared/qc/incoming/incoming.schema";
import app from "../../../app.js";
import * as s3Lib from "../../../lib/s3.js";
import type { ArrivalFilesInput } from "../../../modules/application/qc/incoming/internal/incoming-arrival-files.shared.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponsePurchaseTrackingArrivalSchema } from "../../../modules/application/purchase/tracking/tracking.schema.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";
import { arrivalFiles, jakartaDate, pdfFile } from "../../qc/incoming/incoming.fixture.js";
import { cleanupTracking, day, seedShipment, seedTrackingPo, trackingActor, type TrackingPoFixture } from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.arrival.test.ts
// Tandai Tiba (receipt flow T4): AC1–AC3, AC6, AC14, AC18, AB1, AB2, T08 idempotency, 401 and 403.
// The QC cancel race (T07) and the old create path (AB5) live in src/test/qc/incoming/incoming.arrival.test.ts.
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;
const QC_WAREHOUSE_PREFIX = "trk-arr-wh-";
const FG_PREFIX = "trk-arr-fg-";
const ARRIVER = trackingActor([P.trackingRead, P.trackingWrite, P.localRead, P.localReceive, PERMISSIONS.qc.incomingCreate], "arriver");
const OTHER_ARRIVER = trackingActor([P.trackingRead, P.trackingWrite, P.localRead, P.localReceive, PERMISSIONS.qc.incomingCreate], "other-arriver");

const tokens = { arriver: "", noWrite: "", noReceive: "", noQcCreate: "", noCategory: "", none: "" };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

beforeAll(async () => {
    tokens.arriver = await token([P.trackingRead, P.trackingWrite, P.localRead, P.localReceive, PERMISSIONS.qc.incomingCreate]);
    tokens.noWrite = await token([P.trackingRead, P.localRead, P.localReceive, PERMISSIONS.qc.incomingCreate]);
    tokens.noReceive = await token([P.trackingRead, P.trackingWrite, P.localRead, PERMISSIONS.qc.incomingCreate]);
    tokens.noQcCreate = await token([P.trackingRead, P.trackingWrite, P.localRead, P.localReceive]);
    tokens.noCategory = await token([P.trackingRead, P.trackingWrite, PERMISSIONS.qc.incomingCreate]);
    tokens.none = await token([]);
});

const cleanup = async () => {
    await cleanupTracking();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: QC_WAREHOUSE_PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: FG_PREFIX } } });
};
// Every test has one active QC_INCOMING warehouse: the arrival stores it as the place of its QC documents (A6, A7).
beforeEach(async () => {
    await cleanup();
    await seedQcWarehouse({ name: "QC Arrival base" });
});
afterEach(cleanup);

const key = (): string => crypto.randomUUID();

// The command takes the Surat Jalan file of the request; the same bytes in every call keep the replay hash stable.
const arrive = (poSlug: string, shipmentSlug: string, payload: Parameters<typeof trackingService.arriveShipment>[2], actor: Parameters<typeof trackingService.arriveShipment>[3]) =>
    trackingService.arriveShipment(poSlug, shipmentSlug, payload, actor, arrivalFiles());

type WarehouseOver = { name?: string; type?: Array<"RAW_MATERIAL" | "FINISH_GOODS">; stock_role?: "STANDARD" | "QC_INCOMING" | "IN_TRANSIT"; deleted?: boolean };

const createWarehouse = async (over: WarehouseOver): Promise<string> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const warehouse = await prisma.warehouse.create({
        data: {
            slug: `${QC_WAREHOUSE_PREFIX}${tag}`,
            name: over.name ?? `Arrival ${tag}`,
            type: over.type ?? ["RAW_MATERIAL"],
            stock_role: over.stock_role ?? "STANDARD",
            deleted_at: over.deleted ? new Date() : null,
            updated_by: "arrival-fixture@test.local",
        },
        select: { slug: true },
    });
    return warehouse.slug;
};
const seedQcWarehouse = (over: { name?: string; deleted?: boolean } = {}): Promise<string> => createWarehouse({ ...over, stock_role: "QC_INCOMING" });
// A destination of the arrival: STANDARD, RM by default (BR12), or FG for a Kertas Tester override (BR13).
const seedDestination = (over: WarehouseOver = {}): Promise<string> => createWarehouse(over);
const idOf = async (slug: string): Promise<string> => (await prisma.warehouse.findUniqueOrThrow({ where: { slug }, select: { id: true } })).id;

// The system IN_TRANSIT warehouse (ADR 0009) is the only one of its role; the database keeps its type empty.
const inTransitSlug = async (): Promise<string> =>
    (await prisma.warehouse.findFirstOrThrow({ where: { stock_role: "IN_TRANSIT" }, select: { slug: true } })).slug;

// A Kertas Tester: the RM at `index` of the PO gets an FG pair (handover-to-fg BR2, 1:1).
const seedKertasTester = async (po: TrackingPoFixture, index: number) => {
    const tag = crypto.randomUUID().slice(0, 8);
    const fg = await prisma.finishGood.create({
        data: { code: `${FG_PREFIX}${tag}`, slug: `${FG_PREFIX}${tag}`, name: `Kertas Tester ${tag}`, status: "ACTIVE", updated_by: "arrival-fixture@test.local" },
    });
    const unitId = await givePairUnit(fg.id);
    await prisma.rawMaterial.update({ where: { id: po.rm_ids[index]! }, data: { unit_id: unitId, paired_fg_id: fg.id } });
    return fg;
};

const arrivalBody = (destinationSlug: string, over: Record<string, unknown> = {}) => ({
    idempotency_key: key(),
    expected_revision: 1,
    arrived_on: jakartaDate(),
    destination_warehouse_slug: destinationSlug,
    sj_number: "SJ-ARR-001",
    sj_date: jakartaDate(),
    ...over,
});

const arrivalPath = (po: TrackingPoFixture, shipmentSlug: string) => `${BASE}/${po.po_slug}/shipments/${shipmentSlug}/arrival`;
// The route is multipart (api.md): part `payload` holds the JSON fields, `sj_files` and `packing_list_files` hold the files.
const arrivalForm = (payload: Record<string, unknown>, files: ArrivalFilesInput = arrivalFiles()): FormData => {
    const form = new FormData();
    form.append(PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD, JSON.stringify(payload));
    for (const file of files.sj_files) form.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, file);
    for (const file of files.packing_list_files ?? []) form.append(PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, file);
    return form;
};
const postForm = (bearer: string, po: TrackingPoFixture, shipmentSlug: string, form: FormData) =>
    app.request(arrivalPath(po, shipmentSlug), { method: "POST", headers: { Authorization: `Bearer ${bearer}` }, body: form });
const postArrival = (bearer: string, po: TrackingPoFixture, shipmentSlug: string, payload: Record<string, unknown>, files?: ArrivalFilesInput) =>
    postForm(bearer, po, shipmentSlug, arrivalForm(payload, files));
const body = async <T>(response: Response): Promise<T> => (await response.json() as { data: T }).data;
const errorBody = async (response: Response) => await response.json() as { success: boolean; code?: string; message?: string };

const incomingsOf = (po: TrackingPoFixture) => prisma.qCIncoming.findMany({ where: { po_id: po.po_id }, include: { items: true } });
const activityCount = (needle: string) => prisma.loggingActivity.count({ where: { description: { contains: needle } } });
const shippedOnly = (po: TrackingPoFixture, qty: number) =>
    seedShipment(po, { reference: "SJ-SUP-01", shipped_on: day("2026-11-10"), items: [{ index: 0, qty }] });

describe("AC1 and AC2: the arrival creates one QC incoming from the shipment", () => {
    test("creates the incoming with SJ qty = shipment quantity, no destination, COUNT rule, and sets arrived_on", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const shipment = await shippedOnly(po, 600);
        const warehouse = await seedDestination();

        const { arrival, replayed } = await arrive(
            po.po_slug, shipment.slug, arrivalBody(warehouse, { arrived_on: "2026-11-12", sj_number: " SJ-01 ", notes: "Pintu 3" }), ARRIVER,
        );

        expect(replayed).toBe(false);
        expect(ResponsePurchaseTrackingArrivalSchema.safeParse(arrival).success).toBe(true);
        expect(arrival.slug).toBe(shipment.slug);
        expect(arrival.revision).toBe(2);
        expect(arrival.arrived_on.toISOString().slice(0, 10)).toBe("2026-11-12");
        expect(arrival.shipped_on.toISOString().slice(0, 10)).toBe("2026-11-10");
        expect(arrival.qc_incoming.status).toBe("AWAITING_RECEIPT");
        const [incoming] = await incomingsOf(po);
        expect(incoming).toMatchObject({
            slug: arrival.qc_incoming.slug,
            incoming_number: arrival.qc_incoming.code,
            tracking_shipment_id: shipment.id,
            destination_warehouse_id: null,
            destination_kind: null,
            coverage_rule: "DIRECT",
            sj_number: "SJ-01",
            notes: "Pintu 3",
            status: "AWAITING_RECEIPT",
        });
        expect(incoming!.items).toHaveLength(1);
        expect(Number(incoming!.items[0]!.sj_qty)).toBe(600);
        expect(Number(incoming!.items[0]!.allocated_qty)).toBe(600);
        // BR12: the arrival destination fills the destination of every item (RM kind).
        expect(incoming!.items[0]).toMatchObject({ destination_warehouse_id: await idOf(warehouse), destination_kind: "RM" });
        expect(incoming!.qc_warehouse_id).toBe((await prisma.warehouse.findFirstOrThrow({ where: { name: "QC Arrival base" }, select: { id: true } })).id);
        const stored = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } });
        expect(stored.arrived_on?.toISOString().slice(0, 10)).toBe("2026-11-12");
        expect(stored.revision).toBe(2);
    });

    test("writes the tracking change row (UPDATE of the shipment) and the QC audit event with the shipment reference", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await shippedOnly(po, 40);
        const warehouse = await seedDestination();

        const { arrival } = await arrive(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER);

        const change = await prisma.purchaseTrackingChange.findFirstOrThrow({ where: { po_id: po.po_id, target_id: shipment.id } });
        expect(change).toMatchObject({ target: "SHIPMENT", operation: "UPDATE", actor_id: ARRIVER.id });
        expect(change.before).toMatchObject({ arrived_on: null, revision: 1 });
        expect(change.after).toMatchObject({ shipment_slug: shipment.slug, revision: 2, qc_incoming_slug: arrival.qc_incoming.slug });
        const events = await prisma.qCAuditEvent.findMany({ where: { incoming: { slug: arrival.qc_incoming.slug } } });
        // The arrival carries its Surat Jalan file (T26): one event for the arrival and one for the file; their order is not defined.
        expect(events.map((event) => event.event_type).sort()).toEqual(["ATTACHMENT_ADDED", "INCOMING_CREATED"]);
        expect(events[0]!.payload).toMatchObject({ shipment_slug: shipment.slug });
    });

    test("route answers 201 with the shipment and the incoming, and writes one activity log row", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await shippedOnly(po, 40);
        const warehouse = await seedDestination();

        const response = await postArrival(tokens.arriver, po, shipment.slug, arrivalBody(warehouse));

        expect(response.status).toBe(201);
        const data = await body<unknown>(response);
        expect(ResponsePurchaseTrackingArrivalSchema.safeParse(data).success).toBe(true);
        expect(await activityCount(shipment.slug)).toBe(1);
    });

    test("Q5: the shipment list and detail carry qc_incoming for an arrived shipment and null for one that has not arrived", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const arrivedShipment = await shippedOnly(po, 40);
        const openShipment = await shippedOnly(po, 10);
        const warehouse = await seedDestination();
        const arrived = await postArrival(tokens.arriver, po, arrivedShipment.slug, arrivalBody(warehouse));
        expect(arrived.status).toBe(201);
        const incoming = (await body<{ qc_incoming: { slug: string; code: string; status: string } }>(arrived)).qc_incoming;
        const get = (path: string) => app.request(`${BASE}/${po.po_slug}${path}`, { headers: { Authorization: `Bearer ${tokens.arriver}` } });

        const list = await get("/shipments");
        const detail = await get(`/shipments/${arrivedShipment.slug}`);
        const openDetail = await get(`/shipments/${openShipment.slug}`);

        expect(list.status).toBe(200);
        const rows = (await body<{ items: Array<{ slug: string; qc_incoming?: unknown }> }>(list)).items;
        expect(rows.find((row) => row.slug === arrivedShipment.slug)?.qc_incoming).toMatchObject({ slug: incoming.slug, code: incoming.code, status: incoming.status });
        expect(rows.find((row) => row.slug === openShipment.slug)?.qc_incoming ?? null).toBeNull();
        expect((await body<{ qc_incoming?: unknown }>(detail)).qc_incoming).toMatchObject({ slug: incoming.slug, code: incoming.code, status: incoming.status });
        expect((await body<{ qc_incoming?: unknown }>(openDetail)).qc_incoming ?? null).toBeNull();
    });
});

describe("AC3: a destination warehouse is required", () => {
    test("route refuses a body without destination_warehouse_slug with 422 and creates no incoming", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await shippedOnly(po, 40);
        const { destination_warehouse_slug: _omit, ...withoutDestination } = arrivalBody("x");

        const response = await postArrival(tokens.arriver, po, shipment.slug, withoutDestination);

        expect(response.status).toBe(422);
        expect(await incomingsOf(po)).toHaveLength(0);
    });
});

// Default destination (BR12): an active STANDARD RM warehouse. Every other kind is refused on the arrival, with no incoming.
describe("AB7: the default destination must be an active STANDARD RM warehouse", () => {
    test.each([
        ["the system IN_TRANSIT warehouse", inTransitSlug],
        ["a QC_INCOMING warehouse", () => seedQcWarehouse({ name: "AB7 QC as destination" })],
        ["an inactive RM warehouse", () => seedDestination({ deleted: true })],
        ["an FG warehouse", () => seedDestination({ type: ["FINISH_GOODS"] })],
        ["an unknown slug", () => Promise.resolve("no-such-warehouse")],
    ])("AB7: a destination that is %s answers 422 WAREHOUSE_STOCK_ROLE_INVALID and changes nothing", async (_label, make) => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await shippedOnly(po, 40);
        const destination = await make();

        await expect(arrive(po.po_slug, shipment.slug, arrivalBody(destination), ARRIVER))
            .rejects.toMatchObject({ statusCode: 422, code: "WAREHOUSE_STOCK_ROLE_INVALID" });

        expect(await incomingsOf(po)).toHaveLength(0);
        const stored = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } });
        expect(stored.arrived_on).toBeNull();
        expect(stored.revision).toBe(1);
    });
});

describe("AC30, AC31, AB7: the destination of each item (BR12, BR13)", () => {
    test("AC30: Gudang RM A for RM-1 and Gudang FG A for KT-1 saves RM-1 to Gudang RM A and KT-1 to Gudang FG A", async () => {
        const po = await seedTrackingPo({ quantities: [60, 50] });
        const shipment = await seedShipment(po, { reference: "SJ-SUP-AC30", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 60 }, { index: 1, qty: 50 }] });
        await seedKertasTester(po, 1);
        const gudangRmA = await seedDestination({ name: "Gudang RM A AC30" });
        const gudangFgA = await seedDestination({ name: "Gudang FG A AC30", type: ["FINISH_GOODS"] });

        const { arrival } = await arrive(
            po.po_slug, shipment.slug,
            arrivalBody(gudangRmA, { items: [{ po_item_slug: po.po_item_slugs[1]!, destination_warehouse_slug: gudangFgA }] }),
            ARRIVER,
        );

        const [incoming] = await incomingsOf(po);
        expect(incoming!.slug).toBe(arrival.qc_incoming.slug);
        expect(incoming!.coverage_rule).toBe("DIRECT");
        const itemOf = (poItemId: string) => incoming!.items.find((item) => item.po_item_id === poItemId)!;
        expect(itemOf(po.po_item_ids[0]!)).toMatchObject({ destination_warehouse_id: await idOf(gudangRmA), destination_kind: "RM" });
        expect(itemOf(po.po_item_ids[1]!)).toMatchObject({ destination_warehouse_id: await idOf(gudangFgA), destination_kind: "FG" });
    });

    test("AC30: the route answers 201 for the same two destinations and stores them on the items", async () => {
        const po = await seedTrackingPo({ quantities: [60, 50] });
        const shipment = await seedShipment(po, { reference: "SJ-SUP-AC30R", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 60 }, { index: 1, qty: 50 }] });
        await seedKertasTester(po, 1);
        const gudangRmA = await seedDestination({ name: "Gudang RM A route" });
        const gudangFgA = await seedDestination({ name: "Gudang FG A route", type: ["FINISH_GOODS"] });

        const response = await postArrival(tokens.arriver, po, shipment.slug, arrivalBody(gudangRmA, {
            items: [{ po_item_slug: po.po_item_slugs[1]!, destination_warehouse_slug: gudangFgA }],
        }));

        expect(response.status).toBe(201);
        const [incoming] = await incomingsOf(po);
        expect(incoming!.items.find((item) => item.po_item_id === po.po_item_ids[1])?.destination_kind).toBe("FG");
    });

    test("AC31: an FG warehouse sent for an item that is not a Kertas Tester answers 422 on that item and creates no arrival", async () => {
        const po = await seedTrackingPo({ quantities: [60, 50] });
        const shipment = await seedShipment(po, { reference: "SJ-SUP-AC31", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 60 }, { index: 1, qty: 50 }] });
        const gudangRmA = await seedDestination({ name: "Gudang RM A AC31" });
        const gudangFgA = await seedDestination({ name: "Gudang FG A AC31", type: ["FINISH_GOODS"] });

        const response = await postArrival(tokens.arriver, po, shipment.slug, arrivalBody(gudangRmA, {
            items: [{ po_item_slug: po.po_item_slugs[1]!, destination_warehouse_slug: gudangFgA }],
        }));

        expect(response.status).toBe(422);
        expect((await errorBody(response)).code).toBe("QC_DESTINATION_NOT_ALLOWED");
        expect(await incomingsOf(po)).toHaveLength(0);
    });

    test.each([
        ["a QC_INCOMING warehouse", () => seedQcWarehouse({ name: "AB7 QC override" })],
        ["the system IN_TRANSIT warehouse", inTransitSlug],
        ["an inactive FG warehouse", () => seedDestination({ type: ["FINISH_GOODS"], deleted: true })],
        ["an RM warehouse", () => seedDestination({ name: "AB7 RM override" })],
    ])("AB7: a Kertas Tester item with %s answers 422 QC_DESTINATION_NOT_ALLOWED and creates no arrival", async (_label, make) => {
        const po = await seedTrackingPo({ quantities: [60, 50] });
        const shipment = await seedShipment(po, { reference: "SJ-SUP-AB7", shipped_on: day("2026-11-10"), items: [{ index: 0, qty: 60 }, { index: 1, qty: 50 }] });
        await seedKertasTester(po, 1);
        const gudangRmA = await seedDestination({ name: "Gudang RM A AB7" });
        const override = await make();

        await expect(arrive(po.po_slug, shipment.slug, arrivalBody(gudangRmA, {
            items: [{ po_item_slug: po.po_item_slugs[1]!, destination_warehouse_slug: override }],
        }), ARRIVER)).rejects.toMatchObject({ statusCode: 422, code: "QC_DESTINATION_NOT_ALLOWED" });

        expect(await incomingsOf(po)).toHaveLength(0);
    });
});

describe("A7: the arrival stores the first active QC_INCOMING warehouse by name", () => {
    test("A7: with several active QC_INCOMING warehouses the arrival stores the first by name and skips a deleted one", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await shippedOnly(po, 40);
        const destination = await seedDestination();
        await seedQcWarehouse({ name: "ZZZ A7 QC" });
        const first = await seedQcWarehouse({ name: "AAA A7 QC" });
        await seedQcWarehouse({ name: "0 A7 retired", deleted: true });

        const { arrival } = await arrive(po.po_slug, shipment.slug, arrivalBody(destination), ARRIVER);

        const [incoming] = await incomingsOf(po);
        expect(incoming!.qc_warehouse_id).toBe(await idOf(first));
        expect(arrival.qc_incoming.slug).toBe(incoming!.slug);
    });
});

describe("AC6: the arrival room caps the quantity (no clamping)", () => {
    test("refuses 500 with 422 when 600 is already in an active arrival, accepts 400", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const first = await shippedOnly(po, 600);
        const tooMuch = await shippedOnly(po, 500);
        const fits = await shippedOnly(po, 400);
        const warehouse = await seedDestination();
        await arrive(po.po_slug, first.slug, arrivalBody(warehouse), ARRIVER);

        await expect(arrive(po.po_slug, tooMuch.slug, arrivalBody(warehouse), ARRIVER)).rejects.toMatchObject({ statusCode: 422 });
        const stored = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: tooMuch.id } });
        expect(stored.arrived_on).toBeNull();
        expect(await prisma.qCIncoming.count({ where: { tracking_shipment_id: tooMuch.id } })).toBe(0);

        const { arrival } = await arrive(po.po_slug, fits.slug, arrivalBody(warehouse), ARRIVER);
        expect(arrival.qc_incoming.status).toBe("AWAITING_RECEIPT");
        const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: arrival.qc_incoming.slug }, include: { items: true } });
        expect(Number(incoming.items[0]!.allocated_qty)).toBe(400);
    });
});

describe("#397: the room message names the RM", () => {
    test("422 ARRIVAL_ROOM_EXCEEDED names the RM code and name, not the PO item slug; the details path stays", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const first = await shippedOnly(po, 600);
        const tooMuch = await shippedOnly(po, 500);
        const warehouse = await seedDestination();
        await arrive(po.po_slug, first.slug, arrivalBody(warehouse), ARRIVER);
        const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug: po.po_slug } }, select: { slug: true, rm_code_snapshot: true, rm_name_snapshot: true } });

        const error = await arrive(po.po_slug, tooMuch.slug, arrivalBody(warehouse), ARRIVER).catch((caught: unknown) => caught);

        expect(error).toMatchObject({ statusCode: 422, code: "ARRIVAL_ROOM_EXCEEDED", details: { po_item_slug: item.slug, room_qty: 400 } });
        const message = (error as Error).message;
        expect(message).toContain(item.rm_name_snapshot);
        if (item.rm_code_snapshot) expect(message).toContain(item.rm_code_snapshot);
        expect(message).not.toContain(item.slug);
        expect(message).toContain("melebihi sisa yang dapat tiba");
    });
});

describe("AC14 and AB1: one arrival per shipment", () => {
    test("a second arrival of the same shipment answers 409 and keeps one incoming", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const shipment = await shippedOnly(po, 100);
        const warehouse = await seedDestination();
        await arrive(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER);

        const second = await postArrival(tokens.arriver, po, shipment.slug, arrivalBody(warehouse, { expected_revision: 2 }));

        expect(second.status).toBe(409);
        expect(await incomingsOf(po)).toHaveLength(1);
    });

    test("a stale expected_revision answers 409 STALE_VERSION and changes nothing", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const shipment = await shippedOnly(po, 100);
        const warehouse = await seedDestination();

        await expect(arrive(po.po_slug, shipment.slug, arrivalBody(warehouse, { expected_revision: 7 }), ARRIVER))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

        expect(await incomingsOf(po)).toHaveLength(0);
    });

    test("AB1: ten parallel arrivals of one shipment with different keys create one incoming", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const shipment = await shippedOnly(po, 100);
        const warehouse = await seedDestination();

        const results = await Promise.allSettled(Array.from({ length: 10 }, () =>
            arrive(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER)));

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ statusCode: 409 });
        expect(await incomingsOf(po)).toHaveLength(1);
    });
});

describe("AC18: an arrival without a ship date sets it (BR13)", () => {
    test("shipped_on takes the arrival date and Dikirim counts the shipment", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const shipment = await seedShipment(po, { reference: "SJ-03", items: [{ index: 0, qty: 250 }] });
        const warehouse = await seedDestination();

        const { arrival } = await arrive(po.po_slug, shipment.slug, arrivalBody(warehouse, { arrived_on: "2026-11-21" }), ARRIVER);

        expect(arrival.shipped_on.toISOString().slice(0, 10)).toBe("2026-11-21");
        const stored = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } });
        expect(stored.shipped_on?.toISOString().slice(0, 10)).toBe("2026-11-21");
        const audit = await prisma.qCAuditEvent.findFirstOrThrow({ where: { incoming: { slug: arrival.qc_incoming.slug } } });
        expect(audit.payload).toMatchObject({ shipped_on_set: "2026-11-21" });
    });

    test("an existing ship date stays and an arrival before it answers 422", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const shipment = await shippedOnly(po, 100);
        const warehouse = await seedDestination();

        await expect(arrive(po.po_slug, shipment.slug, arrivalBody(warehouse, { arrived_on: "2026-11-01" }), ARRIVER))
            .rejects.toMatchObject({ statusCode: 422 });

        expect(await incomingsOf(po)).toHaveLength(0);
    });
});

describe("AB2: parallel arrivals never pass the cap", () => {
    test("two shipments of 400 against a room of 400: one succeeds, one is refused with 422", async () => {
        const po = await seedTrackingPo({ quantities: [400] });
        const a = await shippedOnly(po, 400);
        const b = await shippedOnly(po, 400);
        const warehouse = await seedDestination();

        const results = await Promise.allSettled([a, b].map((shipment) =>
            arrive(po.po_slug, shipment.slug, arrivalBody(warehouse), ARRIVER)));

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ statusCode: 422 });
        const incomings = await incomingsOf(po);
        expect(incomings).toHaveLength(1);
        expect(Number(incomings[0]!.items[0]!.allocated_qty)).toBe(400);
    });
});

describe("T08: idempotency of the arrival", () => {
    test("the same key and payload replays the first response with replayed: true and writes no second incoming", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const shipment = await shippedOnly(po, 100);
        const warehouse = await seedDestination();
        const payload = arrivalBody(warehouse);

        const first = await arrive(po.po_slug, shipment.slug, payload, ARRIVER);
        const replay = await arrive(po.po_slug, shipment.slug, payload, ARRIVER);

        expect(first.replayed).toBe(false);
        expect(replay.replayed).toBe(true);
        expect(replay.arrival.qc_incoming.slug).toBe(first.arrival.qc_incoming.slug);
        expect(replay.arrival.revision).toBe(first.arrival.revision);
        expect(await incomingsOf(po)).toHaveLength(1);
    });

    test("route answers 201 first, then 200 with replayed: true and one activity log row", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const shipment = await shippedOnly(po, 100);
        const warehouse = await seedDestination();
        const payload = arrivalBody(warehouse);

        const first = await postArrival(tokens.arriver, po, shipment.slug, payload);
        const replay = await postArrival(tokens.arriver, po, shipment.slug, payload);

        expect(first.status).toBe(201);
        expect(replay.status).toBe(200);
        expect((await body<{ replayed?: boolean }>(replay)).replayed).toBe(true);
        expect(await activityCount(shipment.slug)).toBe(1);
    });

    test("the same key with another payload answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const shipment = await shippedOnly(po, 100);
        const warehouse = await seedDestination();
        const payload = arrivalBody(warehouse);
        await arrive(po.po_slug, shipment.slug, payload, ARRIVER);

        await expect(arrive(po.po_slug, shipment.slug, { ...payload, sj_number: "SJ-OTHER" }, ARRIVER))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("S11: the same key with another destination answers 409 IDEMPOTENCY_CONFLICT and creates no second incoming", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const shipment = await shippedOnly(po, 100);
        const first = await seedDestination();
        const other = await seedDestination();
        const payload = arrivalBody(first);
        await arrive(po.po_slug, shipment.slug, payload, ARRIVER);

        await expect(arrive(po.po_slug, shipment.slug, { ...payload, destination_warehouse_slug: other }, ARRIVER))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await incomingsOf(po)).toHaveLength(1);
    });

    test("the same key sent in parallel creates one incoming and one replay", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const shipment = await shippedOnly(po, 100);
        const warehouse = await seedDestination();
        const payload = arrivalBody(warehouse);

        const results = await Promise.all(Array.from({ length: 5 }, () => arrive(po.po_slug, shipment.slug, payload, ARRIVER)));

        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(new Set(results.map((result) => result.arrival.qc_incoming.slug)).size).toBe(1);
        expect(await incomingsOf(po)).toHaveLength(1);
    });

    test("the same key from another actor is not a replay", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const one = await shippedOnly(po, 100);
        const two = await shippedOnly(po, 100);
        const warehouse = await seedDestination();
        const payload = arrivalBody(warehouse);
        await arrive(po.po_slug, one.slug, payload, ARRIVER);

        // The other actor uses the first key on a second shipment: a new arrival, not the first response.
        const other = await arrive(po.po_slug, two.slug, payload, OTHER_ARRIVER);

        expect(other.replayed).toBe(false);
        expect(other.arrival.slug).toBe(two.slug);
        expect(await incomingsOf(po)).toHaveLength(2);
    });
});

describe("401 and 403", () => {
    const setup = async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await shippedOnly(po, 40);
        const warehouse = await seedDestination();
        return { po, shipment, payload: arrivalBody(warehouse) };
    };

    test("401 without a token", async () => {
        const { po, shipment, payload } = await setup();

        const response = await app.request(arrivalPath(po, shipment.slug), { method: "POST", body: arrivalForm(payload) });

        expect(response.status).toBe(401);
        expect(await incomingsOf(po)).toHaveLength(0);
    });

    test.each([
        ["tracking write key", "noWrite"],
        ["PO category receive key", "noReceive"],
        ["qc:incoming:create", "noQcCreate"],
        ["PO category read key", "noCategory"],
        ["every key", "none"],
    ] as const)("403 without the %s", async (_label, who) => {
        const { po, shipment, payload } = await setup();

        const response = await postArrival(tokens[who], po, shipment.slug, payload);

        expect(response.status).toBe(403);
        expect((await errorBody(response)).success).toBe(false);
        expect(await incomingsOf(po)).toHaveLength(0);
        const stored = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } });
        expect(stored.arrived_on).toBeNull();
    });

    test("404 for a shipment outside the PO", async () => {
        const { po, payload } = await setup();

        const response = await postArrival(tokens.arriver, po, "trk-no-such-shipment", payload);

        expect(response.status).toBe(404);
    });

    test("403 with a large valid body makes no storage call (SF1)", async () => {
        const { po, shipment, payload } = await setup();
        // A spy from another test file may be active already: clear its calls, never restore it.
        const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
        putSpy.mockClear();
        const large = new Uint8Array(30 * 1024 * 1024);
        large.set(Buffer.from("%PDF-1.7\n"));

        const response = await postArrival(tokens.noReceive, po, shipment.slug, payload, { sj_files: [new File([large], "besar.pdf", { type: "application/pdf" })] });

        expect(response.status).toBe(403);
        expect(putSpy).not.toHaveBeenCalled();
        expect(await incomingsOf(po)).toHaveLength(0);
    });

    // Proof that parseBody never ran: the body is broken multipart, which a parse answers with 400 (RW-N2 test).
    // The access answer comes first, so a caller without the key never makes the server buffer the body (RW-SF2).
    test.each([
        ["PO category receive key", "noReceive", 403],
        ["qc:incoming:create", "noQcCreate", 403],
    ] as const)("403 before the body is parsed for a caller without the %s: a broken multipart body answers 403, not 400 (RW-SF2, broken-body proof)", async (_label, who, status) => {
        const { po, shipment } = await setup();

        const response = await app.request(arrivalPath(po, shipment.slug), {
            method: "POST",
            headers: { Authorization: `Bearer ${tokens[who]}`, "content-type": "multipart/form-data" },
            body: "--broken\r\nnot a part",
        });

        expect(response.status).toBe(status);
        expect(await incomingsOf(po)).toHaveLength(0);
    });

    test("404 before the body is parsed for an unknown PO: a broken multipart body answers 404, not 400 (RW-SF2, broken-body proof)", async () => {
        const { shipment } = await setup();

        const response = await app.request(`${BASE}/po-no-such/shipments/${shipment.slug}/arrival`, {
            method: "POST",
            headers: { Authorization: `Bearer ${tokens.arriver}`, "content-type": "multipart/form-data" },
            body: "--broken\r\nnot a part",
        });

        expect(response.status).toBe(404);
    });
});

describe("T27: the arrival route takes multipart (AC17, S06, S22)", () => {
    const setup = async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await shippedOnly(po, 40);
        const warehouse = await seedDestination();
        return { po, shipment, payload: arrivalBody(warehouse) };
    };
    const expectNothingSaved = async (po: TrackingPoFixture, shipmentId: string) => {
        expect(await incomingsOf(po)).toHaveLength(0);
        const stored = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipmentId } });
        expect(stored.arrived_on).toBeNull();
    };

    test("400 on a JSON body (AC17)", async () => {
        const { po, shipment, payload } = await setup();

        const response = await app.request(arrivalPath(po, shipment.slug), {
            method: "POST",
            headers: { Authorization: `Bearer ${tokens.arriver}`, "content-type": "application/json" },
            body: JSON.stringify(payload),
        });

        expect(response.status).toBe(400);
        await expectNothingSaved(po, shipment.id);
    });

    test("400 on a missing payload part, a broken payload part, and a text value in a file part", async () => {
        const { po, shipment, payload } = await setup();
        const withoutPayload = new FormData();
        withoutPayload.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, pdfFile());
        const broken = new FormData();
        broken.append(PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD, "{not json");
        broken.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, pdfFile());
        const textFile = new FormData();
        textFile.append(PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD, JSON.stringify(payload));
        textFile.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, "not a file");

        for (const form of [withoutPayload, broken, textFile]) {
            expect((await postForm(tokens.arriver, po, shipment.slug, form)).status).toBe(400);
        }
        await expectNothingSaved(po, shipment.id);
    });

    test("AC3: 400 QC_ARRIVAL_DOCUMENT_REQUIRED without any file, and the error names the documents path", async () => {
        const { po, shipment, payload } = await setup();

        const response = await postArrival(tokens.arriver, po, shipment.slug, payload, { sj_files: [] });
        expect(response.status).toBe(400);
        const error = await response.json() as { code: string; details: Array<{ path: unknown[] }> };
        expect(error.code).toBe("QC_ARRIVAL_DOCUMENT_REQUIRED");
        expect(error.details[0]?.path).toEqual(["documents"]);
        await expectNothingSaved(po, shipment.id);
    });

    test("422 on an unknown part", async () => {
        const { po, shipment, payload } = await setup();
        const form = arrivalForm(payload);
        form.append("title", "x");

        const response = await postForm(tokens.arriver, po, shipment.slug, form);

        expect(response.status).toBe(422);
        await expectNothingSaved(po, shipment.id);
    });

    test("422 on an invalid payload field, with the field path as the JSON route answered", async () => {
        const { po, shipment, payload } = await setup();

        const response = await postArrival(tokens.arriver, po, shipment.slug, { ...payload, idempotency_key: "not-a-uuid" });

        expect(response.status).toBe(422);
        const error = await response.json() as { details: Array<{ path: unknown[] }> };
        expect(error.details.map((detail) => detail.path)).toEqual([["idempotency_key"]]);
        await expectNothingSaved(po, shipment.id);
    });

    test("413 over the body limit, before the body is parsed, and nothing is stored", async () => {
        const { po, shipment, payload } = await setup();
        const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
        putSpy.mockClear();
        const huge = new File([new Uint8Array(QC_ARRIVAL_MAX_TOTAL_BYTES +2 * 1024 * 1024)], "besar.pdf", { type: "application/pdf" });

        const response = await postArrival(tokens.arriver, po, shipment.slug, payload, { sj_files: [huge] });

        expect(response.status).toBe(413);
        expect((await errorBody(response)).code).toBe("DOCUMENT_FILE_TOO_LARGE");
        expect(putSpy).not.toHaveBeenCalled();
        await expectNothingSaved(po, shipment.id);
    });

    test("422 on a payload part over 16 KiB, before JSON.parse, and the service is not called (RW-SF1)", async () => {
        const { po, shipment, payload } = await setup();
        const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
        putSpy.mockClear();
        const arriveSpy = spyOn(trackingService, "arriveShipment");
        arriveSpy.mockClear();
        const parseSpy = spyOn(JSON, "parse");
        parseSpy.mockClear();
        const form = new FormData();
        // Valid JSON of 1 MiB: only the size cap can refuse it before the schema does.
        form.append(PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD, JSON.stringify({ ...payload, padding: "x".repeat(1024 * 1024) }));
        form.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, pdfFile());

        const response = await postForm(tokens.arriver, po, shipment.slug, form);
        const parsedHuge = parseSpy.mock.calls.some(([text]) => typeof text === "string" && text.length > 16 * 1024);
        parseSpy.mockRestore();
        arriveSpy.mockRestore();

        expect(response.status).toBe(422);
        const error = await response.json() as { details: Array<{ path: unknown[] }> };
        expect(error.details.map((detail) => detail.path)).toEqual([[PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD]]);
        expect(parsedHuge).toBe(false);
        expect(arriveSpy).not.toHaveBeenCalled();
        expect(putSpy).not.toHaveBeenCalled();
        await expectNothingSaved(po, shipment.id);
    });

    test("a multipart request without a boundary answers 4xx, not 500, and stores nothing (RW-N2)", async () => {
        const { po, shipment } = await setup();
        const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
        putSpy.mockClear();

        const response = await app.request(arrivalPath(po, shipment.slug), {
            method: "POST",
            headers: { Authorization: `Bearer ${tokens.arriver}`, "content-type": "multipart/form-data" },
            body: "--broken\r\nnot a part",
        });

        expect(response.status).toBeGreaterThanOrEqual(400);
        expect(response.status).toBeLessThan(500);
        expect(putSpy).not.toHaveBeenCalled();
        await expectNothingSaved(po, shipment.id);
    });

    test("201 with Surat Jalan and Packing List parts stores typed attachments; an identical replay answers 200 with one activity log row", async () => {
        const { po, shipment, payload } = await setup();
        const files = (): ArrivalFilesInput => ({ sj_files: [pdfFile("sj.pdf", "a")], packing_list_files: [pdfFile("packing.pdf", "b")] });
        arrivalFiles();

        const first = await postArrival(tokens.arriver, po, shipment.slug, payload, files());
        const replay = await postArrival(tokens.arriver, po, shipment.slug, payload, files());

        expect(first.status).toBe(201);
        expect(replay.status).toBe(200);
        const created = await body<{ qc_incoming: { slug: string } }>(first);
        expect((await body<{ qc_incoming: { slug: string } }>(replay)).qc_incoming.slug).toBe(created.qc_incoming.slug);
        const attachments = await prisma.qCAttachment.findMany({ where: { incoming: { slug: created.qc_incoming.slug } } });
        expect(attachments.map((attachment) => attachment.document_type).sort()).toEqual(["PACKING_LIST", "SURAT_JALAN"]);
        expect(await activityCount(shipment.slug)).toBe(1);
        expect(await incomingsOf(po)).toHaveLength(1);
    });
});
