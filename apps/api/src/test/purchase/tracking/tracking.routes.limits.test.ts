import { afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { logger } from "../../../lib/logger.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD } from "@erp/shared/purchase/tracking/tracking.schema";
// S4-2b T9: every PO of this file is an item PO (the shipment save answers 404 for an old-row PO, BR28).
import { cleanupTracking, day, seedItemTrackingPo, seedShipment, type TrackingPoCommon as TrackingPoFixture } from "./tracking.fixture.js";
import { cleanupShipping, routeShipmentSave, SHIPPER } from "./tracking.shipping.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.routes.limits.test.ts
// Request-boundary evidence of the tracking writes: byte bound before JSON parsing, guard order before validation,
// request-log omission, and the per-route guard structure (code review R1: routing 1–3, tests L1).
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;
const CATEGORY_READ = [P.importRead, P.localRead, P.fragranceRead];
const MAX_BODY_BYTES = 256 * 1024;

const tokens = { writer: "", reader: "", writeNoRead: "", shipper: "" };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

beforeAll(async () => {
    tokens.writer = await token([P.trackingRead, P.trackingWrite, ...CATEGORY_READ]);
    tokens.reader = await token([P.trackingRead, ...CATEGORY_READ]);
    tokens.shipper = await token(SHIPPER.perms);
    // Category read and the write key, but no tracking read key.
    tokens.writeNoRead = await token([P.trackingWrite, ...CATEGORY_READ]);
});

beforeEach(cleanupTracking);
afterEach(cleanupTracking);
afterEach(cleanupShipping);

const headers = (t: string) => ({ Authorization: `Bearer ${t}`, "content-type": "application/json" });
// The shipment save is multipart (shipment-arrival api.md). `multipartOf` serializes the form to bytes with its boundary header,
// so a test can declare a Content-Length.
const isShipmentSave = (method: string, path: string): boolean => (method === "POST" || method === "PATCH") && /\/shipments(\/[^/]+)?$/.test(path);
const multipartOf = async (payload: unknown): Promise<{ type: string; bytes: ArrayBuffer }> => {
    const data = new FormData();
    data.set("payload", JSON.stringify(payload));
    const response = new Response(data);
    return { type: response.headers.get("content-type")!, bytes: await response.arrayBuffer() };
};
const writeRequest = async (t: string, method: string, path: string, payload: unknown): Promise<Response> => {
    if (!isShipmentSave(method, path)) return app.request(`${BASE}${path}`, { method, headers: headers(t), body: JSON.stringify(payload) });
    const { type, bytes } = await multipartOf(payload);
    return app.request(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${t}`, "content-type": type }, body: bytes });
};
const key = (): string => crypto.randomUUID();
const bytes = (value: unknown): number => Buffer.byteLength(JSON.stringify(value));

type Write = { method: string; path: (po: TrackingPoFixture, shipmentSlug: string) => string; body: (po: TrackingPoFixture, filler: string) => Record<string, unknown> };
const WRITES: Write[] = [
    {
        method: "PUT",
        path: (po) => `/${po.po_slug}/items/${po.po_item_slugs[0]}/production`,
        body: (_po, filler) => ({ idempotency_key: key(), expected_revision: 0, stage: "WAITING", blocker_note: filler.slice(0, 500) }),
    },
    {
        // PU4 T13: the PO ETA revision has the same byte bound and guard order.
        method: "PUT",
        path: (po) => `/${po.po_slug}/eta`,
        body: (_po, filler) => ({ idempotency_key: key(), expected_version: 0, eta_date: "2027-01-15", reason: filler.slice(0, 500) }),
    },
    {
        method: "POST",
        path: (po) => `/${po.po_slug}/shipments`,
        body: (po, filler) => ({ idempotency_key: key(), transport_method: "SEA", reference: filler.slice(0, 100), items: [{ po_item_slug: po.po_item_slugs[0], quantity: 1 }] }),
    },
    {
        method: "PATCH",
        path: (po, shipmentSlug) => `/${po.po_slug}/shipments/${shipmentSlug}`,
        body: (_po, filler) => ({ idempotency_key: key(), expected_revision: 1, reference: filler.slice(0, 100) }),
    },
];

describe("byte bound before JSON parsing", () => {
    test("a large valid payload (100 allocations, a reference, and a note) fits the 64 KiB payload cap and reaches the service", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const body = {
            idempotency_key: key(),
            transport_method: "SEA",
            reference: "R".repeat(100),
            note: "N".repeat(500),
            items: Array.from({ length: 100 }, (_, index) => ({ po_item_slug: `${index}`.padStart(3, "0") + "x".repeat(60), quantity: 1_000_000_000 })),
        };

        expect(bytes(body)).toBeGreaterThan(10 * 1024);
        expect(bytes(body)).toBeLessThan(64 * 1024);
        const response = await writeRequest(tokens.writer, "POST", `/${po.po_slug}/shipments`, body);

        // Past the byte limits and the shared schema, the save reaches the service: it answers 422 at `documents` (BR36, the
        // body has no file), not a 413 or a schema 422.
        expect(response.status).toBe(422);
        expect((await response.json() as { details?: Array<{ path: unknown[] }> }).details).toEqual([expect.objectContaining({ path: ["documents"] }), expect.objectContaining({ path: ["destination_warehouse_slug"] })]);
    });

    test("a payload part above 64 KiB is refused with 422, also when the whole body is small", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const body = { idempotency_key: key(), transport_method: "SEA", reference: "x".repeat(70 * 1024), items: [{ po_item_slug: po.po_item_slugs[0], quantity: 1 }] };

        const response = await writeRequest(tokens.writer, "POST", `/${po.po_slug}/shipments`, body);

        expect(response.status).toBe(422);
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("an oversized JSON body is refused with 413 on the production write, with and without a declared length (the shipment saves have the 101 MiB multipart limit)", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { items: [{ index: 0, qty: 1 }] });
        const huge = JSON.stringify({ filler: "x".repeat(MAX_BODY_BYTES + 1024) });

        const hugeBytes = Buffer.byteLength(huge);
        expect(hugeBytes).toBeGreaterThan(MAX_BODY_BYTES);

        for (const write of WRITES.filter((candidate) => candidate.method === "PUT")) {
            const url = `http://localhost${BASE}${write.path(po, shipment.slug)}`;
            // One request carries the declared byte count: the header is present and equals the body size.
            const declaredRequest = new Request(url, { method: write.method, headers: { ...headers(tokens.writer), "content-length": String(hugeBytes) }, body: huge });
            // The other is streamed and declares nothing: the header is absent, so only the byte counter can stop it.
            const stream = new ReadableStream<Uint8Array>({
                start(controller) {
                    const data = new TextEncoder().encode(huge);
                    for (let offset = 0; offset < data.length; offset += 16 * 1024) controller.enqueue(data.slice(offset, offset + 16 * 1024));
                    controller.close();
                },
            });
            const streamedRequest = new Request(url, { method: write.method, headers: headers(tokens.writer), body: stream, duplex: "half" } as RequestInit);
            expect([write.method, "declared header", Number(declaredRequest.headers.get("content-length"))]).toEqual([write.method, "declared header", hugeBytes]);
            expect([write.method, "streamed header", streamedRequest.headers.get("content-length")]).toEqual([write.method, "streamed header", null]);

            const declared = await app.request(declaredRequest);
            const chunked = await app.request(streamedRequest);

            expect([write.method, "declared", declared.status]).toEqual([write.method, "declared", 413]);
            expect([write.method, "chunked", chunked.status]).toEqual([write.method, "chunked", 413]);
        }
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("the limit applies after both permission checks: an oversized body from a reader or a stranger is 403 or 401", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { items: [{ index: 0, qty: 1 }] });
        const huge = JSON.stringify({ filler: "x".repeat(MAX_BODY_BYTES + 1024) });

        for (const write of WRITES) {
            const path = `${BASE}${write.path(po, shipment.slug)}`;
            expect((await app.request(path, { method: write.method, headers: headers(tokens.reader), body: huge })).status).toBe(403);
            expect((await app.request(path, { method: write.method, headers: { "content-type": "application/json" }, body: huge })).status).toBe(401);
        }
    });
});

describe("guards run before validation (L1)", () => {
    test("an invalid body gets 403 from a reader and from a writer without the read key, never 422", async () => {
        const po = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { items: [{ index: 0, qty: 1 }] });

        for (const write of WRITES) {
            for (const t of [tokens.reader, tokens.writeNoRead]) {
                const response = await app.request(`${BASE}${write.path(po, shipment.slug)}`, { method: write.method, headers: headers(t), body: JSON.stringify({ unknown_field: true }) });
                expect([write.method, response.status]).toEqual([write.method, 403]);
            }
            const writer = await writeRequest(tokens.writer, write.method, write.path(po, shipment.slug), { unknown_field: true });
            expect([write.method, writer.status]).toEqual([write.method, 422]);
        }
    });
});

describe("request log omits tracking mutation bodies (S03)", () => {
    const warn = spyOn(logger, "warn");
    const http = spyOn(logger, "http");
    afterEach(() => {
        warn.mockClear();
        http.mockClear();
    });
    const logged = () => JSON.stringify([...warn.mock.calls, ...http.mock.calls]);

    test("accepted, refused and unauthenticated writes leave their notes, references and reasons out of the log", async () => {
        const po = await seedItemTrackingPo({ quantities: [100], status: "RECEIVED" });
        const active = await seedItemTrackingPo({ quantities: [100] });
        const shipment = await seedShipment(po, { items: [{ index: 0, qty: 1 }] });
        const secret = "RAHASIA-LOG-9X";
        const acceptedPayload = { idempotency_key: key(), transport_method: "SEA", reference: secret, items: [{ po_item_slug: active.po_item_slugs[0], quantity: 1 }] };
        // BR36 and BR37: an accepted save carries a document and a finished item.
        const sent = await routeShipmentSave("POST", `/${active.po_slug}/shipments`, acceptedPayload);
        const acceptedForm = new FormData();
        acceptedForm.set("payload", JSON.stringify(sent.payload));
        for (const file of sent.files?.sj_files ?? []) acceptedForm.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, file);
        for (const file of sent.files?.packing_list_files ?? []) acceptedForm.append(PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, file);
        const accepted = await app.request(`${BASE}/${active.po_slug}/shipments`, { method: "POST", headers: { Authorization: `Bearer ${tokens.shipper}` }, body: acceptedForm });
        // Refused by validation (422), refused by the lifecycle (409 with a reason) and unauthenticated (401). Each
        // request declares its Content-Length, the condition under which the shared logger would re-read a small
        // refused body, so the omission (not a missing header) is what keeps the secret out of the log.
        const declared = (head: Record<string, string>, payload: unknown) => {
            const text = JSON.stringify(payload);
            return { headers: { ...head, "content-length": String(Buffer.byteLength(text)) }, body: text };
        };
        // The multipart body of the refused shipment save declares its length as well.
        const form = await multipartOf({ reference: secret });
        const invalid = await app.request(`${BASE}/${po.po_slug}/shipments`, {
            method: "POST",
            headers: { Authorization: `Bearer ${tokens.writer}`, "content-type": form.type, "content-length": String(form.bytes.byteLength) },
            body: form.bytes,
        });
        // The production save runs on a completed item PO (BR3 hides an old-row PO from it): 409, a first record is a new entry.
        const itemPo = await seedItemTrackingPo({ quantities: [100], status: "RECEIVED" });
        const lifecycle = await app.request(`${BASE}/${itemPo.po_slug}/items/${itemPo.po_item_slugs[0]}/production`, {
            method: "PUT", ...declared(headers(tokens.writer), { idempotency_key: key(), expected_revision: 0, stage: "WAITING", blocker_note: secret, reason: secret }),
        });
        const anonymous = await app.request(`${BASE}/${po.po_slug}/shipments/${shipment.slug}`, {
            method: "PATCH", ...declared({ "content-type": "application/json" }, { reference: secret }),
        });

        expect([accepted.status, invalid.status, lifecycle.status, anonymous.status]).toEqual([201, 422, 409, 401]);
        expect(logged()).not.toContain(secret);
        // The request metadata stays for EACH rejection (method, path and status all match one logged entry), and each
        // of those entries omits the body.
        const entries = ([...warn.mock.calls] as unknown[][]).map((call) => call[1] as Record<string, unknown>);
        const expected = [
            { method: "POST", path: `${BASE}/${po.po_slug}/shipments`, status: 422 },
            { method: "PUT", path: `${BASE}/${itemPo.po_slug}/items/${itemPo.po_item_slugs[0]}/production`, status: 409 },
            { method: "PATCH", path: `${BASE}/${po.po_slug}/shipments/${shipment.slug}`, status: 401 },
        ];
        for (const want of expected) {
            const found = entries.filter((meta) => meta.method === want.method && meta.path === want.path && meta.status === want.status);
            expect([want.method, want.path, want.status, found.length]).toEqual([want.method, want.path, want.status, 1]);
            expect(found[0]).toMatchObject(want);
            expect(found[0]).not.toHaveProperty("body");
        }
    });

    test("other Purchase routes keep their default request logging", async () => {
        const body = JSON.stringify({ visible_marker: "terlihat" });
        await app.request("/api/app/purchase/po", {
            method: "POST", headers: { ...headers(tokens.writer), "content-length": String(Buffer.byteLength(body)) }, body,
        });

        expect(logged()).toContain("terlihat");
    });
});

describe("mounted route inventory (BR24, AC35 backend boundary)", () => {
    test("the application exposes exactly the seventeen documented tracking routes and no export or report route on any method", () => {
        // Hono lists one entry per handler of a route (guards, validators, handler); the set is the distinct routes.
        const entries = app.routes
            .filter((route) => route.path.startsWith("/api/app/purchase/tracking"))
            .map((route) => `${route.method} ${route.path.replace("/api/app/purchase/tracking", "") || "/"}`);
        // Only the expected middleware entries are excluded: none are registered under the tracking path itself (the
        // authentication guards sit on the parent mount), so every `ALL` entry under it would be a surprise and fails.
        const EXPECTED_MIDDLEWARE: string[] = [];
        expect(entries.filter((entry) => entry.startsWith("ALL "))).toEqual(EXPECTED_MIDDLEWARE);
        const tracking = [...new Set(entries.filter((entry) => !EXPECTED_MIDDLEWARE.includes(entry)))].sort();

        expect(tracking).toEqual([
            "DELETE /:poSlug/items/:poItemSlug/batches/:batchSlug",
            "GET /",
            "GET /:poSlug",
            "GET /:poSlug/changes",
            "GET /:poSlug/eta-history",
            "GET /:poSlug/shipments",
            "GET /:poSlug/shipments/:shipmentSlug",
            "GET /deliveries",
            "GET /destination-warehouses",
            "GET /production-items",
            "PATCH /:poSlug/remark",
            "PATCH /:poSlug/shipments/:shipmentSlug",
            "POST /:poSlug/items/:poItemSlug/batches",
            "POST /:poSlug/shipments",
            "PUT /:poSlug/eta",
            "PUT /:poSlug/items/:poItemSlug/batches/:batchSlug",
            "PUT /:poSlug/items/:poItemSlug/production",
        ]);
        // The menu and the absence of an export action are frontend behavior and stay with the FE track.
    });

    test("a POST, PUT or DELETE to an export or report path is not found on any tracking path", async () => {
        for (const method of ["POST", "PUT", "DELETE"]) {
            for (const path of ["/export", "/report", "/csv"]) {
                const response = await app.request(`${BASE}${path}`, { method, headers: headers(tokens.writer), body: method === "DELETE" ? undefined : "{}" });
                expect([method, path, [404, 405].includes(response.status)]).toEqual([method, path, true]);
            }
        }
    });
});

describe("route registration structure (BSEC001)", () => {
    test("each of the seventeen registrations names its own guards; writes order read, write, limit, then validation (a shipment save: param, upload guard, limit)", async () => {
        const source = await Bun.file(new URL("../../../modules/application/purchase/tracking/tracking.route.ts", import.meta.url)).text();
        const chain = source.slice(source.indexOf("new Hono<"));
        const registrations = chain.split(/\n\s*\.(?=(?:get|put|post|patch|delete)\()/).slice(1);

        expect(registrations).toHaveLength(17);
        for (const registration of registrations) {
            const method = registration.slice(0, registration.indexOf("("));
            // The destination lookup is gated by the keys of a save with documents, not the tracking read key (BR12, AC29).
            if (registration.includes('"/destination-warehouses"')) {
                expect(registration).toContain("requirePerm(PERMISSIONS.purchase.trackingWrite)");
                expect(registration).toContain("requirePerm(PERMISSIONS.qc.incomingCreate)");
                expect(registration).not.toContain("requirePerm(PERMISSIONS.purchase.trackingRead)");
                continue;
            }
            expect(registration).toContain("requirePerm(PERMISSIONS.purchase.trackingRead)");
            if (method === "get") continue;
            const at = (needle: string) => registration.indexOf(needle);
            expect(at("requirePerm(PERMISSIONS.purchase.trackingRead)")).toBeLessThan(at("requirePerm(PERMISSIONS.purchase.trackingWrite)"));
            // The shipment saves are multipart: they have their own limit and no JSON validator (the controller parses the parts).
            const isShipmentSave = method !== "put" && registration.includes("/shipments");
            const limit = isShipmentSave ? "multipartFilesBodyLimit()" : "limitBody()";
            const firstValidator = isShipmentSave ? 'validate("param"' : 'validate("json"';
            expect(at("requirePerm(PERMISSIONS.purchase.trackingWrite)")).toBeLessThan(at(limit));
            if (!isShipmentSave) expect(at(limit)).toBeLessThan(at(firstValidator));
            if (isShipmentSave) {
                // BE-SEC-01: the param validator (cheap), then the upload grants, then the body limit; no JSON validator.
                expect(at("requirePerm(PERMISSIONS.purchase.trackingWrite)")).toBeLessThan(at(firstValidator));
                expect(at(firstValidator)).toBeLessThan(at("shipmentUploadGuard"));
                expect(at("shipmentUploadGuard")).toBeLessThan(at(limit));
                expect(registration).not.toContain('validate("json"');
            }
        }
        expect(registrations.filter((registration) => registration.startsWith("get"))).toHaveLength(9);
        // The day helper keeps the import used by the shared fixtures of this folder.
        expect(day("2026-01-01").toISOString()).toStartWith("2026-01-01");
    });
});
