import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD } from "@erp/shared/purchase/tracking/tracking.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupTracking, day, seedItemTrackingPo, seedShipment, type TrackingPoCommon as TrackingPoFixture } from "./tracking.fixture.js";
import { cleanupShipping, routeShipmentSave, SHIPPER } from "./tracking.shipping.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.ship-date.test.ts
// Covers BR39 (ship date input, supersedes the shipment part of BR35) and AC59, AC60, AC61 through the routes (L558).
// The clock is frozen at 2027-03-10 12:00 in Asia/Jakarta; the PO of every case is dated 2027-03-01.
const BASE = "/api/app/purchase/tracking";
const TODAY = "2027-03-10";
const PO_DATE = "2027-03-01";
const AFTER_TODAY = "Tanggal kirim tidak boleh setelah hari ini.";
const BEFORE_PO = "Tanggal kirim tidak boleh sebelum tanggal PO.";

const tokens = { writer: "" };
// The token is issued after the clock freezes, so it does not expire against the frozen day.
const freezeAt = async (moment: Date): Promise<void> => {
    setSystemTime(moment);
    tokens.writer = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", is_system: false, email: "staff@test.local",
        perms: SHIPPER.perms,
    });
};
beforeEach(async () => {
    await cleanupTracking();
    await freezeAt(new Date(`${TODAY}T05:00:00.000Z`));
});
afterEach(async () => {
    setSystemTime();
    await cleanupTracking();
    await cleanupShipping();
});

const key = (): string => crypto.randomUUID();
// The shipment save is multipart: the JSON goes in the `payload` part. The helper finishes the production and adds one
// document and a destination, so each case reaches the ship date rule it is about.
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
const seedPo = () => seedItemTrackingPo({ quantities: [100], po_date: day(PO_DATE) });
const changeCount = (po: TrackingPoFixture) => prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } });

describe("create (BR39: AC59, AC60)", () => {
    test("AC59: shipped_on 2027-03-05 with 35 days stores the date and the ETA 2027-04-09", async () => {
        const po = await seedPo();

        const response = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { shipped_on: "2027-03-05", transit_days: 35 }));

        expect(response.status).toBe(201);
        const [row] = await stored(po);
        expect([text(row!.shipped_on), text(row!.eta_date), row!.transit_days]).toEqual(["2027-03-05", "2027-04-09", 35]);
    });

    test("AC59: an absent shipped_on is today (Asia/Jakarta)", async () => {
        const po = await seedPo();

        const response = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { transit_days: 35 }));

        expect(response.status).toBe(201);
        const [row] = await stored(po);
        expect([text(row!.shipped_on), text(row!.eta_date)]).toEqual([TODAY, "2027-04-14"]);
    });

    test("the boundaries pass: today and the PO date", async () => {
        const po = await seedPo();

        for (const shipped_on of [TODAY, PO_DATE]) {
            // 40 per shipment: the two shipments stay inside the ordered 100.
            const response = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { shipped_on, items: [{ po_item_slug: po.po_item_slugs[0], quantity: 40 }] }));
            expect([shipped_on, response.status]).toEqual([shipped_on, 201]);
        }
        expect((await stored(po)).map((row) => text(row.shipped_on)).sort()).toEqual([PO_DATE, TODAY]);
    });

    test("AC60: a date after today answers 422 at shipped_on with the exact text and stores nothing", async () => {
        const po = await seedPo();

        const response = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { shipped_on: "2027-03-11", transit_days: 35 }));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["shipped_on"], message: AFTER_TODAY })]);
        expect(await stored(po)).toHaveLength(0);
        expect(await changeCount(po)).toBe(0);
    });

    test("AC60: a date before the PO date answers 422 at shipped_on with the exact text and stores nothing", async () => {
        const po = await seedPo();

        const response = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { shipped_on: "2027-02-28", transit_days: 35 }));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["shipped_on"], message: BEFORE_PO })]);
        expect(await stored(po)).toHaveLength(0);
        expect(await changeCount(po)).toBe(0);
    });

    test("today is the Jakarta day: 2027-03-10T18:00Z is 2027-03-11 in WIB, so 2027-03-11 passes", async () => {
        const po = await seedPo();
        await freezeAt(new Date("2027-03-10T18:00:00.000Z"));

        const response = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { shipped_on: "2027-03-11" }));

        expect(response.status).toBe(201);
        expect(text((await stored(po))[0]!.shipped_on)).toBe("2027-03-11");
    });

    test("the replay hash covers shipped_on: the same key with another date answers 409", async () => {
        const po = await seedPo();
        const base = createBody(po, { shipped_on: "2027-03-05" });

        expect((await save("POST", `/${po.po_slug}/shipments`, base)).status).toBe(201);
        const other = await save("POST", `/${po.po_slug}/shipments`, { ...base, shipped_on: "2027-03-06" });

        expect(other.status).toBe(409);
        expect((await failure(other)).code).toBe("IDEMPOTENCY_CONFLICT");
        expect(await stored(po)).toHaveLength(1);
    });
});

describe("update (BR39: AC60, AC61)", () => {
    /** The AC59 shipment: ship date 2027-03-05, 35 days, created through the route. */
    const created = async () => {
        const po = await seedPo();
        const response = await save("POST", `/${po.po_slug}/shipments`, createBody(po, { shipped_on: "2027-03-05", transit_days: 35 }));
        expect(response.status).toBe(201);
        const [row] = await stored(po);
        return { po, shipment: row! };
    };

    test("AC61: without a note the change answers 422 at note and stores nothing", async () => {
        const { po, shipment } = await created();

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(shipment.revision, { shipped_on: "2027-03-07" }));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["note"] })]);
        const [row] = await stored(po);
        expect([row!.revision, text(row!.shipped_on), text(row!.eta_date)]).toEqual([shipment.revision, "2027-03-05", "2027-04-09"]);
    });

    test("AC61: with the note the save stores the date and the ETA 2027-04-11, and the history shows old → new", async () => {
        const { po, shipment } = await created();

        const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(shipment.revision, { shipped_on: "2027-03-07", note: "Supplier kirim lebih lambat" }));

        expect(response.status).toBe(200);
        const [row] = await stored(po);
        expect([text(row!.shipped_on), text(row!.eta_date), row!.revision]).toEqual(["2027-03-07", "2027-04-11", shipment.revision + 1]);
        const history = await prisma.purchaseTrackingChange.findFirstOrThrow({ where: { po_id: po.po_id, target: "SHIPMENT", operation: "UPDATE" } });
        expect(history.reason).toBe("Supplier kirim lebih lambat");
        expect(history.before).toMatchObject({ shipped_on: "2027-03-05", eta_date: "2027-04-09" });
        expect(history.after).toMatchObject({ shipped_on: "2027-03-07", eta_date: "2027-04-11" });
    });

    test("AC60: a date after today or before the PO date answers 422 at shipped_on with the exact text and changes nothing", async () => {
        const { po, shipment } = await created();

        for (const [shipped_on, message] of [["2027-03-11", AFTER_TODAY], ["2027-02-28", BEFORE_PO]] as const) {
            const response = await save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(shipment.revision, { shipped_on, note: "Ubah tanggal" }));
            expect([shipped_on, response.status]).toEqual([shipped_on, 422]);
            expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["shipped_on"], message })]);
        }
        const [row] = await stored(po);
        expect([row!.revision, text(row!.shipped_on), text(row!.eta_date)]).toEqual([shipment.revision, "2027-03-05", "2027-04-09"]);
        expect(await changeCount(po)).toBe(1);
    });

    test("BR39 boundaries on update: shipped_on equal to the PO date and equal to today pass; the day before the PO date and the day after today answer 422", async () => {
        const { po, shipment } = await created();
        const send = (shipped_on: string, revision: number) =>
            save("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, patchBody(revision, { shipped_on, note: "Ubah tanggal" }));

        const poDate = await send(PO_DATE, shipment.revision);
        expect(poDate.status).toBe(200);
        expect(text((await stored(po))[0]!.shipped_on)).toBe(PO_DATE);
        const revision = (await stored(po))[0]!.revision;
        const today = await send(TODAY, revision);
        expect(today.status).toBe(200);
        expect(text((await stored(po))[0]!.shipped_on)).toBe(TODAY);
        const afterRevision = (await stored(po))[0]!.revision;

        for (const shipped_on of ["2027-02-28", "2027-03-11"]) {
            const refused = await send(shipped_on, afterRevision);
            expect([shipped_on, refused.status]).toEqual([shipped_on, 422]);
        }
        expect(text((await stored(po))[0]!.shipped_on)).toBe(TODAY);
    });

    test("a stored date before the PO date does not block an edit that leaves the date alone", async () => {
        const po = await seedPo();
        const old = await seedShipment(po, { shipped_on: day("2027-02-20"), eta_date: day("2027-03-27"), transit_days: 35, items: [{ index: 0, qty: 60 }] });

        const response = await save("PATCH", `/${po.po_slug}/shipments/${old.slug}`, patchBody(1, { reference: "BL-1" }));

        expect(response.status).toBe(200);
        expect(text((await stored(po))[0]!.shipped_on)).toBe("2027-02-20");
    });

    test("AC61 (BR6): after Terima Fisik a changed date answers 409 and changes nothing", async () => {
        const po = await seedPo();
        const received = await seedShipment(po, {
            shipped_on: day("2027-03-05"), eta_date: day("2027-04-09"), transit_days: 35, arrived_on: day("2027-03-09"), items: [{ index: 0, qty: 60 }],
        });

        const response = await save("PATCH", `/${po.po_slug}/shipments/${received.slug}`, patchBody(1, { shipped_on: "2027-03-07", note: "Ubah tanggal" }));

        expect(response.status).toBe(409);
        expect((await failure(response)).code).toBe("SHIPMENT_ALREADY_RECEIVED");
        const [row] = await stored(po);
        expect([row!.revision, text(row!.shipped_on), text(row!.eta_date)]).toEqual([1, "2027-03-05", "2027-04-09"]);
    });
});
