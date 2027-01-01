import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { Prisma } from "@prisma/client";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import {
    ResponsePurchaseTrackingBatchSchema,
    ResponsePurchaseTrackingChangeListSchema,
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingListSchema,
    ResponsePurchaseTrackingProductionSchema,
    ResponsePurchaseTrackingShipmentListSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "../../../modules/application/purchase/tracking/tracking.schema.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { pdfFile } from "../../qc/incoming/incoming.fixture.js";
import { PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD } from "@erp/shared/purchase/tracking/tracking.schema";
import type { ArrivalFilesInput } from "../../../modules/application/qc/incoming/internal/incoming-arrival-files.shared.js";
import { cleanupTracking, day, seedItemTrackingPo, seedProduction, seedShipment, type TrackingPoCommon as TrackingPoFixture } from "./tracking.fixture.js";

// S4-2b T9: every PO of this file is an item PO (BR3 hides an old-row PO; the shipment save answers 404 for it, BR28).
import { cleanupShipping, routeShipmentSave, SHIPPER } from "./tracking.shipping.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.routes.test.ts
// Covers AC7–AC8, AC15, AC17, AC20, AC34–AC35, AB4–AB5 and the 401, 403, 404, 409 and 422 paths of the eight routes (T9).
const BASE = "/api/app/purchase/tracking";
const PO_BASE = "/api/app/purchase/po";
const ALL_PERMS = getAllPermissions().map((permission) => permission.key);
const P = PERMISSIONS.purchase;
const CATEGORY_READ = [P.importRead, P.localRead, P.fragranceRead];

const tokens = { super: "", none: "", poOnly: "", reader: "", writer: "", localReader: "", localWriter: "", noCategory: "" };
const token = (perms: string[], is_system = false, sub = TEST_STAFF_ID) =>
    encryptAccess({ sub, role: is_system ? "superadmin" : "staff", perms, is_system, email: is_system ? "superadmin@test.local" : "staff@test.local" });

beforeAll(async () => {
    tokens.super = await token(ALL_PERMS, true, TEST_SUPERADMIN_ID);
    tokens.none = await token([]);
    // PO read only: ordinary Purchase access without a tracking grant (AC15, AC16).
    tokens.poOnly = await token(CATEGORY_READ);
    tokens.reader = await token([P.trackingRead, ...CATEGORY_READ]);
    // The writer also holds the keys of a save with documents (BR36): the QC create key and the receive keys.
    tokens.writer = await token([P.trackingRead, P.trackingWrite, ...CATEGORY_READ, ...SHIPPER.perms.filter((perm) => !perm.startsWith("purchase:tracking") && !CATEGORY_READ.includes(perm as (typeof CATEGORY_READ)[number]))]);
    tokens.localReader = await token([P.trackingRead, P.localRead]);
    tokens.localWriter = await token([P.trackingRead, P.trackingWrite, P.localRead]);
    tokens.noCategory = await token([P.trackingRead, P.trackingWrite]);
});

beforeEach(cleanupTracking);
afterEach(cleanupTracking);
afterEach(cleanupShipping);

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ Authorization: `Bearer ${t}`, "content-type": "application/json" });
const get = (t: string, path: string) => app.request(`${BASE}${path}`, { headers: auth(t) });
// The shipment save is multipart (shipment-arrival api.md): the payload goes in the `payload` part, without files here.
const isShipmentSave = (method: string, path: string): boolean => (method === "POST" || method === "PATCH") && /\/shipments(\/[^/]+)?$/.test(path);
const multipart = (payload: Record<string, unknown>, files: ArrivalFilesInput | null = null): FormData => {
    const data = new FormData();
    data.set("payload", JSON.stringify(payload));
    for (const file of files?.sj_files ?? []) data.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, file);
    for (const file of files?.packing_list_files ?? []) data.append(PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, file);
    return data;
};
// Since BR36 and BR37 a shipment save carries a document and a finished item: `routeShipmentSave` adds both (the production is
// finished and one Surat Jalan file plus a destination are sent), so each case below reaches its own rule.
const send = async (t: string, method: string, path: string, payload: Record<string, unknown>) => {
    if (!isShipmentSave(method, path)) return app.request(`${BASE}${path}`, { method, headers: json(t), body: JSON.stringify(payload) });
    const save = await routeShipmentSave(method, path, payload);
    return app.request(`${BASE}${path}`, { method, headers: auth(t), body: multipart(save.payload, save.files) });
};
const key = (): string => crypto.randomUUID();
const body = async <T>(response: Response): Promise<T> => (await response.json() as { data: T }).data;
const errorBody = async (response: Response) => await response.json() as { success: boolean; code?: string; message?: string };

const productionBody = (over: Record<string, unknown> = {}) => ({ idempotency_key: key(), expected_revision: 0, stage: "IN_PRODUCTION", ...over });
const shipmentBody = (po: TrackingPoFixture, qty: number, over: Record<string, unknown> = {}) => ({
    idempotency_key: key(),
    transport_method: "SEA",
    items: [{ po_item_slug: po.po_item_slugs[0], quantity: qty }],
    ...over,
});

const activityCount = (needle: string) => prisma.loggingActivity.count({ where: { description: { contains: needle } } });

describe("401 and 403 on every route", () => {
    test("401 without a token on all eight routes", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { items: [{ index: 0, qty: 10 }] });
        const requests: Array<[string, string]> = [
            ["GET", ""],
            ["GET", `/${po.po_slug}`],
            ["GET", `/${po.po_slug}/shipments`],
            ["GET", `/${po.po_slug}/shipments/${shipment.slug}`],
            ["GET", `/${po.po_slug}/changes`],
            ["PUT", `/${po.po_slug}/items/${po.po_item_slugs[0]}/production`],
            ["POST", `/${po.po_slug}/shipments`],
            ["PATCH", `/${po.po_slug}/shipments/${shipment.slug}`],
        ];

        for (const [method, path] of requests) {
            expect([method, (await app.request(`${BASE}${path}`, { method })).status]).toEqual([method, 401]);
        }
    });

    test("AC15: a user with PO read only gets 403 on every tracking route", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { items: [{ index: 0, qty: 10 }] });
        const requests: Array<[string, string, Record<string, unknown> | undefined]> = [
            ["GET", "", undefined],
            ["GET", `/${po.po_slug}`, undefined],
            ["GET", `/${po.po_slug}/shipments`, undefined],
            ["GET", `/${po.po_slug}/shipments/${shipment.slug}`, undefined],
            ["GET", `/${po.po_slug}/changes`, undefined],
            ["PUT", `/${po.po_slug}/items/${po.po_item_slugs[0]}/production`, productionBody()],
            ["POST", `/${po.po_slug}/shipments`, shipmentBody(po, 5)],
            ["PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, { idempotency_key: key(), expected_revision: 1, transit_days: 58 }],
        ];

        for (const t of [tokens.poOnly, tokens.none]) {
            for (const [method, path, payload] of requests) {
                const response = payload ? await send(t, method, path, payload) : await app.request(`${BASE}${path}`, { method, headers: json(t) });
                expect([method, path, response.status]).toEqual([method, path, 403]);
            }
        }
        expect(await prisma.purchaseTrackingChange.count()).toBe(0);
    });

    test("AC8: a reader without the write grant gets 403 on the three writes and nothing changes", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { eta_date: day("2026-01-20"), items: [{ index: 0, qty: 10 }] });

        expect((await send(tokens.reader, "PUT", `/${po.po_slug}/items/${po.po_item_slugs[0]}/production`, productionBody())).status).toBe(403);
        expect((await send(tokens.reader, "POST", `/${po.po_slug}/shipments`, shipmentBody(po, 5))).status).toBe(403);
        expect((await send(tokens.reader, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, { idempotency_key: key(), expected_revision: 1, transit_days: 58 })).status).toBe(403);
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).revision).toBe(1);
        expect(await prisma.purchaseTrackingChange.count()).toBe(0);
    });

    test("tracking grants without any PO category read grant get 403 on list, detail and writes", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });

        expect((await get(tokens.noCategory, "")).status).toBe(403);
        expect((await get(tokens.noCategory, `/${po.po_slug}`)).status).toBe(403);
        expect((await send(tokens.noCategory, "POST", `/${po.po_slug}/shipments`, shipmentBody(po, 5))).status).toBe(403);
    });
});

describe("reads: AC20 envelope, scope and paging", () => {
    test("AC20: authorized readers get the documented payloads in the standard envelope", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-20"), items: [{ index: 0, qty: 600 }] });
        await seedProduction(po, 0);
        await prisma.purchaseTrackingChange.create({
            data: {
                po_id: po.po_id, target: "SHIPMENT", target_id: shipment.id, operation: "CREATE", idempotency_key: key(), request_hash: "a".repeat(64),
                actor_id: "actor", created_by: "a@test.local", after: { eta: "2026-01-20" }, response: {},
            },
        });

        const list = await get(tokens.reader, "");
        expect(list.status).toBe(200);
        expect(((await list.clone().json()) as { status: string }).status).toBe("success");
        const listData = ResponsePurchaseTrackingListSchema.parse(await body(list));
        expect(listData.items.map((row) => row.slug)).toEqual([po.po_slug]);

        const detail = await get(tokens.reader, `/${po.po_slug}`);
        expect(detail.status).toBe(200);
        expect(ResponsePurchaseTrackingDetailSchema.parse(await body(detail)).items[0]).toMatchObject({ shipped_qty: 600, remaining_to_ship_qty: 400 });

        const shipments = await get(tokens.reader, `/${po.po_slug}/shipments`);
        expect(shipments.status).toBe(200);
        expect(ResponsePurchaseTrackingShipmentListSchema.parse(await body(shipments)).total).toBe(1);
        const one = await get(tokens.reader, `/${po.po_slug}/shipments/${shipment.slug}`);
        expect(one.status).toBe(200);
        expect(ResponsePurchaseTrackingShipmentSchema.parse(await body(one)).slug).toBe(shipment.slug);
        const changes = await get(tokens.reader, `/${po.po_slug}/changes`);
        expect(changes.status).toBe(200);
        expect(ResponsePurchaseTrackingChangeListSchema.parse(await body(changes)).total).toBe(1);
        expect((await get(tokens.super, `/${po.po_slug}`)).status).toBe(200);
    });

    test("L2: the raw HTTP change entry carries no stored response or request hash (Zod parsing would strip them)", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        await prisma.purchaseTrackingChange.create({
            data: {
                po_id: po.po_id, target: "SHIPMENT", target_id: "t-1", operation: "CREATE", idempotency_key: key(), request_hash: "f".repeat(64),
                actor_id: "actor", created_by: "a@test.local", after: { eta: "x" }, response: { secret_marker: "RESPONSE-COPY" },
            },
        });

        const response = await get(tokens.reader, `/${po.po_slug}/changes`);
        const raw = await response.text();
        const entry = (JSON.parse(raw) as { data: { items: Array<Record<string, unknown>> } }).data.items[0]!;

        expect(response.status).toBe(200);
        expect(Object.keys(entry).sort()).toEqual(["act_as_target_email", "actor_email", "after", "before", "created_at", "id", "operation", "reason", "target", "target_id"]);
        expect(raw).not.toContain("request_hash");
        expect(raw).not.toContain("RESPONSE-COPY");
        expect(raw).not.toContain("f".repeat(64));
    });

    test("AC7 and AB4: a reader of local POs cannot reach an import PO; lists and counts omit it", async () => {
        const importPo = await seedItemTrackingPo({ quantities: [100], category: "IMPORT" });
        const localPo = await seedItemTrackingPo({ quantities: [100], category: "LOCAL" });
        const shipment = await seedShipment(importPo, { items: [{ index: 0, qty: 10 }] });

        for (const path of [`/${importPo.po_slug}`, `/${importPo.po_slug}/shipments`, `/${importPo.po_slug}/shipments/${shipment.slug}`, `/${importPo.po_slug}/changes`]) {
            expect([path, (await get(tokens.localReader, path)).status]).toEqual([path, 404]);
        }
        const list = await body<{ items: Array<{ slug: string }>; total: number }>(await get(tokens.localReader, ""));
        expect(list.items.map((row) => row.slug)).toEqual([localPo.po_slug]);
        expect(list.total).toBe(1);
        const filtered = await body<{ items: unknown[]; total: number }>(await get(tokens.localReader, "?category=IMPORT"));
        expect(filtered).toMatchObject({ items: [], total: 0 });
        expect((await send(tokens.localWriter, "POST", `/${importPo.po_slug}/shipments`, shipmentBody(importPo, 5))).status).toBe(404);
        expect((await send(tokens.localWriter, "PATCH", `/${importPo.po_slug}/shipments/${shipment.slug}`, { idempotency_key: key(), expected_revision: 1, transit_days: 58 })).status).toBe(404);
        expect((await send(tokens.localWriter, "PUT", `/${importPo.po_slug}/items/${importPo.po_item_slugs[0]}/production`, productionBody())).status).toBe(404);
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: importPo.po_id } })).toBe(1);
    });

    test("M5 (AB4): category scope applies before paging - a newer inaccessible PO does not hide the accessible one on a one-row page", async () => {
        const accessible = await seedItemTrackingPo({ quantities: [100], category: "LOCAL", po_date: day("2026-01-01") });
        await seedShipment(accessible, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 40 }] });
        const hidden = await seedItemTrackingPo({ quantities: [900], category: "IMPORT", po_date: day("2026-01-05") });
        await seedShipment(hidden, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 700 }] });

        const page = await body<{ items: Array<{ slug: string; totals: Array<{ ordered_qty: number; shipped_qty: number | null }> }>; total: number; page: number; take: number }>(
            await get(tokens.localReader, "?take=1&page=1"),
        );
        const second = await body<{ items: unknown[]; total: number }>(await get(tokens.localReader, "?take=1&page=2"));

        // Post-pagination filtering would return the import PO first (newer), then drop it: an empty page and total 2.
        expect(page.items.map((row) => row.slug)).toEqual([accessible.po_slug]);
        expect(page.total).toBe(1);
        expect(page).toMatchObject({ page: 1, take: 1 });
        // Totals are those of the accessible PO only: none of the hidden PO's 900 ordered or 700 shipped.
        expect(page.items[0]?.totals).toEqual([expect.objectContaining({ ordered_qty: 100, shipped_qty: 40 })]);
        expect(second).toMatchObject({ items: [], total: 1 });
    });

    test("404 for a missing PO, a draft, a pending PO and a shipment of another PO", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const draft = await seedItemTrackingPo({ quantities: [100], status: "DRAFT" });
        const pending = await seedItemTrackingPo({ quantities: [100], status: "PENDING_APPROVAL" });
        const other = await seedItemTrackingPo({ quantities: [100] });
        const foreign = await seedShipment(other, { items: [{ index: 0, qty: 1 }] });

        for (const path of ["/missing-po", `/${draft.po_slug}`, `/${pending.po_slug}`, `/${po.po_slug}/shipments/${foreign.slug}`, `/${po.po_slug}/shipments/missing`, "/missing-po/changes"]) {
            expect([path, (await get(tokens.reader, path)).status]).toEqual([path, 404]);
        }
    });

    test("400 for an incompatible tab and status, bad paging and unknown query keys", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });

        for (const path of [
            "?tab=active&status=CANCELLED", "?tab=history&status=ORDERED", "?tab=other",
            // PU4 api.md → Query: a tracking status or an indicator outside its tab is a 400.
            "?tab=active&tracking_status=COMPLETED", "?tab=history&tracking_status=IN_TRANSIT", "?tab=history&indicator=OVERDUE", "?indicator=ON_SCHEDULE", "?category=OTHER", "?take=501", "?take=0", "?page=0",
            "?page=abc", "?foo=1", `?search=${"x".repeat(101)}`,
            `/${po.po_slug}/shipments?take=501`, `/${po.po_slug}/shipments?sort=asc`, `/${po.po_slug}/changes?page=0`,
            `/${po.po_slug}/changes?take=501`,
        ]) {
            expect([path, (await get(tokens.reader, path)).status]).toEqual([path, 400]);
        }
        expect((await get(tokens.reader, "?tab=history&status=CANCELLED")).status).toBe(200);
        // PU4 BR1: the tab `active` also accepts RECEIVED, a PO that is fully received but not Selesai yet.
        expect((await get(tokens.reader, "?tab=active&status=RECEIVED")).status).toBe(200);
        expect((await get(tokens.reader, "?tab=active&tracking_status=FULLY_RECEIVED&indicator=OVERDUE")).status).toBe(200);
        expect((await get(tokens.reader, "?tab=history&tracking_status=COMPLETED")).status).toBe(200);
        expect((await get(tokens.reader, "?search=%20%20")).status).toBe(200);
        // Blank slug parameters are rejected by the shared param schema.
        expect((await get(tokens.reader, "/%20")).status).toBe(400);
    });

    test("AC9, BR5: the list, shipments, and changes answer 200 at take 500 and echo it", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });

        for (const path of ["?take=500", `/${po.po_slug}/shipments?take=500`, `/${po.po_slug}/changes?take=500`]) {
            const response = await get(tokens.reader, path);

            expect([path, response.status]).toEqual([path, 200]);
            expect(((await response.json()) as { data: { take: number } }).data.take).toBe(500);
        }
    });

    test("the shipment list and change list page in a fixed order", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const older = await seedShipment(po, { created_at: new Date("2026-01-01T00:00:00.000Z"), items: [{ index: 0, qty: 1 }] });
        const newer = await seedShipment(po, { created_at: new Date("2026-01-02T00:00:00.000Z"), items: [{ index: 0, qty: 1 }] });
        for (const [index, at] of ["2026-01-01", "2026-01-02", "2026-01-03"].entries()) {
            await prisma.purchaseTrackingChange.create({
                data: {
                    po_id: po.po_id, target: "SHIPMENT", target_id: older.id, operation: "UPDATE", idempotency_key: key(), request_hash: "b".repeat(64),
                    actor_id: "actor", created_by: "a@test.local", reason: `r${index}`, after: {}, response: {}, created_at: new Date(`${at}T00:00:00.000Z`),
                },
            });
        }

        const shipments = await body<{ items: Array<{ slug: string }>; total: number; page: number; take: number }>(await get(tokens.reader, `/${po.po_slug}/shipments?page=1&take=1`));
        const changes = await body<{ items: Array<{ reason: string }>; total: number }>(await get(tokens.reader, `/${po.po_slug}/changes?page=2&take=2`));

        expect(shipments).toMatchObject({ total: 2, page: 1, take: 1 });
        expect(shipments.items.map((item) => item.slug)).toEqual([newer.slug]);
        expect(changes.items.map((item) => item.reason)).toEqual(["r0"]);
        expect(changes.total).toBe(3);
    });

    test("AC35: the tracker has no export route", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });

        for (const path of ["/export", "/export.csv", "/csv", `/${po.po_slug}/export`, `/${po.po_slug}/shipments/export`, "/report"]) {
            const response = await get(tokens.super, path);
            expect([path, response.status]).toEqual([path, 404]);
            expect(response.headers.get("content-type") ?? "").not.toContain("csv");
        }
    });
});

describe("PUT /:poSlug/items/:poItemSlug/production", () => {
    test("BR17: a body with planned_finish_date is 422 (strict) and stores nothing", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const path = `/${po.po_slug}/items/${po.po_item_slugs[0]}/production`;

        const response = await send(tokens.writer, "PUT", path, productionBody({ planned_start_date: "2027-03-05", production_days: 30, planned_finish_date: "2027-12-31" }));

        expect(response.status).toBe(422);
        expect(await prisma.purchaseTrackingProduction.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("200 with the saved resource, 200 on an identical retry with one activity log, 409 for another body", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const path = `/${po.po_slug}/items/${po.po_item_slugs[0]}/production`;
        const payload = productionBody({ production_days: 18, blocker_note: "Rahasia catatan kendala" });

        const first = await send(tokens.writer, "PUT", path, payload);
        expect(first.status).toBe(200);
        const saved = ResponsePurchaseTrackingProductionSchema.parse(await body(first));
        expect(saved).toMatchObject({ po_item_slug: po.po_item_slugs[0], stage: "IN_PRODUCTION", revision: 1 });
        const retry = await send(tokens.writer, "PUT", path, payload);
        expect(retry.status).toBe(200);
        expect(ResponsePurchaseTrackingProductionSchema.parse(await body(retry))).toEqual(saved);

        expect(await activityCount(`PO ${po.po_slug} item ${po.po_item_slugs[0]}`)).toBe(1);
        // The operational event is minimal: no notes or dates.
        const [event] = await prisma.loggingActivity.findMany({ where: { description: { contains: po.po_slug } } });
        expect(event?.description).not.toContain("Rahasia");
        expect(event?.description).not.toContain("2026-01-20");
        expect((await send(tokens.writer, "PUT", path, { ...payload, stage: "READY_TO_SHIP" })).status).toBe(409);
        expect(await errorBody(await send(tokens.writer, "PUT", path, { ...payload, stage: "READY_TO_SHIP" }))).toMatchObject({ success: false, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("409 STALE_VERSION, 422 for invalid bodies, 404 for unknown PO or item", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const other = await seedItemTrackingPo({ quantities: [100] });
        const path = `/${po.po_slug}/items/${po.po_item_slugs[0]}/production`;
        await send(tokens.writer, "PUT", path, productionBody());

        const stale = await send(tokens.writer, "PUT", path, productionBody({ expected_revision: 0 }));
        expect(stale.status).toBe(409);
        expect(await errorBody(stale)).toMatchObject({ code: "STALE_VERSION" });
        for (const invalid of [
            { idempotency_key: undefined }, { idempotency_key: "not-a-uuid" }, { expected_revision: -1 }, { expected_revision: undefined },
            { stage: "DONE" }, { planned_start_date: "2026-02-30" }, { planned_start_date: "2026-02-10", production_days: -1 },
            { blocker_note: "" }, { unknown_field: 1 }, { reason: "x".repeat(501) },
            // AC22: days 0 and 1000 are outside 1-999. A date field is refused since BR35 (the system sets the dates).
            { production_days: 0 }, { production_days: 1000 }, { planned_start_date: "2027-03-05", production_days: 30 },
        ]) {
            const response = await send(tokens.writer, "PUT", path, { ...productionBody({ expected_revision: 1 }), ...invalid });
            expect([JSON.stringify(invalid), response.status]).toEqual([JSON.stringify(invalid), 422]);
        }
        // AC22: the 422 names the field production_days.
        for (const days of [{ production_days: 0 }, { production_days: 1000 }]) {
            const response = await send(tokens.writer, "PUT", path, { ...productionBody({ expected_revision: 1 }), ...days });
            const body = await response.json() as { details?: Array<{ path: unknown[] }> };
            expect([JSON.stringify(days), body.details?.map((detail) => detail.path)]).toEqual([JSON.stringify(days), [["production_days"]]]);
        }
        expect((await send(tokens.writer, "PUT", `/${po.po_slug}/items/${other.po_item_slugs[0]}/production`, productionBody())).status).toBe(404);
        expect((await send(tokens.writer, "PUT", `/${po.po_slug}/items/missing/production`, productionBody())).status).toBe(404);
        expect((await send(tokens.writer, "PUT", `/missing-po/items/${po.po_item_slugs[0]}/production`, productionBody())).status).toBe(404);
        expect((await send(tokens.writer, "PUT", `/${po.po_slug}/items/%20/production`, productionBody())).status).toBe(400);
    });

    test("AC34 and a completed PO: 409 PO_NOT_EDITABLE for cancelled, 422 REASON_REQUIRED for completed without a reason", async () => {
        const cancelled = await seedItemTrackingPo({ quantities: [100], status: "CANCELLED" });
        const completed = await seedItemTrackingPo({ quantities: [100, 100], status: "RECEIVED" });
        await seedProduction(completed, 0, { stage: "WAITING" });

        const rejected = await send(tokens.writer, "PUT", `/${cancelled.po_slug}/items/${cancelled.po_item_slugs[0]}/production`, productionBody({ reason: "x" }));
        expect(rejected.status).toBe(409);
        expect(await errorBody(rejected)).toMatchObject({ code: "PO_NOT_EDITABLE" });
        const noReason = await send(tokens.writer, "PUT", `/${completed.po_slug}/items/${completed.po_item_slugs[0]}/production`, productionBody({ expected_revision: 1 }));
        expect(noReason.status).toBe(422);
        // AC4: the message names "Catatan", not "Alasan".
        expect(await errorBody(noReason)).toMatchObject({ code: "REASON_REQUIRED", message: "Catatan wajib diisi untuk koreksi PO Tracking yang sudah selesai" });
        expect((await send(tokens.writer, "PUT", `/${completed.po_slug}/items/${completed.po_item_slugs[0]}/production`, productionBody({ expected_revision: 1, reason: "Koreksi tahap" }))).status).toBe(200);
        // C1: a first progress record on a completed PO is not a correction.
        const first = await send(tokens.writer, "PUT", `/${completed.po_slug}/items/${completed.po_item_slugs[1]}/production`, productionBody({ reason: "Catat tahap" }));
        expect(first.status).toBe(409);
        expect(await errorBody(first)).toMatchObject({ code: "PO_NOT_EDITABLE" });
    });
});

describe("POST /:poSlug/shipments", () => {
    test("AC3: 201 once, 200 on an identical retry with one activity log, 409 for another body", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const payload = shipmentBody(po, 600, { transit_days: 18, reference: "RAHASIA-REF-1" });

        const first = await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, payload);
        expect(first.status).toBe(201);
        const firstBody = await body<unknown>(first);
        const created = ResponsePurchaseTrackingShipmentSchema.parse(firstBody);
        expect(created).toMatchObject({ po_slug: po.po_slug, revision: 1, is_shipped: true, reference: "RAHASIA-REF-1" });
        const retry = await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, payload);
        expect(retry.status).toBe(200);
        // L3: the replay returns the first DTO unchanged, not only the same slug.
        expect(await body(retry)).toEqual(firstBody);

        expect(await activityCount(created.slug)).toBe(1);
        const [event] = await prisma.loggingActivity.findMany({ where: { description: { contains: created.slug } } });
        expect(event?.description).not.toContain("RAHASIA");
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(1);
        const conflict = await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, { ...payload, transport_method: "AIR" });
        expect(conflict.status).toBe(409);
        expect(await errorBody(conflict)).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    });

    test("L3: the same actor and key on another PO is a separate command with its own effect", async () => {
        const first = await seedItemTrackingPo({ quantities: [100] });
        const second = await seedItemTrackingPo({ quantities: [100] });
        const sharedKey = key();

        const a = await send(tokens.writer, "POST", `/${first.po_slug}/shipments`, shipmentBody(first, 5, { idempotency_key: sharedKey }));
        const b = await send(tokens.writer, "POST", `/${second.po_slug}/shipments`, shipmentBody(second, 7, { idempotency_key: sharedKey }));

        expect([a.status, b.status]).toEqual([201, 201]);
        const created = [await body<{ slug: string; po_slug: string }>(a), await body<{ slug: string; po_slug: string }>(b)];
        expect(created[0]!.slug).not.toBe(created[1]!.slug);
        expect(created.map((row) => row.po_slug)).toEqual([first.po_slug, second.po_slug]);
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: { in: [first.po_id, second.po_id] } } })).toBe(2);
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: { in: [first.po_id, second.po_id] } } })).toBe(2);
    });

    test("AC2, AC12, AC24 and AC34: 409 for draft and cancelled POs, 404 for a foreign item, 422 for a missing reason", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const other = await seedItemTrackingPo({ quantities: [100] });
        const draft = await seedItemTrackingPo({ quantities: [100], status: "DRAFT" });
        const cancelled = await seedItemTrackingPo({ quantities: [100], status: "CANCELLED" });

        expect((await send(tokens.writer, "POST", `/${draft.po_slug}/shipments`, shipmentBody(draft, 5))).status).toBe(409);
        const afterCancel = await send(tokens.writer, "POST", `/${cancelled.po_slug}/shipments`, shipmentBody(cancelled, 5));
        expect(afterCancel.status).toBe(409);
        expect(await errorBody(afterCancel)).toMatchObject({ code: "PO_NOT_EDITABLE" });
        expect((await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, shipmentBody(po, 5, { items: [{ po_item_slug: other.po_item_slugs[0], quantity: 5 }] }))).status).toBe(404);
        // BR31 replaces the BR16 reason: a quantity above the shippable quantity is refused with or without a reason.
        const noReason = await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, shipmentBody(po, 1025));
        expect(noReason.status).toBe(422);
        expect(await errorBody(noReason)).toMatchObject({
            code: "VALIDATION_ERROR",
            details: [expect.objectContaining({ path: ["items", 0, "quantity"], message: "Kuantitas melebihi sisa yang dapat dikirim (1000)" })],
        });
        expect((await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, shipmentBody(po, 1025, { note: "Bonus supplier" }))).status).toBe(422);
        expect((await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, shipmentBody(po, 1000))).status).toBe(201);
        expect((await send(tokens.writer, "POST", "/missing-po/shipments", shipmentBody(po, 5))).status).toBe(404);
    });

    test("422 for invalid bodies and 400 for a blank PO slug", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const path = `/${po.po_slug}/shipments`;

        for (const invalid of [
            { idempotency_key: undefined }, { transport_method: "" }, { transport_method: "x".repeat(31) }, { items: [] }, { items: undefined },
            { items: [{ po_item_slug: po.po_item_slugs[0], quantity: 0 }] }, { items: [{ po_item_slug: po.po_item_slugs[0], quantity: 1.005 }] },
            { items: [{ po_item_slug: po.po_item_slugs[0], quantity: 1_000_000_001 }] },
            { items: [{ po_item_slug: po.po_item_slugs[0], quantity: 1 }, { po_item_slug: po.po_item_slugs[0], quantity: 2 }] },
            { eta_date: "10-01-2026" }, { status: "SHIPPED" }, { reference: "" },
        ]) {
            const response = await send(tokens.writer, "POST", path, { ...shipmentBody(po, 5), ...invalid });
            expect([JSON.stringify(invalid), response.status]).toEqual([JSON.stringify(invalid), 422]);
        }
        expect((await send(tokens.writer, "POST", "/%20/shipments", shipmentBody(po, 5))).status).toBe(400);
        expect(await prisma.purchaseTrackingShipment.count()).toBe(0);
    });

    test("Q3: a create body with arrived_on answers 422 VALIDATION_ERROR and writes no shipment", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });

        for (const arrived_on of ["2026-01-09", null]) {
            const response = await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, shipmentBody(po, 5, { arrived_on }));
            expect([String(arrived_on), response.status]).toEqual([String(arrived_on), 422]);
            expect(await errorBody(response)).toMatchObject({ code: "VALIDATION_ERROR" });
        }

        expect(await prisma.purchaseTrackingShipment.count()).toBe(0);
        expect(await prisma.qCIncoming.count({ where: { po_id: po.po_id } })).toBe(0);
    });
});

describe("PATCH /:poSlug/shipments/:shipmentSlug", () => {
    test("a retry over the release: a first response without count_result still replays (S11, lot-inspection BR32)", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-20"), transit_days: 18, items: [{ index: 0, qty: 600 }] });
        const path = `/${po.po_slug}/shipments/${shipment.slug}`;
        const payload = { idempotency_key: key(), expected_revision: 1, transit_days: 17, note: "Jadwal maju" };
        const firstBody = await body<unknown>(await send(tokens.writer, "PATCH", path, payload));
        // The stored response gets its shape from before the count result.
        const stored = await prisma.purchaseTrackingChange.findFirstOrThrow({ where: { po_id: po.po_id, idempotency_key: payload.idempotency_key } });
        const legacy = JSON.stringify(stored.response).replaceAll(',"count_result":null', "").replaceAll('"count_result":null,', "");
        expect(legacy).not.toContain("count_result");
        await prisma.purchaseTrackingChange.update({ where: { id: stored.id }, data: { response: JSON.parse(legacy) as Prisma.InputJsonObject } });

        const replay = await send(tokens.writer, "PATCH", path, payload);

        expect(replay.status).toBe(200);
        expect(await body(replay)).toEqual(firstBody);
    });

    test("AC13, AC19: 200 with the new revision, activity log once, 409 STALE_VERSION on the old revision", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-20"), transit_days: 18, items: [{ index: 0, qty: 600 }] });
        const path = `/${po.po_slug}/shipments/${shipment.slug}`;
        const payload = { idempotency_key: key(), expected_revision: 1, transit_days: 17, note: "Jadwal maju" };

        const first = await send(tokens.writer, "PATCH", path, payload);
        expect(first.status).toBe(200);
        const firstBody = await body<unknown>(first);
        expect(ResponsePurchaseTrackingShipmentSchema.parse(firstBody)).toMatchObject({ revision: 2, arrived_on: null });
        const replay = await send(tokens.writer, "PATCH", path, payload);
        expect(replay.status).toBe(200);
        // L3: the replay returns the first DTO unchanged.
        expect(await body(replay)).toEqual(firstBody);
        expect(await activityCount(`Updated tracking shipment ${shipment.slug}`)).toBe(1);
        const stale = await send(tokens.writer, "PATCH", path, { idempotency_key: key(), expected_revision: 1, transit_days: 30 });
        expect(stale.status).toBe(409);
        expect(await errorBody(stale)).toMatchObject({ code: "STALE_VERSION" });
        const conflict = await send(tokens.writer, "PATCH", path, { ...payload, transit_days: 16 });
        expect(conflict.status).toBe(409);
        expect(await errorBody(conflict)).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    });

    test("M7 (F6): the activity events are minimal, name the actor, and replays and rejections add none", async () => {
        const active = await seedItemTrackingPo({ quantities: [100, 100] });
        const itemPo = await seedItemTrackingPo({ quantities: [100] });
        const completed = await seedItemTrackingPo({ quantities: [100], status: "RECEIVED" });
        const done = await seedShipment(completed, { shipped_on: day("2026-01-02"), arrived_on: day("2026-01-09"), items: [{ index: 0, qty: 100 }] });
        const secrets = ["NOTE-RAHASIA-1", "REF-RAHASIA-2", "REASON-RAHASIA-3", "2026-01-20"];
        // The baseline is the latest activity id of ANY actor before the first request. Every later record counts when
        // it belongs to the actor OR names one of the fixture POs, so an extra event written under the wrong actor
        // cannot hide from the check (code review R2 and R3). The expected list below holds the actor's three events.
        const actor = "staff@test.local";
        const baseline = (await prisma.loggingActivity.findFirst({ orderBy: { id: "desc" }, select: { id: true } }))?.id ?? 0;
        const events = async () => (await prisma.loggingActivity.findMany({
            where: {
                id: { gt: baseline },
                OR: [{ email: actor }, { description: { contains: active.po_slug } }, { description: { contains: itemPo.po_slug } }, { description: { contains: completed.po_slug } }],
            },
            orderBy: { id: "asc" },
        })).map((row) => ({ email: row.email, activity: row.activity, description: row.description }));

        const productionPayload = productionBody({ blocker_note: secrets[0], production_days: 18 });
        const productionPath = `/${itemPo.po_slug}/items/${itemPo.po_item_slugs[0]}/production`;
        expect((await send(tokens.writer, "PUT", productionPath, productionPayload)).status).toBe(200);
        const shipmentPayload = shipmentBody(active, 10, { reference: secrets[1] });
        const created = await body<{ slug: string }>(await send(tokens.writer, "POST", `/${active.po_slug}/shipments`, shipmentPayload));
        // BR36: the creation also creates the QC incoming, and the activity line names it.
        const incomingNumber = (await prisma.qCIncoming.findFirstOrThrow({ where: { po: { slug: active.po_slug } }, select: { incoming_number: true } })).incoming_number;
        const correctionPayload = { idempotency_key: key(), expected_revision: 1, reference: "BL-FIX", note: secrets[2] };
        const correctionPath = `/${completed.po_slug}/shipments/${done.slug}`;
        expect((await send(tokens.writer, "PATCH", correctionPath, correctionPayload)).status).toBe(200);

        expect(await events()).toEqual([
            { email: "staff@test.local", activity: "UPDATE", description: `Set tracking production of PO ${itemPo.po_slug} item ${itemPo.po_item_slugs[0]}: IN_PRODUCTION` },
            { email: "staff@test.local", activity: "CREATE", description: `Created tracking shipment ${created.slug} for PO ${active.po_slug}, created QC Incoming ${incomingNumber}` },
            { email: "staff@test.local", activity: "UPDATE", description: `Updated tracking shipment ${done.slug} for PO ${completed.po_slug}` },
        ]);
        for (const event of await events()) for (const secret of secrets) expect([secret, event.description.includes(secret)]).toEqual([secret, false]);

        // Replays return the first result and add no event.
        expect((await send(tokens.writer, "PUT", productionPath, productionPayload)).status).toBe(200);
        expect((await send(tokens.writer, "POST", `/${active.po_slug}/shipments`, shipmentPayload)).status).toBe(200);
        expect((await send(tokens.writer, "PATCH", correctionPath, correctionPayload)).status).toBe(200);
        // Rejections add none: stale, missing reason, conflict, not editable, foreign child, invalid body.
        expect((await send(tokens.writer, "PATCH", correctionPath, { idempotency_key: key(), expected_revision: 1, reference: "BL-X", note: "x" })).status).toBe(409);
        expect((await send(tokens.writer, "PATCH", correctionPath, { idempotency_key: key(), expected_revision: 2, reference: "BL-Y" })).status).toBe(422);
        expect((await send(tokens.writer, "PUT", productionPath, { ...productionPayload, stage: "READY_TO_SHIP" })).status).toBe(409);
        expect((await send(tokens.writer, "POST", `/${completed.po_slug}/shipments`, shipmentBody(completed, 1))).status).toBe(409);
        expect((await send(tokens.writer, "PATCH", `/${active.po_slug}/shipments/${done.slug}`, { idempotency_key: key(), expected_revision: 1, transit_days: 30 })).status).toBe(404);
        expect((await send(tokens.writer, "POST", `/${active.po_slug}/shipments`, { transport_method: "SEA" })).status).toBe(422);
        expect(await events()).toHaveLength(3);
    });

    test("AC28 and AC34: completed PO needs a reason, cancelled PO answers 409 PO_NOT_EDITABLE", async () => {
        const completed = await seedItemTrackingPo({ quantities: [100], status: "RECEIVED" });
        const done = await seedShipment(completed, { shipped_on: day("2026-01-02"), arrived_on: day("2026-01-09"), items: [{ index: 0, qty: 100 }] });
        const cancelled = await seedItemTrackingPo({ quantities: [100], status: "CANCELLED" });
        const stopped = await seedShipment(cancelled, { items: [{ index: 0, qty: 10 }] });

        const noReason = await send(tokens.writer, "PATCH", `/${completed.po_slug}/shipments/${done.slug}`, { idempotency_key: key(), expected_revision: 1, reference: "BL-FIX" });
        expect(noReason.status).toBe(422);
        expect(await errorBody(noReason)).toMatchObject({ code: "REASON_REQUIRED", message: "Catatan wajib diisi untuk koreksi PO Tracking yang sudah selesai" });
        expect((await send(tokens.writer, "PATCH", `/${completed.po_slug}/shipments/${done.slug}`, { idempotency_key: key(), expected_revision: 1, reference: "BL-FIX", note: "Salah input" })).status).toBe(200);
        const blocked = await send(tokens.writer, "PATCH", `/${cancelled.po_slug}/shipments/${stopped.slug}`, { idempotency_key: key(), expected_revision: 1, transit_days: 30, note: "x" });
        expect(blocked.status).toBe(409);
        expect(await errorBody(blocked)).toMatchObject({ code: "PO_NOT_EDITABLE" });
    });

    test("422 for an empty change and invalid values, 404 for a foreign or missing shipment", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const other = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 10 }] });
        const foreign = await seedShipment(other, { items: [{ index: 0, qty: 1 }] });
        const path = `/${po.po_slug}/shipments/${shipment.slug}`;
        const base = { idempotency_key: key(), expected_revision: 1 };

        for (const invalid of [
            {}, { expected_revision: 0, eta_date: "2026-02-01" }, { eta_date: "2026-13-01" }, { transport_method: "" }, { items: [] },
            { eta_date: "2026-02-01", extra: true },
        ]) {
            // Sent as it is: the helper of `send` would add a destination and make an empty change a change.
            const response = await app.request(`${BASE}${path}`, { method: "PATCH", headers: auth(tokens.writer), body: multipart({ ...base, ...invalid }) });
            expect([JSON.stringify(invalid), response.status]).toEqual([JSON.stringify(invalid), 422]);
        }
        expect((await send(tokens.writer, "PATCH", `/${po.po_slug}/shipments/${foreign.slug}`, { ...base, transit_days: 30 })).status).toBe(404);
        expect((await send(tokens.writer, "PATCH", `/${po.po_slug}/shipments/missing`, { ...base, transit_days: 30 })).status).toBe(404);
        expect((await send(tokens.writer, "PATCH", path, { ...base, transit_days: 30, items: [{ po_item_slug: other.po_item_slugs[0], quantity: 1 }] })).status).toBe(404);
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).revision).toBe(1);
    });

    test("a create or update body with the removed reason field answers 422 VALIDATION_ERROR and writes nothing", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 10 }] });
        const before = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } });

        const created = await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, shipmentBody(po, 5, { reason: "Catatan" }));
        expect(created.status).toBe(422);
        expect(await errorBody(created)).toMatchObject({ code: "VALIDATION_ERROR" });
        const updated = await send(tokens.writer, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, { idempotency_key: key(), expected_revision: 1, transit_days: 30, reason: "Catatan" });
        expect(updated.status).toBe(422);
        expect(await errorBody(updated)).toMatchObject({ code: "VALIDATION_ERROR" });

        expect(await prisma.purchaseTrackingShipment.count()).toBe(1);
        expect(await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).toEqual(before);
    });

    test("Q3: an update body with arrived_on answers 422 VALIDATION_ERROR and keeps the shipment unchanged", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 10 }] });
        const path = `/${po.po_slug}/shipments/${shipment.slug}`;
        const before = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } });

        for (const arrived_on of ["2026-01-09", "2026-01-01", null]) {
            const response = await send(tokens.writer, "PATCH", path, { idempotency_key: key(), expected_revision: 1, transit_days: 30, arrived_on });
            expect([String(arrived_on), response.status]).toEqual([String(arrived_on), 422]);
            expect(await errorBody(response)).toMatchObject({ code: "VALIDATION_ERROR" });
        }

        expect(await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).toEqual(before);
        expect(await prisma.qCIncoming.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("D1 (Q3): a PATCH of an arrived shipment that changes items or the shipping date answers 409 SHIPMENT_ALREADY_RECEIVED", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), arrived_on: day("2026-01-09"), items: [{ index: 0, qty: 10 }] });
        const path = `/${po.po_slug}/shipments/${shipment.slug}`;

        for (const change of [{ items: [{ po_item_slug: po.po_item_slugs[0], quantity: 5 }] }, { transit_days: 40 }]) {
            const response = await send(tokens.writer, "PATCH", path, { idempotency_key: key(), expected_revision: 1, ...change });
            expect([JSON.stringify(change), response.status]).toEqual([JSON.stringify(change), 409]);
            expect(await errorBody(response)).toMatchObject({ code: "SHIPMENT_ALREADY_RECEIVED" });
        }

        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).revision).toBe(1);
        expect(Number((await prisma.purchaseTrackingShipmentItem.findFirstOrThrow({ where: { shipment_id: shipment.id } })).quantity)).toBe(10);
    });
});

describe("unsupported media type on the mutation routes", () => {
    test("PUT production, POST shipments and PATCH shipment answer 415 for a non-JSON body", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { items: [{ index: 0, qty: 10 }] });
        const targets = [
            ["PUT", `/${po.po_slug}/items/${po.po_item_slugs[0]}/production`, productionBody()],
            ["POST", `/${po.po_slug}/shipments`, shipmentBody(po, 10)],
            ["PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, { idempotency_key: key(), expected_revision: 1, transit_days: 30 }],
        ] as const;

        for (const [method, path, payload] of targets) {
            for (const contentType of ["text/plain", "application/xml"]) {
                const response = await app.request(`${BASE}${path}`, {
                    method,
                    headers: { Authorization: `Bearer ${tokens.writer}`, "content-type": contentType },
                    body: JSON.stringify(payload),
                });
                expect([method, contentType, response.status]).toEqual([method, contentType, 415]);
            }
        }
    });
});

describe("M6 (AC17, AB5): the existing Purchase list, detail and lines carry no tracking field", () => {
    // Tracking-only property names of the tracking contract: none may appear anywhere in a standard Purchase response.
    const TRACKING_KEYS = [
        // `supplier_open_qty` is not listed: the existing QC coverage summary of the PO already carries it (H06).
        "shipped_qty", "remaining_to_ship_qty", "excess_shipped_qty", "overdue_days", "missing_eta", "follow_up",
        "tracking_available", "next_eta_date", "shipment_data_available", "production", "shipments", "blocker_note", "transport_method",
        "capabilities", "net_ordered_qty", "is_shipped", "arrived_on", "eta_date", "shipped_on",
    ];
    const keysOf = (value: unknown, found = new Set<string>()): Set<string> => {
        if (Array.isArray(value)) value.forEach((entry) => keysOf(entry, found));
        else if (value !== null && typeof value === "object") {
            for (const [name, child] of Object.entries(value)) {
                found.add(name);
                keysOf(child, found);
            }
        }
        return found;
    };

    test("the seeded PO is present in each raw response, and no tracking key appears at any depth", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        await seedProduction(po, 0, { stage: "READY_TO_SHIP", blocker_note: "Catatan kendala internal" });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-10"), reference: "REF-INTERNAL-1", items: [{ index: 0, qty: 600 }] });
        const asRaw = async (path: string) => {
            // The PO-only token: ordinary Purchase read access without any tracking grant (AC15, AC17).
            const response = await app.request(`${PO_BASE}${path}`, { headers: auth(tokens.poOnly) });
            expect([path, response.status]).toEqual([path, 200]);
            return response.json() as Promise<{ data: unknown }>;
        };

        const list = await asRaw(`?search=${po.po_number}`) as { data: { items: Array<{ slug: string }> } };
        const detail = await asRaw(`/${po.po_slug}`) as { data: { slug: string; items: Array<{ slug: string }> } };
        const lines = await asRaw(`/lines?status=ORDERED&search=${po.po_number}`) as { data: { items: Array<{ po: { slug: string } }> } };

        // The seeded rows are really in the responses, so an empty result cannot pass the key check by emptiness.
        expect(list.data.items.map((row) => row.slug)).toContain(po.po_slug);
        expect(detail.data.slug).toBe(po.po_slug);
        expect(detail.data.items.map((item) => item.slug)).toContain(po.po_item_slugs[0]!);
        expect(lines.data.items.map((line) => line.po.slug)).toContain(po.po_slug);
        for (const [name, response] of [["list", list], ["detail", detail], ["lines", lines]] as const) {
            // The PO detail carries the four item quantities (receipt flow BR15, AC20): `item_quantities.shipped_qty` is the
            // one contract place for a shipped quantity on a PO response. No tracking key may appear anywhere else.
            // po-eta-lead-time (BR2): the PO detail also gives its reader the segment days in `arrival_segments` (a strict
            // contract of days, sources, and one date). The list and the lines feed must not carry it.
            const contractPlaces = name === "detail" ? ["item_quantities", "arrival_segments"] : ["item_quantities"];
            const withoutContractPlaces: unknown = JSON.parse(JSON.stringify(response, (key, value: unknown) => (contractPlaces.includes(key) ? undefined : value)));
            const keys = keysOf(withoutContractPlaces);
            for (const key of TRACKING_KEYS) expect([name, key, keys.has(key)]).toEqual([name, key, false]);
            const text = JSON.stringify(response);
            for (const value of ["Catatan kendala internal", "REF-INTERNAL-1", "READY_TO_SHIP"]) expect([name, value, text.includes(value)]).toEqual([name, value, false]);
        }
    });
});

describe("AC17 and AB5: standard Purchase responses carry no tracking data", () => {
    test("PO detail and list omit tracking data for a user without tracking access, even when tracking rows exist", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        await seedProduction(po, 0, { stage: "READY_TO_SHIP", blocker_note: "Catatan kendala internal" });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-10"), reference: "REF-INTERNAL-1", items: [{ index: 0, qty: 600 }] });

        const detail = await app.request(`${PO_BASE}/${po.po_slug}`, { headers: auth(tokens.poOnly) });
        const list = await app.request(`${PO_BASE}?search=${po.po_number}`, { headers: auth(tokens.poOnly) });

        for (const response of [detail, list]) {
            expect(response.status).toBe(200);
            const text = await response.text();
            // `blockers` and `blocker_count` are the PU1 draft submit blockers (not tracking data), so the needle is `blocker_note`.
            for (const needle of ["tracking", "shipment", "overdue_days", "missing_eta", "blocker_note", "Catatan kendala internal", "REF-INTERNAL-1", "follow_up", "READY_TO_SHIP"]) {
                expect([needle, text.includes(needle)]).toEqual([needle, false]);
            }
        }
        // A tracking writer sees the same standard PO response: tracking data only lives behind the tracking routes.
        const writerDetail = await (await app.request(`${PO_BASE}/${po.po_slug}`, { headers: auth(tokens.writer) })).text();
        expect(writerDetail.includes("REF-INTERNAL-1")).toBe(false);
    });
});

describe("AC13, BR9: Tandai Tiba has no endpoint", () => {
    // The shipment save takes the files now; the part rule that this block proved (AC4, BR1) lives in
    // tracking.shipment-documents.test.ts ("a file in a part with another name answers 422").
    test("AC13: POST .../shipments/<slug>/arrival answers 404 for a full-access token, for a multipart body, and creates no incoming", async () => {
        const arriver = await token([P.trackingRead, P.trackingWrite, P.localRead, P.localReceive, PERMISSIONS.qc.incomingCreate]);
        const po = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-10"), reference: "REF-AC13", items: [{ index: 0, qty: 40 }] });
        const form = new FormData();
        form.append("payload", JSON.stringify({}));
        form.append("sj_files", pdfFile("sj.pdf"));

        const multipartResponse = await app.request(`${BASE}/${po.po_slug}/shipments/${shipment.slug}/arrival`, { method: "POST", headers: auth(arriver), body: form });
        const jsonResponse = await app.request(`${BASE}/${po.po_slug}/shipments/${shipment.slug}/arrival`, { method: "POST", headers: json(tokens.super), body: "{}" });

        expect(multipartResponse.status).toBe(404);
        expect(jsonResponse.status).toBe(404);
        expect(await prisma.qCIncoming.count({ where: { po_id: po.po_id } })).toBe(0);
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).arrived_on).toBeNull();
    });

    test("AC13: no method of the arrival path is registered", () => {
        const arrivalRoutes = app.routes.filter((route) => route.path.endsWith("/arrival"));

        expect(arrivalRoutes).toEqual([]);
    });
});

describe("production batches: POST, PUT, DELETE /:poSlug/items/:poItemSlug/batches (PB-AC1, PB-AC10, PB-AC11, PB-AC18)", () => {
    afterEach(async () => {
        await prisma.purchaseTrackingProductionBatch.deleteMany();
    });
    const batchPath = (po: TrackingPoFixture, batchSlug?: string) => `/${po.po_slug}/items/${po.po_item_slugs[0]}/batches${batchSlug ? `/${batchSlug}` : ""}`;
    const batchBody = (over: Record<string, unknown> = {}) => ({ idempotency_key: key(), quantity: 600, production_days: 7, ...over });

    test("401 without a token, 403 for a reader and for a PO read only user, 404 for a PO outside the category", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const importPo = await seedItemTrackingPo({ quantities: [1000], category: "IMPORT" });
        for (const [method, path] of [["POST", batchPath(po)], ["PUT", batchPath(po, "pbt-x")], ["DELETE", batchPath(po, "pbt-x")]] as const) {
            expect((await app.request(`${BASE}${path}`, { method, headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(401);
            expect((await send(tokens.reader, method, path, { idempotency_key: key(), quantity: 1, expected_revision: 1 })).status).toBe(403);
            expect((await send(tokens.poOnly, method, path, { idempotency_key: key(), quantity: 1, expected_revision: 1 })).status).toBe(403);
        }
        expect((await send(tokens.localWriter, "POST", batchPath(importPo), batchBody())).status).toBe(404);
    });

    test("POST creates the batch (201, shared schema), PUT finishes it (200), a stale PUT is 409, DELETE of a finished batch is 422", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const created = await send(tokens.writer, "POST", batchPath(po), batchBody());
        expect(created.status).toBe(201);
        const batch = ResponsePurchaseTrackingBatchSchema.parse(await body(created));
        expect(batch).toMatchObject({ batch_no: 1, quantity: 600, revision: 1 });
        const finished = await send(tokens.writer, "PUT", batchPath(po, batch.slug), { idempotency_key: key(), expected_revision: 1, finished: true });
        expect(finished.status).toBe(200);
        expect(ResponsePurchaseTrackingBatchSchema.parse(await body(finished))).toMatchObject({ stage: "READY_TO_SHIP", revision: 2 });
        const stale = await send(tokens.writer, "PUT", batchPath(po, batch.slug), { idempotency_key: key(), expected_revision: 1, blocker_note: "Lain" });
        expect(stale.status).toBe(409);
        expect((await errorBody(stale)).code).toBe("STALE_VERSION");
        expect((await send(tokens.writer, "DELETE", batchPath(po, batch.slug), { idempotency_key: key(), expected_revision: 2 })).status).toBe(422);
    });

    test("DELETE removes an unfinished batch; the detail then shows no batch and the full unallocated quantity", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const batch = ResponsePurchaseTrackingBatchSchema.parse(await body(await send(tokens.writer, "POST", batchPath(po), batchBody())));
        const removed = await send(tokens.writer, "DELETE", batchPath(po, batch.slug), { idempotency_key: key(), expected_revision: 1 });
        expect(removed.status).toBe(200);
        expect(await body(removed)).toEqual({ slug: batch.slug, batch_no: 1 });
        const detail = ResponsePurchaseTrackingDetailSchema.parse(await body(await get(tokens.writer, `/${po.po_slug}`)));
        expect(detail.items[0]).toMatchObject({ batches: [], unallocated_qty: 1000, finished_qty: 0 });
    });

    test("422 for a body with a date or a stage, a zero quantity, or a missing key; 404 for an unknown batch", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        for (const bad of [{ planned_start_date: "2026-12-14" }, { stage: "WAITING" }, { quantity: 0 }, { idempotency_key: undefined }]) {
            expect((await send(tokens.writer, "POST", batchPath(po), batchBody(bad))).status).toBe(422);
        }
        expect((await send(tokens.writer, "PUT", batchPath(po, "pbt-unknown"), { idempotency_key: key(), expected_revision: 1 })).status).toBe(404);
        expect((await send(tokens.writer, "DELETE", batchPath(po, "pbt-unknown"), { idempotency_key: key(), expected_revision: 1 })).status).toBe(404);
    });

    test("PB-AC2: a total above the net quantity is 422", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        expect((await send(tokens.writer, "POST", batchPath(po), batchBody({ quantity: 600 }))).status).toBe(201);
        expect((await send(tokens.writer, "POST", batchPath(po), batchBody({ quantity: 401 }))).status).toBe(422);
    });
});
