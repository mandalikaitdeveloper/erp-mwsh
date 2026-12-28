import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponsePurchaseTrackingEtaHistoryListSchema } from "../../../modules/application/purchase/tracking/tracking.schema.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD } from "@erp/shared/purchase/tracking/tracking.schema";
import { cleanupTracking, day, seedItemTrackingPo, seedShipment, type TrackingPoCommon } from "./tracking.fixture.js";
import { cleanupShipping, routeShipmentSave, SHIPPER } from "./tracking.shipping.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.eta-history.test.ts
// GET /:poSlug/eta-history (PU4 T13): BR7, BR8, BR19, BR21; AC24, AC26, AC28, AB4; 401, 403, 404, paging, order.
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;
const CATEGORY_READ = [P.importRead, P.localRead, P.fragranceRead];
const tokens = { reader: "", noRead: "", importOnly: "", shipper: "" };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

beforeAll(async () => {
    tokens.reader = await token([P.trackingRead, ...CATEGORY_READ]);
    tokens.noRead = await token([...CATEGORY_READ]);
    tokens.importOnly = await token([P.trackingRead, P.importRead]);
    tokens.shipper = await token(SHIPPER.perms);
});
beforeEach(cleanupTracking);
afterEach(cleanupTracking);
afterEach(cleanupShipping);

const history = (t: string | null, poSlug: string, query = "") =>
    app.request(`${BASE}/${poSlug}/eta-history${query}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
type Entry = { kind: string; revision_no: number | null; eta_date: string; previous_eta_date: string | null; source: string; shipment: { slug: string } | null; reason: string | null; actor_email: string | null };
const entries = async (response: Response): Promise<Entry[]> => {
    const parsed = ResponsePurchaseTrackingEtaHistoryListSchema.parse((await response.json() as { data: unknown }).data);
    return parsed.items.map((item) => ({
        kind: item.kind,
        revision_no: item.revision_no,
        eta_date: item.eta_date.toISOString().slice(0, 10),
        previous_eta_date: item.previous_eta_date?.toISOString().slice(0, 10) ?? null,
        source: item.source,
        shipment: item.shipment,
        reason: item.reason,
        actor_email: item.actor_email,
    }));
};
const summary = (list: Entry[]) => list.map((entry) => [entry.kind, entry.revision_no, entry.eta_date, entry.previous_eta_date, entry.source, entry.reason]);

const seedRow = async (po: TrackingPoCommon, initial: string, latest: string) => {
    await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { expected_delivery_date: day(latest), ordered_at: new Date("2026-12-02T03:00:00Z") } });
    await prisma.purchaseTrackingPoEta.create({ data: { po_id: po.po_id, initial_eta_date: day(initial), eta_date: day(latest), version: 1, updated_by: "seed@test.local" } });
};
const amended = (po: TrackingPoCommon, at: string, before: string | null, after: string | null, reason: string | null) =>
    prisma.purchaseOrderChange.create({ data: {
        po_id: po.po_id, type: "AMENDED", reason, before: { expected_delivery_date: before }, after: { expected_delivery_date: after }, created_by: "amender@test.local", created_at: new Date(at),
    } });
const trackingRevision = (po: TrackingPoCommon, at: string, before: string, after: string, reason: string, operation: "UPDATE" | "SET" = "UPDATE") =>
    prisma.purchaseTrackingChange.create({ data: {
        po_id: po.po_id, target: "PO_ETA", target_id: po.po_id, operation, idempotency_key: crypto.randomUUID(), request_hash: "a".repeat(64), actor_id: "actor-1",
        created_by: "buyer@test.local", reason, before: { eta_date: before }, after: { eta_date: after }, response: {}, created_at: new Date(at),
    } });

describe("guards (T02)", () => {
    test("401 without a token, 403 without the tracking read key, 404 outside the category scope (AB4)", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });

        expect((await history(null, po.po_slug)).status).toBe(401);
        expect((await history(tokens.noRead, po.po_slug)).status).toBe(403);
        expect((await history(tokens.importOnly, po.po_slug)).status).toBe(404);
        expect((await history(tokens.reader, "no-such-po")).status).toBe(404);
    });

    test("a query outside the contract is 400", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });

        expect((await history(tokens.reader, po.po_slug, "?take=501")).status).toBe(400);
        expect((await history(tokens.reader, po.po_slug, "?page=0")).status).toBe(400);
    });
});

describe("AC28: the first ETA", () => {
    test("a PO with an ETA-changing AMENDED row has the `before` ETA as first ETA and the amend as a revision", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        await seedRow(po, "2027-01-08", "2027-01-12");
        await amended(po, "2026-12-10T08:00:00Z", "2027-01-08", "2027-01-12", "Supplier minta mundur");

        const list = await entries(await history(tokens.reader, po.po_slug));

        expect(summary(list)).toEqual([
            ["INITIAL", null, "2027-01-08", null, "PO", null],
            ["PO_REVISION", 1, "2027-01-12", "2027-01-08", "PO_AMEND", "Supplier minta mundur"],
        ]);
        expect(list[0]!.actor_email).toBeNull();
        expect(list[1]!.actor_email).toBe("amender@test.local");
    });

    test("a PO without an AMENDED row and ETA 2027-01-20 has first ETA 2027-01-20 and no revision", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        await seedRow(po, "2027-01-20", "2027-01-20");

        expect(summary(await entries(await history(tokens.reader, po.po_slug)))).toEqual([["INITIAL", null, "2027-01-20", null, "PO", null]]);
    });

    test("a PO without an ETA row has an empty history", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });

        const response = await history(tokens.reader, po.po_slug);

        expect(response.status).toBe(200);
        expect(await entries(response)).toEqual([]);
    });
});

describe("order and numbering", () => {
    test("a tracking revision, an amend, and a shipment revision are numbered in time order; an AMENDED row without an ETA change is left out", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        await seedRow(po, "2027-01-10", "2027-01-30");
        const shipment = await seedShipment(po, { shipped_on: day("2027-01-05"), eta_date: day("2027-01-19"), transit_days: 14, items: [{ index: 0, qty: 10 }] });
        await trackingRevision(po, "2026-12-20T08:00:00Z", "2027-01-10", "2027-01-15", "Kendala produksi");
        await amended(po, "2026-12-22T08:00:00Z", "2027-01-15", "2027-01-15", "Ganti harga");
        await prisma.purchaseTrackingChange.create({ data: {
            po_id: po.po_id, target: "SHIPMENT", target_id: shipment.id, operation: "UPDATE", idempotency_key: crypto.randomUUID(), request_hash: "b".repeat(64), actor_id: "actor-1",
            created_by: "buyer@test.local", reason: "Kapal transit ulang", before: { eta_date: "2027-01-15" }, after: { eta_date: "2027-01-19" }, response: {}, created_at: new Date("2026-12-25T08:00:00Z"),
        } });
        await amended(po, "2026-12-28T08:00:00Z", "2027-01-19", "2027-01-30", "Supplier minta mundur");

        const list = await entries(await history(tokens.reader, po.po_slug));

        expect(summary(list)).toEqual([
            ["INITIAL", null, "2027-01-10", null, "PO", null],
            ["PO_REVISION", 1, "2027-01-15", "2027-01-10", "TRACKING", "Kendala produksi"],
            ["SHIPMENT_REVISION", 2, "2027-01-19", "2027-01-15", "SHIPMENT", "Kapal transit ulang"],
            ["PO_REVISION", 3, "2027-01-30", "2027-01-19", "PO_AMEND", "Supplier minta mundur"],
        ]);
        expect(list[2]!.shipment).toMatchObject({ slug: shipment.slug });
    });

    test("the first set of a PO ETA (operation SET) is the INITIAL entry only", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        await seedRow(po, "2027-02-01", "2027-02-01");
        await prisma.purchaseTrackingChange.create({ data: {
            po_id: po.po_id, target: "PO_ETA", target_id: po.po_id, operation: "SET", idempotency_key: crypto.randomUUID(), request_hash: "c".repeat(64), actor_id: "actor-1",
            created_by: "buyer@test.local", before: undefined, after: { eta_date: "2027-02-01" }, response: {},
        } });

        expect(summary(await entries(await history(tokens.reader, po.po_slug)))).toEqual([["INITIAL", null, "2027-02-01", null, "PO", null]]);
    });

    test("a shipment save that sets its first ETA is a SHIPMENT_SET without a revision number", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        await seedRow(po, "2027-01-10", "2027-01-10");
        const shipment = await seedShipment(po, { shipped_on: day("2027-01-05"), eta_date: day("2027-01-15"), transit_days: 10, items: [{ index: 0, qty: 10 }] });
        await prisma.purchaseTrackingChange.create({ data: {
            po_id: po.po_id, target: "SHIPMENT", target_id: shipment.id, operation: "CREATE", idempotency_key: crypto.randomUUID(), request_hash: "d".repeat(64), actor_id: "actor-1",
            created_by: "buyer@test.local", before: undefined, after: { eta_date: "2027-01-15" }, response: {},
        } });

        const list = await entries(await history(tokens.reader, po.po_slug));

        expect(list.map((entry) => [entry.kind, entry.revision_no, entry.eta_date])).toEqual([["INITIAL", null, "2027-01-10"], ["SHIPMENT_SET", null, "2027-01-15"]]);
    });

    test("paging: take 2 gives the first two entries, page 2 the rest, and total counts all", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        await seedRow(po, "2027-01-10", "2027-01-24");
        await trackingRevision(po, "2026-12-20T08:00:00Z", "2027-01-10", "2027-01-15", "R1");
        await trackingRevision(po, "2026-12-21T08:00:00Z", "2027-01-15", "2027-01-20", "R2");
        await trackingRevision(po, "2026-12-22T08:00:00Z", "2027-01-20", "2027-01-24", "R3");

        const page1 = await history(tokens.reader, po.po_slug, "?page=1&take=2");
        const page2 = await history(tokens.reader, po.po_slug, "?page=2&take=2");

        const body1 = (await page1.clone().json() as { data: { total: number; page: number; take: number } }).data;
        expect([body1.total, body1.page, body1.take]).toEqual([4, 1, 2]);
        expect((await entries(page1)).map((entry) => entry.reason)).toEqual([null, "R1"]);
        expect((await entries(page2)).map((entry) => [entry.revision_no, entry.reason])).toEqual([[2, "R2"], [3, "R3"]]);
    });
});

describe("AC24: a shipment save that changes the transit days", () => {
    test("the history shows the shipment ETA revision with the note", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        await seedRow(po, "2027-01-10", "2027-01-10");
        const shipment = await seedShipment(po, { shipped_on: day("2027-01-05"), eta_date: day("2027-01-15"), transit_days: 10, items: [{ index: 0, qty: 60 }] });
        const sent = await routeShipmentSave("PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, { idempotency_key: crypto.randomUUID(), expected_revision: shipment.revision, transit_days: 14, note: "Kapal transit ulang" });
        const form = new FormData();
        form.set("payload", JSON.stringify(sent.payload));
        for (const file of sent.files?.sj_files ?? []) form.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, file);
        // PU4 BR10: a shipment save needs one Packing List file (the helper adds it).
        for (const file of sent.files?.packing_list_files ?? []) form.append(PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, file);

        const saved = await app.request(`${BASE}/${po.po_slug}/shipments/${shipment.slug}`, { method: "PATCH", headers: { Authorization: `Bearer ${tokens.shipper}` }, body: form });

        expect(saved.status).toBe(200);
        const list = await entries(await history(tokens.reader, po.po_slug));
        expect(summary(list).slice(1)).toEqual([["SHIPMENT_REVISION", 1, "2027-01-19", "2027-01-15", "SHIPMENT", "Kapal transit ulang"]]);
        expect(list[1]!.shipment).toMatchObject({ slug: shipment.slug });
        expect(list[1]!.actor_email).not.toBeNull();
    });
});
