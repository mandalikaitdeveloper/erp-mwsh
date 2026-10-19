import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseQCHandoverSchema } from "@erp/shared/qc/handover/handover.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupQcIncoming, jakartaDate, LOCAL_PURCHASE_KEYS } from "../incoming/incoming.fixture.js";
import { seedCountedLot, type CountedLot } from "../qc-flow.fixture.js";

// Q09/Q10/Q11: every handover route has a validator, a permission, and an activity log on mutation.
const BASE = "/api/app/qc/handover";
const tokens = { none: "", readOnly: "", writer: "", category: "" };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

beforeAll(async () => {
    tokens.none = await token([]);
    tokens.readOnly = await token([PERMISSIONS.qc.handoverRead, ...LOCAL_PURCHASE_KEYS]);
    tokens.writer = await token([
        PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite, PERMISSIONS.qc.handoverSubmit, PERMISSIONS.qc.handoverCancel, ...LOCAL_PURCHASE_KEYS,
    ]);
    tokens.category = await token([PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite]);
});
let lot: CountedLot;
beforeEach(async () => {
    await cleanupQcIncoming();
    lot = await seedCountedLot({ qty: 20, good: 20 });
});
afterEach(cleanupQcIncoming);

const json = (t: string) => ({ Authorization: `Bearer ${t}`, "content-type": "application/json" });
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const send = (t: string, method: string, path: string, payload: Record<string, unknown>) =>
    app.request(path, { method, headers: json(t), body: JSON.stringify(payload) });
const draftBody = (overrides: Record<string, unknown> = {}) => ({
    source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: lot.ctx.destination.slug, occurred_on: jakartaDate(),
    idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty: 10 }], ...overrides,
});
type HandoverBody = { data: { slug: string; version: number; revision: number; status: string } };

describe("draft routes /qc/handover", () => {
    test("POST needs qc:handover:write and the PO category read key; 422 for server-owned fields; 201 then 200", async () => {
        expect((await app.request(BASE, { method: "POST", body: JSON.stringify(draftBody()) })).status).toBe(401);
        expect((await send(tokens.none, "POST", BASE, draftBody())).status).toBe(403);
        expect((await send(tokens.readOnly, "POST", BASE, draftBody())).status).toBe(403);
        expect((await send(tokens.category, "POST", BASE, draftBody())).status).toBe(403);
        expect((await send(tokens.writer, "POST", BASE, draftBody({ status: "APPROVED" }))).status).toBe(422);
        expect((await send(tokens.writer, "POST", BASE, draftBody({ revision: 3 }))).status).toBe(422);
        expect((await send(tokens.writer, "POST", BASE, draftBody({ destination_warehouse_slug: lot.ctx.qcWarehouse.slug }))).status).toBe(422);
        const payload = draftBody();
        const first = await send(tokens.writer, "POST", BASE, payload);
        expect(first.status).toBe(201);
        const created = await first.json() as HandoverBody;
        expect(ResponseQCHandoverSchema.safeParse(created.data).success).toBe(true);
        expect((await send(tokens.writer, "POST", BASE, payload)).status).toBe(200);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: created.data.slug } } })).toBe(1);
    });

    test("GET, PATCH, submit, and cancel need their keys", async () => {
        const created = await (await send(tokens.writer, "POST", BASE, draftBody())).json() as HandoverBody;
        const slug = created.data.slug;
        const list = await app.request(`${BASE}?status=DRAFT`, { headers: auth(tokens.readOnly) });
        expect(list.status).toBe(200);
        expect(((await list.json()) as { data: { items: Array<{ slug: string }> } }).data.items.map((item) => item.slug)).toEqual([slug]);
        expect((await app.request(`${BASE}/${slug}`, { headers: auth(tokens.readOnly) })).status).toBe(200);
        expect((await app.request(`${BASE}/${slug}`, { headers: auth(tokens.none) })).status).toBe(403);
        expect((await app.request(`${BASE}/qch-unknown`, { headers: auth(tokens.writer) })).status).toBe(404);

        expect((await send(tokens.readOnly, "PATCH", `${BASE}/${slug}`, { expected_version: 1, idempotency_key: crypto.randomUUID(), notes: "x" })).status).toBe(403);
        const revised = await send(tokens.writer, "PATCH", `${BASE}/${slug}`, {
            expected_version: 1, idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 4, qty: 12 }],
        });
        expect(revised.status).toBe(200);
        expect(((await revised.json()) as HandoverBody).data).toMatchObject({ revision: 2, version: 2 });
        expect((await send(tokens.readOnly, "POST", `${BASE}/${slug}/submit`, { expected_version: 2, idempotency_key: crypto.randomUUID() })).status).toBe(403);
        const submitted = await send(tokens.writer, "POST", `${BASE}/${slug}/submit`, { expected_version: 2, idempotency_key: crypto.randomUUID() });
        expect(submitted.status).toBe(200);
        expect((await send(tokens.writer, "POST", `${BASE}/${slug}/cancel`, { expected_version: 3, idempotency_key: crypto.randomUUID() })).status).toBe(422);
        const cancelled = await send(tokens.writer, "POST", `${BASE}/${slug}/cancel`, { expected_version: 3, idempotency_key: crypto.randomUUID(), reason: "Batal" });
        expect(cancelled.status).toBe(200);
        expect(((await cancelled.json()) as HandoverBody).data.status).toBe("CANCELLED");
    });
});
