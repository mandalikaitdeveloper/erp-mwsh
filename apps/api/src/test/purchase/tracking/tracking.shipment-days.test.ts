import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponsePurchaseTrackingShipmentSchema } from "../../../modules/application/purchase/tracking/tracking.schema.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupTracking, day, seedShipment, seedTrackingPo, type TrackingPoFixture } from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.shipment-days.test.ts
// Covers AC30, AC31, AC43 and BR26, BR27 (termin-tracking S3): the server computes ETA = ship date + transit days.
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;

const tokens = { writer: "" };
beforeAll(async () => {
    tokens.writer = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", is_system: false, email: "staff@test.local",
        perms: [P.trackingRead, P.trackingWrite, P.importRead, P.localRead, P.fragranceRead],
    });
});
beforeEach(cleanupTracking);
afterEach(cleanupTracking);

const key = (): string => crypto.randomUUID();
// The shipment save is multipart: the JSON goes in the `payload` part.
const save = (method: "POST" | "PATCH", path: string, payload: Record<string, unknown>) => {
    const data = new FormData();
    data.set("payload", JSON.stringify(payload));
    return app.request(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${tokens.writer}` }, body: data });
};
const failure = async (response: Response) =>
    await response.json() as { code?: string; details?: Array<{ path: Array<string | number>; message: string }> };
const createBody = (po: TrackingPoFixture, over: Record<string, unknown> = {}) => ({
    idempotency_key: key(),
    transport_method: "SEA",
    items: [{ po_item_slug: po.po_item_slugs[0], quantity: 60 }],
    ...over,
});
const patchBody = (revision: number, over: Record<string, unknown> = {}) => ({ idempotency_key: key(), expected_revision: revision, ...over });
const stored = (po: TrackingPoFixture) => prisma.purchaseTrackingShipment.findMany({ where: { po_id: po.po_id }, orderBy: { created_at: "asc" } });
const text = (value: Date | null | undefined) => value?.toISOString().slice(0, 10) ?? null;

/** A shipment with ship date 2027-03-01 and 35 days, created through the route. */
const seedWithDays = async () => {
    const po = await seedTrackingPo({ quantities: [100] });
    const response = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { shipped_on: "2027-03-01", transit_days: 35 }));
    expect(response.status).toBe(201);
    const shipment = ResponsePurchaseTrackingShipmentSchema.parse((await response.json() as { data: unknown }).data);
    return { po, shipment };
};

describe("create (AC30, AC31, AC43)", () => {
    test("AC30: ship date 2027-03-01 and 35 days gives ETA 2027-04-05", async () => {
        const { po, shipment } = await seedWithDays();

        expect(shipment).toMatchObject({ transit_days: 35 });
        expect(text(shipment.eta_date)).toBe("2027-04-05");
        const [row] = await stored(po);
        expect([row!.transit_days, text(row!.shipped_on), text(row!.eta_date)]).toEqual([35, "2027-03-01", "2027-04-05"]);
        const journal = await prisma.purchaseTrackingChange.findFirstOrThrow({ where: { po_id: po.po_id, target: "SHIPMENT" } });
        expect(journal.after).toMatchObject({ transit_days: 35, eta_date: "2027-04-05" });
    });

    test("a create or update body with eta_date answers 422 and stores nothing (T40)", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const shipment = await seedShipment(po, { shipped_on: day("2027-01-01"), eta_date: day("2027-01-11"), items: [{ index: 0, qty: 10 }] });
        const counts = async () => [
            await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } }),
            await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } }),
            await prisma.loggingActivity.count(),
        ];
        const before = await counts();

        const created = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { shipped_on: "2027-03-01", eta_date: "2027-09-09" }));
        const updated = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(1, { eta_date: "2027-09-09", note: "Ubah" }));

        expect([created.status, updated.status]).toEqual([422, 422]);
        // No shipment row, no change journal row, and no activity row: the refused requests wrote nothing.
        expect(await counts()).toEqual(before);
        const [row] = await stored(po);
        expect([row!.revision, text(row!.eta_date)]).toEqual([1, "2027-01-11"]);
    });

    test("zero days is valid: ETA equals the ship date", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const response = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { shipped_on: "2027-03-01", transit_days: 0 }));

        expect(response.status).toBe(201);
        const [row] = await stored(po);
        expect([row!.transit_days, text(row!.eta_date)]).toEqual([0, "2027-03-01"]);
    });

    test("AC31: -1 and 366 days answer 422 at transit_days and add no shipment row", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        for (const days of [-1, 366]) {
            const response = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { shipped_on: "2027-03-01", transit_days: days }));
            expect([days, response.status]).toEqual([days, 422]);
            expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["transit_days"] })]);
        }
        expect(await stored(po)).toHaveLength(0);
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("AC43: 35 days without a ship date answers 422 at transit_days and stores nothing", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const response = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { transit_days: 35 }));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["transit_days"] })]);
        expect(await stored(po)).toHaveLength(0);
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("the replay hash covers transit_days: the same key with other days answers 409", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const base = createBody(po, { shipped_on: "2027-03-01", transit_days: 35 });

        expect((await save("POST", `/${po.po_slug}/shipments`, base)).status).toBe(201);
        expect((await save("POST", `/${po.po_slug}/shipments`, base)).status).toBe(200);
        const other = await save("POST", `/${po.po_slug}/shipments`, { ...base, transit_days: 36 });

        expect(other.status).toBe(409);
        expect((await failure(other)).code).toBe("IDEMPOTENCY_CONFLICT");
        expect(await stored(po)).toHaveLength(1);
    });
});

describe("update (BR26 matrix, BR27)", () => {
    test("a PATCH without transit_days keeps the days and the ETA", async () => {
        const { po, shipment } = await seedWithDays();

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(shipment.revision, { reference: "BL-1" }));

        expect(response.status).toBe(200);
        const [row] = await stored(po);
        expect([row!.reference, row!.transit_days, text(row!.eta_date)]).toEqual(["BL-1", 35, "2027-04-05"]);
    });

    test("a changed ship date recomputes the ETA with the stored days", async () => {
        const { po, shipment } = await seedWithDays();

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`,
            patchBody(shipment.revision, { shipped_on: "2027-03-10", note: "Kapal mundur" }));

        expect(response.status).toBe(200);
        const [row] = await stored(po);
        expect([row!.transit_days, text(row!.shipped_on), text(row!.eta_date)]).toEqual([35, "2027-03-10", "2027-04-14"]);
    });

    test("changed days recompute the ETA", async () => {
        const { po, shipment } = await seedWithDays();

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`,
            patchBody(shipment.revision, { transit_days: 10, note: "Rute lebih cepat" }));

        expect(response.status).toBe(200);
        const [row] = await stored(po);
        expect([row!.transit_days, text(row!.eta_date)]).toEqual([10, "2027-03-11"]);
    });

    test("clearing the ship date with stored days answers 422 at transit_days and changes nothing", async () => {
        const { po, shipment } = await seedWithDays();

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`,
            patchBody(shipment.revision, { shipped_on: null, note: "Batal kirim" }));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["transit_days"], message: "Isi Tanggal Kirim terlebih dahulu." })]);
        const [row] = await stored(po);
        expect([row!.revision, row!.transit_days, text(row!.shipped_on), text(row!.eta_date)]).toEqual([1, 35, "2027-03-01", "2027-04-05"]);
    });

    test("clearing the ship date and the days together empties the ETA", async () => {
        const { po, shipment } = await seedWithDays();

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`,
            patchBody(shipment.revision, { shipped_on: null, transit_days: null, note: "Batal kirim" }));

        expect(response.status).toBe(200);
        const [row] = await stored(po);
        expect([row!.transit_days, row!.shipped_on, row!.eta_date]).toEqual([null, null, null]);
    });

    test("transit_days null with a ship date empties the ETA", async () => {
        const { po, shipment } = await seedWithDays();

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`,
            patchBody(shipment.revision, { transit_days: null, note: "Hari transit dihapus" }));

        expect(response.status).toBe(200);
        const [row] = await stored(po);
        expect([row!.transit_days, text(row!.shipped_on), row!.eta_date]).toEqual([null, "2027-03-01", null]);
    });

    test("days without a stored or sent ship date answer 422 at transit_days (AC43 on update)", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { items: [{ index: 0, qty: 10 }] });

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(1, { transit_days: 35 }));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["transit_days"] })]);
        const [row] = await stored(po);
        expect([row!.revision, row!.transit_days]).toEqual([1, null]);
    });

    test("BR27: a row from before the release keeps its ETA when the PATCH sends no days", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { shipped_on: day("2027-01-01"), eta_date: day("2027-01-11"), items: [{ index: 0, qty: 10 }] });

        const reference = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(1, { reference: "BL-9" }));
        const moved = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(2, { shipped_on: "2027-01-03", note: "Tanggal kirim bergeser" }));

        expect([reference.status, moved.status]).toEqual([200, 200]);
        const [row] = await stored(po);
        expect([row!.transit_days, text(row!.shipped_on), text(row!.eta_date)]).toEqual([null, "2027-01-03", "2027-01-11"]);
    });

    test("BR27: a legacy row takes days and gets the computed ETA", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { shipped_on: day("2027-01-01"), eta_date: day("2027-01-11"), items: [{ index: 0, qty: 10 }] });

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(1, { transit_days: 20, note: "Hari transit diisi" }));

        expect(response.status).toBe(200);
        const [row] = await stored(po);
        expect([row!.transit_days, text(row!.eta_date)]).toEqual([20, "2027-01-21"]);
    });

    test("a changed ETA that was set before still needs a note (BR12)", async () => {
        const { po, shipment } = await seedWithDays();

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(shipment.revision, { transit_days: 10 }));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["note"] })]);
    });
});
