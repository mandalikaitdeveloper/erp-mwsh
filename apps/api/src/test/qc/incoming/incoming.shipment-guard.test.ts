import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupDirectScenario, seedLinkedIncoming } from "./incoming.direct.fixture.js";
import { LOCAL_PURCHASE_KEYS, SYSTEM_ACTOR } from "./incoming.fixture.js";

// bun test --serial src/test/qc/incoming/incoming.shipment-guard.test.ts
// shipment-arrival BR8, BR10, BR20 / AC12, AC14, AC26 / X5: QC PATCH and cancel refuse an incoming linked to a shipment.
// S4-2b T11: the incoming comes from the item shipment save (item PO, main RM Warehouse, Q).
const BASE = "/api/app/qc/incoming";
const MESSAGE = "Dokumen QC ini dibuat dari pengiriman PO Tracking. Ubah dari PO Tracking.";
let token = "";

beforeAll(async () => {
    token = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, PERMISSIONS.qc.incomingCancel, ...LOCAL_PURCHASE_KEYS], is_system: false, email: "staff@test.local",
    });
});
beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

const send = (method: "PATCH" | "POST", path: string, body: unknown, bearer: string | null = token) =>
    app.request(path, {
        method,
        headers: { "content-type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
        body: JSON.stringify(body),
    });
const code = async (response: Response) => ((await response.json()) as { code?: string; message?: string });

describe("AC12 BR8 X5: QC PATCH of a linked incoming", () => {
    test("answers 409 INCOMING_FROM_SHIPMENT and keeps the quantity", async () => {
        const linked = await seedLinkedIncoming();
        const slug = linked.incoming.slug;

        const response = await send("PATCH", `${BASE}/${slug}`, {
            expected_version: linked.incoming.version, idempotency_key: crypto.randomUUID(), notes: "ubah",
            items: [{ po_item_slug: linked.po.po_item_slugs[0], sj_qty: 10 }],
        });

        expect(response.status).toBe(409);
        const body = await code(response);
        expect(body.code).toBe("INCOMING_FROM_SHIPMENT");
        expect(body.message).toBe(MESSAGE);
        const stored = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug }, include: { items: true } });
        expect(stored.version).toBe(linked.incoming.version);
        expect(stored.notes).toBe(linked.incoming.notes);
        expect(Number(stored.items[0]!.sj_qty)).toBe(60);
    });

    test("refuses before the version check: a stale version still answers INCOMING_FROM_SHIPMENT", async () => {
        const linked = await seedLinkedIncoming();

        const response = await send("PATCH", `${BASE}/${linked.incoming.slug}`, { expected_version: 99, idempotency_key: crypto.randomUUID(), notes: "x" });

        expect(response.status).toBe(409);
        expect((await code(response)).code).toBe("INCOMING_FROM_SHIPMENT");
    });

    test("the service refuses a note-only change as well, and writes no audit event", async () => {
        const linked = await seedLinkedIncoming();
        const before = await prisma.qCAuditEvent.count({ where: { incoming: { slug: linked.incoming.slug } } });

        await expect(incomingService.update(linked.incoming.slug, { expected_version: linked.incoming.version, idempotency_key: crypto.randomUUID(), notes: "x" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "INCOMING_FROM_SHIPMENT" });

        expect(await prisma.qCAuditEvent.count({ where: { incoming: { slug: linked.incoming.slug } } })).toBe(before);
    });

    test("401 without a token", async () => {
        expect((await send("PATCH", `${BASE}/any-slug`, {}, null)).status).toBe(401);
    });
});

describe("AC14 BR10: QC cancel of a linked incoming", () => {
    test("answers 409 INCOMING_FROM_SHIPMENT; the incoming, the link, and the shipment stay as they were", async () => {
        const linked = await seedLinkedIncoming();

        const response = await send("POST", `${BASE}/${linked.incoming.slug}/cancel`, {
            expected_version: linked.incoming.version, idempotency_key: crypto.randomUUID(), reason: "Batal",
        });

        expect(response.status).toBe(409);
        expect((await code(response)).code).toBe("INCOMING_FROM_SHIPMENT");
        const stored = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: linked.incoming.slug }, include: { items: true } });
        expect(stored.status).toBe("AWAITING_RECEIPT");
        expect(stored.tracking_shipment_id).toBe(linked.shipment.id);
        expect(Number(stored.items[0]!.allocated_qty)).toBe(60);
        const shipment = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: linked.shipment.id } });
        // The shipment stays as the fixture left it: the refusal writes nothing (the revision is the one read after the seed).
        expect(shipment.revision).toBe(linked.shipment.revision);
        expect(shipment.arrived_on).toBeNull();
    });

    test("401 without a token", async () => {
        expect((await send("POST", `${BASE}/any-slug/cancel`, {}, null)).status).toBe(401);
    });
});

describe("AC26 BR20: an incoming made by Tandai Tiba before the release follows the same guards", () => {
    test("the old incoming waits for Terima Fisik and QC can neither change nor cancel it", async () => {
        const linked = await seedLinkedIncoming();
        expect(linked.incoming.status).toBe("AWAITING_RECEIPT");

        const patch = await send("PATCH", `${BASE}/${linked.incoming.slug}`, { expected_version: linked.incoming.version, idempotency_key: crypto.randomUUID(), notes: "x" });
        const cancel = await send("POST", `${BASE}/${linked.incoming.slug}/cancel`, { expected_version: linked.incoming.version, idempotency_key: crypto.randomUUID(), reason: "Batal" });

        expect(patch.status).toBe(409);
        expect(cancel.status).toBe(409);
    });
});
