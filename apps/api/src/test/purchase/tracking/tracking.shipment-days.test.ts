import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD } from "@erp/shared/purchase/tracking/tracking.schema";
// S4-2b T9: every PO of this file is an item PO (the shipment save answers 404 for an old-row PO, BR28).
import { cleanupTracking, day, seedItemTrackingPo, seedShipment, type TrackingPoCommon as TrackingPoFixture } from "./tracking.fixture.js";
import { cleanupShipping, routeShipmentSave, SHIPPER } from "./tracking.shipping.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.shipment-days.test.ts
// Covers AC30, AC31, AC43 and BR26, BR27 through the routes. Since BR35 the server sets the ship date (the day of the
// creation); the date rules of a created shipment are in tracking.server-dates.test.ts (AC53).
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;

const tokens = { writer: "" };
beforeAll(async () => {
    tokens.writer = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", is_system: false, email: "staff@test.local",
        perms: SHIPPER.perms,
    });
});
beforeEach(cleanupTracking);
afterEach(cleanupTracking);
afterEach(cleanupShipping);

const key = (): string => crypto.randomUUID();
// The shipment save is multipart: the JSON goes in the `payload` part. Since BR36 and BR37 the helper finishes the production and
// adds one document and a destination, so each case reaches the days rule it is about.
const save = async (method: "POST" | "PATCH", path: string, payload: Record<string, unknown>) => {
    const sent = await routeShipmentSave(method, path, payload);
    const data = new FormData();
    data.set("payload", JSON.stringify(sent.payload));
    for (const file of sent.files?.sj_files ?? []) data.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, file);
    for (const file of sent.files?.packing_list_files ?? []) data.append(PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, file);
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
const DAY_MS = 86_400_000;

/** A shipment of ship date 2027-03-01 with 35 days (ETA 2027-04-05), seeded in the database. */
const seedWithDays = async () => {
    const po = await seedItemTrackingPo({ quantities: [100] });
    const shipment = await seedShipment(po, { shipped_on: day("2027-03-01"), eta_date: day("2027-04-05"), transit_days: 35, items: [{ index: 0, qty: 60 }] });
    return { po, shipment };
};

describe("create (AC30, AC31, AC43)", () => {
    test("AC30: the ETA is the ship date of the day plus 35 days, and the journal keeps both", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });

        const response = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { transit_days: 35 }));

        expect(response.status).toBe(201);
        const [row] = await stored(po);
        expect(row!.transit_days).toBe(35);
        expect(row!.shipped_on).not.toBeNull();
        expect(row!.eta_date!.getTime() - row!.shipped_on!.getTime()).toBe(35 * DAY_MS);
        const journal = await prisma.purchaseTrackingChange.findFirstOrThrow({ where: { po_id: po.po_id, target: "SHIPMENT" } });
        expect(journal.after).toMatchObject({ transit_days: 35, eta_date: text(row!.eta_date) });
    });

    test("a body with eta_date answers 422 and stores nothing (T40)", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });

        const created = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { eta_date: "2027-09-09" }));

        expect(created.status).toBe(422);
        expect(await stored(po)).toHaveLength(0);
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("zero days is valid: ETA equals the ship date", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });

        const response = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { transit_days: 0 }));

        expect(response.status).toBe(201);
        const [row] = await stored(po);
        expect([row!.transit_days, text(row!.eta_date)]).toEqual([0, text(row!.shipped_on)]);
    });

    test("AC31: -1 and 366 days answer 422 at transit_days and add no shipment row", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });

        for (const days of [-1, 366]) {
            const response = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { transit_days: days }));
            expect([days, response.status]).toEqual([days, 422]);
            expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["transit_days"] })]);
        }
        expect(await stored(po)).toHaveLength(0);
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("the replay hash covers transit_days: the same key with other days answers 409", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const base = createBody(po, { transit_days: 35 });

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

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(1, { reference: "BL-1" }));

        expect(response.status).toBe(200);
        const [row] = await stored(po);
        expect([row!.reference, row!.transit_days, text(row!.shipped_on), text(row!.eta_date)]).toEqual(["BL-1", 35, "2027-03-01", "2027-04-05"]);
    });

    test("changed days recompute the ETA from the stored ship date, which never changes", async () => {
        const { po, shipment } = await seedWithDays();

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(1, { transit_days: 10, note: "Rute lebih cepat" }));

        expect(response.status).toBe(200);
        const [row] = await stored(po);
        expect([row!.transit_days, text(row!.shipped_on), text(row!.eta_date)]).toEqual([10, "2027-03-01", "2027-03-11"]);
    });

    // BR39 (L234: this case proved the removed BR35 refusal of shipped_on). shipped_on is now accepted and its range and note
    // rules are in tracking.ship-date.test.ts (AC60, AC61); here the refusals that stay: null and eta_date.
    test("a body with shipped_on null or eta_date answers 422 and changes nothing (BR39: eta_date stays refused)", async () => {
        const { po, shipment } = await seedWithDays();

        for (const field of [{ shipped_on: null }, { eta_date: "2027-09-09" }]) {
            const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(1, { ...field, note: "Ubah" }));
            expect([JSON.stringify(field), response.status]).toEqual([JSON.stringify(field), 422]);
        }
        const [row] = await stored(po);
        expect([row!.revision, text(row!.shipped_on), text(row!.eta_date)]).toEqual([1, "2027-03-01", "2027-04-05"]);
    });

    test("transit_days null empties the ETA and keeps the ship date", async () => {
        const { po, shipment } = await seedWithDays();

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(1, { transit_days: null, note: "Hari transit dihapus" }));

        expect(response.status).toBe(200);
        const [row] = await stored(po);
        expect([row!.transit_days, text(row!.shipped_on), row!.eta_date]).toEqual([null, "2027-03-01", null]);
    });

    test("days on a legacy shipment without a ship date answer 422 at transit_days", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { items: [{ index: 0, qty: 10 }] });

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(1, { transit_days: 35 }));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["transit_days"] })]);
        const [row] = await stored(po);
        expect([row!.revision, row!.transit_days]).toEqual([1, null]);
    });

    test("BR27: a row from before the release keeps its ETA when the PATCH sends no days", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { shipped_on: day("2027-01-01"), eta_date: day("2027-01-11"), items: [{ index: 0, qty: 10 }] });

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(1, { reference: "BL-9" }));

        expect(response.status).toBe(200);
        const [row] = await stored(po);
        expect([row!.transit_days, text(row!.shipped_on), text(row!.eta_date)]).toEqual([null, "2027-01-01", "2027-01-11"]);
    });

    test("BR27: a legacy row takes days and gets the computed ETA", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { shipped_on: day("2027-01-01"), eta_date: day("2027-01-11"), items: [{ index: 0, qty: 10 }] });

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(1, { transit_days: 20, note: "Hari transit diisi" }));

        expect(response.status).toBe(200);
        const [row] = await stored(po);
        expect([row!.transit_days, text(row!.eta_date)]).toEqual([20, "2027-01-21"]);
    });

    test("a changed ETA that was set before still needs a note (BR12)", async () => {
        const { po, shipment } = await seedWithDays();

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(1, { transit_days: 10 }));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["note"] })]);
    });
});
