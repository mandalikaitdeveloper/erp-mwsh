import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import {
    ResponsePurchaseTrackingChangeListSchema,
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingListSchema,
    ResponsePurchaseTrackingProductionSchema,
    ResponsePurchaseTrackingShipmentListSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "../../../modules/application/purchase/tracking/tracking.schema.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupTracking, day, seedProduction, seedShipment, seedTrackingPo, type TrackingPoFixture } from "./tracking.fixture.js";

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
    tokens.writer = await token([P.trackingRead, P.trackingWrite, ...CATEGORY_READ]);
    tokens.localReader = await token([P.trackingRead, P.localRead]);
    tokens.localWriter = await token([P.trackingRead, P.trackingWrite, P.localRead]);
    tokens.noCategory = await token([P.trackingRead, P.trackingWrite]);
});

beforeEach(cleanupTracking);
afterEach(cleanupTracking);

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ Authorization: `Bearer ${t}`, "content-type": "application/json" });
const get = (t: string, path: string) => app.request(`${BASE}${path}`, { headers: auth(t) });
const send = (t: string, method: string, path: string, payload: Record<string, unknown>) =>
    app.request(`${BASE}${path}`, { method, headers: json(t), body: JSON.stringify(payload) });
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
        const po = await seedTrackingPo({ quantities: [100] });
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
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { items: [{ index: 0, qty: 10 }] });
        const requests: Array<[string, string, Record<string, unknown> | undefined]> = [
            ["GET", "", undefined],
            ["GET", `/${po.po_slug}`, undefined],
            ["GET", `/${po.po_slug}/shipments`, undefined],
            ["GET", `/${po.po_slug}/shipments/${shipment.slug}`, undefined],
            ["GET", `/${po.po_slug}/changes`, undefined],
            ["PUT", `/${po.po_slug}/items/${po.po_item_slugs[0]}/production`, productionBody()],
            ["POST", `/${po.po_slug}/shipments`, shipmentBody(po, 5)],
            ["PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, { idempotency_key: key(), expected_revision: 1, eta_date: "2026-03-01" }],
        ];

        for (const t of [tokens.poOnly, tokens.none]) {
            for (const [method, path, payload] of requests) {
                const response = await app.request(`${BASE}${path}`, { method, headers: json(t), ...(payload && { body: JSON.stringify(payload) }) });
                expect([method, path, response.status]).toEqual([method, path, 403]);
            }
        }
        expect(await prisma.purchaseTrackingChange.count()).toBe(0);
    });

    test("AC8: a reader without the write grant gets 403 on the three writes and nothing changes", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { eta_date: day("2026-01-20"), items: [{ index: 0, qty: 10 }] });

        expect((await send(tokens.reader, "PUT", `/${po.po_slug}/items/${po.po_item_slugs[0]}/production`, productionBody())).status).toBe(403);
        expect((await send(tokens.reader, "POST", `/${po.po_slug}/shipments`, shipmentBody(po, 5))).status).toBe(403);
        expect((await send(tokens.reader, "PATCH", `/${po.po_slug}/shipments/${shipment.slug}`, { idempotency_key: key(), expected_revision: 1, eta_date: "2026-03-01" })).status).toBe(403);
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).revision).toBe(1);
        expect(await prisma.purchaseTrackingChange.count()).toBe(0);
    });

    test("tracking grants without any PO category read grant get 403 on list, detail and writes", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        expect((await get(tokens.noCategory, "")).status).toBe(403);
        expect((await get(tokens.noCategory, `/${po.po_slug}`)).status).toBe(403);
        expect((await send(tokens.noCategory, "POST", `/${po.po_slug}/shipments`, shipmentBody(po, 5))).status).toBe(403);
    });
});

describe("reads: AC20 envelope, scope and paging", () => {
    test("AC20: authorized readers get the documented payloads in the standard envelope", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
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
        expect(ResponsePurchaseTrackingShipmentListSchema.parse(await body(shipments)).total).toBe(1);
        const one = await get(tokens.reader, `/${po.po_slug}/shipments/${shipment.slug}`);
        expect(ResponsePurchaseTrackingShipmentSchema.parse(await body(one)).slug).toBe(shipment.slug);
        const changes = await get(tokens.reader, `/${po.po_slug}/changes`);
        expect(ResponsePurchaseTrackingChangeListSchema.parse(await body(changes)).total).toBe(1);
        expect((await get(tokens.super, `/${po.po_slug}`)).status).toBe(200);
    });

    test("AC7 and AB4: a reader of local POs cannot reach an import PO; lists and counts omit it", async () => {
        const importPo = await seedTrackingPo({ quantities: [100], category: "IMPORT" });
        const localPo = await seedTrackingPo({ quantities: [100], category: "LOCAL" });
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
        expect((await send(tokens.localWriter, "PATCH", `/${importPo.po_slug}/shipments/${shipment.slug}`, { idempotency_key: key(), expected_revision: 1, eta_date: "2026-03-01" })).status).toBe(404);
        expect((await send(tokens.localWriter, "PUT", `/${importPo.po_slug}/items/${importPo.po_item_slugs[0]}/production`, productionBody())).status).toBe(404);
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: importPo.po_id } })).toBe(1);
    });

    test("404 for a missing PO, a draft, a pending PO and a shipment of another PO", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const draft = await seedTrackingPo({ quantities: [100], status: "DRAFT" });
        const pending = await seedTrackingPo({ quantities: [100], status: "PENDING_APPROVAL" });
        const other = await seedTrackingPo({ quantities: [100] });
        const foreign = await seedShipment(other, { items: [{ index: 0, qty: 1 }] });

        for (const path of ["/missing-po", `/${draft.po_slug}`, `/${pending.po_slug}`, `/${po.po_slug}/shipments/${foreign.slug}`, `/${po.po_slug}/shipments/missing`, "/missing-po/changes"]) {
            expect([path, (await get(tokens.reader, path)).status]).toEqual([path, 404]);
        }
    });

    test("400 for an incompatible tab and status, bad paging and unknown query keys", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        for (const path of [
            "?tab=active&status=RECEIVED", "?tab=history&status=ORDERED", "?tab=other", "?category=OTHER", "?take=101", "?take=0", "?page=0",
            "?page=abc", "?foo=1", `?search=${"x".repeat(101)}`,
            `/${po.po_slug}/shipments?take=500`, `/${po.po_slug}/shipments?sort=asc`, `/${po.po_slug}/changes?page=0`,
        ]) {
            expect([path, (await get(tokens.reader, path)).status]).toEqual([path, 400]);
        }
        expect((await get(tokens.reader, "?tab=history&status=CANCELLED")).status).toBe(200);
        expect((await get(tokens.reader, "?search=%20%20")).status).toBe(200);
        // Blank slug parameters are rejected by the shared param schema.
        expect((await get(tokens.reader, "/%20")).status).toBe(400);
    });

    test("the shipment list and change list page in a fixed order", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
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
        const po = await seedTrackingPo({ quantities: [100] });

        for (const path of ["/export", "/export.csv", "/csv", `/${po.po_slug}/export`, `/${po.po_slug}/shipments/export`, "/report"]) {
            const response = await get(tokens.super, path);
            expect([path, response.status]).toEqual([path, 404]);
            expect(response.headers.get("content-type") ?? "").not.toContain("csv");
        }
    });
});

describe("PUT /:poSlug/items/:poItemSlug/production", () => {
    test("200 with the saved resource, 200 on an identical retry with one activity log, 409 for another body", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const path = `/${po.po_slug}/items/${po.po_item_slugs[0]}/production`;
        const payload = productionBody({ planned_finish_date: "2026-01-20", blocker_note: "Rahasia catatan kendala" });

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
        const po = await seedTrackingPo({ quantities: [100] });
        const other = await seedTrackingPo({ quantities: [100] });
        const path = `/${po.po_slug}/items/${po.po_item_slugs[0]}/production`;
        await send(tokens.writer, "PUT", path, productionBody());

        const stale = await send(tokens.writer, "PUT", path, productionBody({ expected_revision: 0 }));
        expect(stale.status).toBe(409);
        expect(await errorBody(stale)).toMatchObject({ code: "STALE_VERSION" });
        for (const invalid of [
            { idempotency_key: undefined }, { idempotency_key: "not-a-uuid" }, { expected_revision: -1 }, { expected_revision: undefined },
            { stage: "DONE" }, { planned_start_date: "2026-02-30" }, { planned_start_date: "2026-02-10", planned_finish_date: "2026-02-01" },
            { blocker_note: "" }, { unknown_field: 1 }, { reason: "x".repeat(501) },
        ]) {
            const response = await send(tokens.writer, "PUT", path, { ...productionBody({ expected_revision: 1 }), ...invalid });
            expect([JSON.stringify(invalid), response.status]).toEqual([JSON.stringify(invalid), 422]);
        }
        expect((await send(tokens.writer, "PUT", `/${po.po_slug}/items/${other.po_item_slugs[0]}/production`, productionBody())).status).toBe(404);
        expect((await send(tokens.writer, "PUT", `/${po.po_slug}/items/missing/production`, productionBody())).status).toBe(404);
        expect((await send(tokens.writer, "PUT", `/missing-po/items/${po.po_item_slugs[0]}/production`, productionBody())).status).toBe(404);
        expect((await send(tokens.writer, "PUT", `/${po.po_slug}/items/%20/production`, productionBody())).status).toBe(400);
    });

    test("AC34 and a completed PO: 409 PO_NOT_EDITABLE for cancelled, 422 REASON_REQUIRED for completed without a reason", async () => {
        const cancelled = await seedTrackingPo({ quantities: [100], status: "CANCELLED" });
        const completed = await seedTrackingPo({ quantities: [100, 100], status: "RECEIVED" });
        await seedProduction(completed, 0, { stage: "WAITING" });

        const rejected = await send(tokens.writer, "PUT", `/${cancelled.po_slug}/items/${cancelled.po_item_slugs[0]}/production`, productionBody({ reason: "x" }));
        expect(rejected.status).toBe(409);
        expect(await errorBody(rejected)).toMatchObject({ code: "PO_NOT_EDITABLE" });
        const noReason = await send(tokens.writer, "PUT", `/${completed.po_slug}/items/${completed.po_item_slugs[0]}/production`, productionBody({ expected_revision: 1 }));
        expect(noReason.status).toBe(422);
        expect(await errorBody(noReason)).toMatchObject({ code: "REASON_REQUIRED" });
        expect((await send(tokens.writer, "PUT", `/${completed.po_slug}/items/${completed.po_item_slugs[0]}/production`, productionBody({ expected_revision: 1, reason: "Koreksi tahap" }))).status).toBe(200);
        // C1: a first progress record on a completed PO is not a correction.
        const first = await send(tokens.writer, "PUT", `/${completed.po_slug}/items/${completed.po_item_slugs[1]}/production`, productionBody({ reason: "Catat tahap" }));
        expect(first.status).toBe(409);
        expect(await errorBody(first)).toMatchObject({ code: "PO_NOT_EDITABLE" });
    });
});

describe("POST /:poSlug/shipments", () => {
    test("AC3: 201 once, 200 on an identical retry with one activity log, 409 for another body", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const payload = shipmentBody(po, 600, { shipped_on: "2026-01-02", eta_date: "2026-01-20", reference: "RAHASIA-REF-1" });

        const first = await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, payload);
        expect(first.status).toBe(201);
        const created = ResponsePurchaseTrackingShipmentSchema.parse(await body(first));
        expect(created).toMatchObject({ po_slug: po.po_slug, revision: 1, is_shipped: true, reference: "RAHASIA-REF-1" });
        const retry = await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, payload);
        expect(retry.status).toBe(200);
        expect(ResponsePurchaseTrackingShipmentSchema.parse(await body(retry)).slug).toBe(created.slug);

        expect(await activityCount(created.slug)).toBe(1);
        const [event] = await prisma.loggingActivity.findMany({ where: { description: { contains: created.slug } } });
        expect(event?.description).not.toContain("RAHASIA");
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(1);
        expect((await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, { ...payload, transport_method: "AIR" })).status).toBe(409);
    });

    test("AC2, AC12, AC24 and AC34: 409 for draft and cancelled POs, 404 for a foreign item, 422 for a missing reason", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const other = await seedTrackingPo({ quantities: [100] });
        const draft = await seedTrackingPo({ quantities: [100], status: "DRAFT" });
        const cancelled = await seedTrackingPo({ quantities: [100], status: "CANCELLED" });

        expect((await send(tokens.writer, "POST", `/${draft.po_slug}/shipments`, shipmentBody(draft, 5))).status).toBe(409);
        const afterCancel = await send(tokens.writer, "POST", `/${cancelled.po_slug}/shipments`, shipmentBody(cancelled, 5));
        expect(afterCancel.status).toBe(409);
        expect(await errorBody(afterCancel)).toMatchObject({ code: "PO_NOT_EDITABLE" });
        expect((await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, shipmentBody(po, 5, { items: [{ po_item_slug: other.po_item_slugs[0], quantity: 5 }] }))).status).toBe(404);
        const noReason = await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, shipmentBody(po, 1025, { shipped_on: "2026-01-02" }));
        expect(noReason.status).toBe(422);
        expect(await errorBody(noReason)).toMatchObject({ code: "REASON_REQUIRED" });
        expect((await send(tokens.writer, "POST", `/${po.po_slug}/shipments`, shipmentBody(po, 1025, { shipped_on: "2026-01-02", reason: "Bonus supplier" }))).status).toBe(201);
        expect((await send(tokens.writer, "POST", "/missing-po/shipments", shipmentBody(po, 5))).status).toBe(404);
    });

    test("422 for invalid bodies and 400 for a blank PO slug", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const path = `/${po.po_slug}/shipments`;

        for (const invalid of [
            { idempotency_key: undefined }, { transport_method: "" }, { transport_method: "x".repeat(31) }, { items: [] }, { items: undefined },
            { items: [{ po_item_slug: po.po_item_slugs[0], quantity: 0 }] }, { items: [{ po_item_slug: po.po_item_slugs[0], quantity: 1.005 }] },
            { items: [{ po_item_slug: po.po_item_slugs[0], quantity: 1_000_000_001 }] },
            { items: [{ po_item_slug: po.po_item_slugs[0], quantity: 1 }, { po_item_slug: po.po_item_slugs[0], quantity: 2 }] },
            { shipped_on: "2026-01-10", arrived_on: "2026-01-09" }, { eta_date: "10-01-2026" }, { status: "SHIPPED" }, { reference: "" },
        ]) {
            const response = await send(tokens.writer, "POST", path, { ...shipmentBody(po, 5), ...invalid });
            expect([JSON.stringify(invalid), response.status]).toEqual([JSON.stringify(invalid), 422]);
        }
        expect((await send(tokens.writer, "POST", "/%20/shipments", shipmentBody(po, 5))).status).toBe(400);
        expect(await prisma.purchaseTrackingShipment.count()).toBe(0);
    });
});

describe("PATCH /:poSlug/shipments/:shipmentSlug", () => {
    test("AC13, AC19: 200 with the new revision, activity log once, 409 STALE_VERSION on the old revision", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-20"), items: [{ index: 0, qty: 600 }] });
        const path = `/${po.po_slug}/shipments/${shipment.slug}`;
        const payload = { idempotency_key: key(), expected_revision: 1, arrived_on: "2026-01-19" };

        const first = await send(tokens.writer, "PATCH", path, payload);
        expect(first.status).toBe(200);
        expect(ResponsePurchaseTrackingShipmentSchema.parse(await body(first))).toMatchObject({ revision: 2, overdue_days: null });
        expect((await send(tokens.writer, "PATCH", path, payload)).status).toBe(200);
        expect(await activityCount(`Updated tracking shipment ${shipment.slug}`)).toBe(1);
        const stale = await send(tokens.writer, "PATCH", path, { idempotency_key: key(), expected_revision: 1, eta_date: "2026-02-01" });
        expect(stale.status).toBe(409);
        expect(await errorBody(stale)).toMatchObject({ code: "STALE_VERSION" });
        expect((await send(tokens.writer, "PATCH", path, { ...payload, arrived_on: "2026-01-18" })).status).toBe(409);
    });

    test("AC28 and AC34: completed PO needs a reason, cancelled PO answers 409 PO_NOT_EDITABLE", async () => {
        const completed = await seedTrackingPo({ quantities: [100], status: "RECEIVED" });
        const done = await seedShipment(completed, { shipped_on: day("2026-01-02"), arrived_on: day("2026-01-09"), items: [{ index: 0, qty: 100 }] });
        const cancelled = await seedTrackingPo({ quantities: [100], status: "CANCELLED" });
        const stopped = await seedShipment(cancelled, { items: [{ index: 0, qty: 10 }] });

        const noReason = await send(tokens.writer, "PATCH", `/${completed.po_slug}/shipments/${done.slug}`, { idempotency_key: key(), expected_revision: 1, arrived_on: "2026-01-10" });
        expect(noReason.status).toBe(422);
        expect(await errorBody(noReason)).toMatchObject({ code: "REASON_REQUIRED" });
        expect((await send(tokens.writer, "PATCH", `/${completed.po_slug}/shipments/${done.slug}`, { idempotency_key: key(), expected_revision: 1, arrived_on: "2026-01-10", reason: "Salah input" })).status).toBe(200);
        const blocked = await send(tokens.writer, "PATCH", `/${cancelled.po_slug}/shipments/${stopped.slug}`, { idempotency_key: key(), expected_revision: 1, eta_date: "2026-02-01", reason: "x" });
        expect(blocked.status).toBe(409);
        expect(await errorBody(blocked)).toMatchObject({ code: "PO_NOT_EDITABLE" });
    });

    test("422 for an empty change and invalid values, 404 for a foreign or missing shipment", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const other = await seedTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 10 }] });
        const foreign = await seedShipment(other, { items: [{ index: 0, qty: 1 }] });
        const path = `/${po.po_slug}/shipments/${shipment.slug}`;
        const base = { idempotency_key: key(), expected_revision: 1 };

        for (const invalid of [
            {}, { expected_revision: 0, eta_date: "2026-02-01" }, { eta_date: "2026-13-01" }, { transport_method: "" }, { items: [] }, { shipped_on: "2026-01-10", arrived_on: "2026-01-09" },
            { eta_date: "2026-02-01", extra: true },
        ]) {
            const response = await send(tokens.writer, "PATCH", path, { ...base, ...invalid });
            expect([JSON.stringify(invalid), response.status]).toEqual([JSON.stringify(invalid), 422]);
        }
        expect((await send(tokens.writer, "PATCH", `/${po.po_slug}/shipments/${foreign.slug}`, { ...base, eta_date: "2026-02-01" })).status).toBe(404);
        expect((await send(tokens.writer, "PATCH", `/${po.po_slug}/shipments/missing`, { ...base, eta_date: "2026-02-01" })).status).toBe(404);
        expect((await send(tokens.writer, "PATCH", path, { ...base, eta_date: "2026-02-01", items: [{ po_item_slug: other.po_item_slugs[0], quantity: 1 }] })).status).toBe(404);
        // A date earlier than the stored shipping confirmation date fails the merged check.
        expect((await send(tokens.writer, "PATCH", path, { ...base, arrived_on: "2026-01-01" })).status).toBe(422);
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).revision).toBe(1);
    });
});

describe("AC17 and AB5: standard Purchase responses carry no tracking data", () => {
    test("PO detail and list omit tracking data for a user without tracking access, even when tracking rows exist", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        await seedProduction(po, 0, { stage: "READY_TO_SHIP", blocker_note: "Catatan kendala internal" });
        await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-10"), reference: "REF-INTERNAL-1", items: [{ index: 0, qty: 600 }] });

        const detail = await app.request(`${PO_BASE}/${po.po_slug}`, { headers: auth(tokens.poOnly) });
        const list = await app.request(`${PO_BASE}?search=${po.po_number}`, { headers: auth(tokens.poOnly) });

        for (const response of [detail, list]) {
            expect(response.status).toBe(200);
            const text = await response.text();
            for (const needle of ["tracking", "shipment", "overdue_days", "missing_eta", "blocker", "Catatan kendala internal", "REF-INTERNAL-1", "follow_up", "READY_TO_SHIP"]) {
                expect([needle, text.includes(needle)]).toEqual([needle, false]);
            }
        }
        // A tracking writer sees the same standard PO response: tracking data only lives behind the tracking routes.
        const writerDetail = await (await app.request(`${PO_BASE}/${po.po_slug}`, { headers: auth(tokens.writer) })).text();
        expect(writerDetail.includes("REF-INTERNAL-1")).toBe(false);
    });
});
