import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupQcIncoming, createInput, jakartaDate, LOCAL_PURCHASE_KEYS, QC_INCOMING_KEYS, seedQcContext, type QcContext } from "./incoming.fixture.js";

// Q04 Langkah 5: every Incoming route has a validator and a permission (QC-24).
const BASE = "/api/app/qc/incoming";
const ALL_PERMS = getAllPermissions().map((permission) => permission.key);
const tokens = { super: "", none: "", readOnly: "", createNoCategory: "", local: "" };
const token = (perms: string[], is_system = false, sub = TEST_STAFF_ID) =>
    encryptAccess({ sub, role: is_system ? "superadmin" : "staff", perms, is_system, email: is_system ? "superadmin@test.local" : "staff@test.local" });

beforeAll(async () => {
    tokens.super = await token(ALL_PERMS, true, TEST_SUPERADMIN_ID);
    tokens.none = await token([]);
    tokens.readOnly = await token([PERMISSIONS.qc.incomingRead, ...LOCAL_PURCHASE_KEYS]);
    tokens.createNoCategory = await token(QC_INCOMING_KEYS);
    tokens.local = await token([...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS]);
});
let ctx: QcContext;
beforeEach(async () => {
    await cleanupQcIncoming();
    ctx = await seedQcContext({ ordered: [100] });
});
afterEach(cleanupQcIncoming);

const json = (t: string) => ({ Authorization: `Bearer ${t}`, "content-type": "application/json" });
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const send = (t: string, method: string, path: string, payload: Record<string, unknown>) =>
    app.request(path, { method, headers: json(t), body: JSON.stringify(payload) });
type IncomingBody = { data: { slug: string; version: number; status: string; items?: Array<{ allocated_qty: number }> } };

describe("POST /qc/incoming", () => {
    test("401 without a token and 403 without qc:incoming:create or the PO category key", async () => {
        expect((await app.request(BASE, { method: "POST", body: JSON.stringify(createInput(ctx)) })).status).toBe(401);
        expect((await app.request(BASE)).status).toBe(401);
        expect((await send(tokens.none, "POST", BASE, createInput(ctx))).status).toBe(403);
        expect((await send(tokens.readOnly, "POST", BASE, createInput(ctx))).status).toBe(403);
        expect((await send(tokens.createNoCategory, "POST", BASE, createInput(ctx))).status).toBe(403);
        expect(await prisma.qCIncoming.count()).toBe(0);
    });

    test("201 once, 200 on an identical retry with one activity log, 409 on another payload, 422 on server-owned fields", async () => {
        const payload = createInput(ctx);
        const first = await send(tokens.local, "POST", BASE, payload);
        expect(first.status).toBe(201);
        const created = await first.json() as IncomingBody;
        expect(ResponseQCIncomingSchema.safeParse(created.data).success).toBe(true);
        const retry = await send(tokens.local, "POST", BASE, payload);
        expect(retry.status).toBe(200);
        expect(((await retry.json()) as IncomingBody).data.slug).toBe(created.data.slug);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: created.data.slug } } })).toBe(1);
        expect((await send(tokens.local, "POST", BASE, { ...payload, sj_number: "SJ-CHANGED" })).status).toBe(409);
        expect((await send(tokens.local, "POST", BASE, { ...payload, idempotency_key: undefined })).status).toBe(422);
        expect((await send(tokens.local, "POST", BASE, { ...payload, idempotency_key: crypto.randomUUID(), status: "QUANTITY_CHECK" })).status).toBe(422);
        // Create does not accept received_qty (route picks po_item_slug and sj_qty).
        expect((await send(tokens.local, "POST", BASE, {
            ...payload, idempotency_key: crypto.randomUUID(), items: [{ po_item_slug: ctx.po.po_item_slugs[0], sj_qty: 5, received_qty: 5 }],
        })).status).toBe(422);
        expect((await send(tokens.local, "POST", BASE, {
            ...payload, idempotency_key: crypto.randomUUID(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], sj_qty: 5 }, { po_item_slug: ctx.po.po_item_slugs[0], sj_qty: 5 }],
        })).status).toBe(422);
        expect((await send(tokens.local, "POST", BASE, { ...payload, idempotency_key: crypto.randomUUID(), expected_po_version: 9 })).status).toBe(409);
    });
});

describe("GET, PATCH, and cancel /qc/incoming", () => {
    test("list and detail need qc:incoming:read; unknown slug is 404", async () => {
        const created = await (await send(tokens.local, "POST", BASE, createInput(ctx))).json() as IncomingBody;
        const list = await app.request(`${BASE}?po_slug=${ctx.po.po_slug}`, { headers: auth(tokens.readOnly) });
        expect(list.status).toBe(200);
        const listBody = await list.json() as { data: { items: Array<{ slug: string }>; total: number } };
        expect(listBody.data.items.map((item) => item.slug)).toEqual([created.data.slug]);
        const detail = await app.request(`${BASE}/${created.data.slug}`, { headers: auth(tokens.readOnly) });
        expect(detail.status).toBe(200);
        expect(ResponseQCIncomingSchema.safeParse(((await detail.json()) as IncomingBody).data).success).toBe(true);
        expect((await app.request(`${BASE}/${created.data.slug}`, { headers: auth(tokens.none) })).status).toBe(403);
        expect((await app.request(`${BASE}/qci-unknown`, { headers: auth(tokens.local) })).status).toBe(404);
        expect((await app.request(`${BASE}?take=500`, { headers: auth(tokens.local) })).status).toBe(422);
    });

    test("PATCH edits before receive and cancel releases the allocation", async () => {
        const created = await (await send(tokens.local, "POST", BASE, createInput(ctx))).json() as IncomingBody;
        const slug = created.data.slug;
        expect((await send(tokens.readOnly, "PATCH", `${BASE}/${slug}`, { expected_version: 1, idempotency_key: crypto.randomUUID(), notes: "x" })).status).toBe(403);
        const edited = await send(tokens.local, "PATCH", `${BASE}/${slug}`, {
            expected_version: 1, idempotency_key: crypto.randomUUID(), items: [{ po_item_slug: ctx.po.po_item_slugs[0], sj_qty: 40 }],
        });
        expect(edited.status).toBe(200);
        expect(((await edited.json()) as IncomingBody).data.items?.[0]?.allocated_qty).toBe(40);
        expect((await send(tokens.local, "PATCH", `${BASE}/${slug}`, { expected_version: 2, idempotency_key: crypto.randomUUID(), status: "CANCELLED" })).status).toBe(422);

        expect((await send(tokens.local, "POST", `${BASE}/${slug}/cancel`, { expected_version: 2, idempotency_key: crypto.randomUUID() })).status).toBe(422);
        const cancelKey = crypto.randomUUID();
        const cancelled = await send(tokens.local, "POST", `${BASE}/${slug}/cancel`, { expected_version: 2, idempotency_key: cancelKey, reason: "Batal" });
        expect(cancelled.status).toBe(200);
        expect(((await cancelled.json()) as IncomingBody).data.status).toBe("CANCELLED");
        const replay = await send(tokens.local, "POST", `${BASE}/${slug}/cancel`, { expected_version: 2, idempotency_key: cancelKey, reason: "Batal" });
        expect(replay.status).toBe(200);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: `Cancelled QC Incoming` } } })).toBe(1);
    });
});

describe("POST /qc/incoming/:slug/receive", () => {
    test("needs qc:incoming:receive; 201 once, 200 on retry, 422 on create-only fields or a missing received_on", async () => {
        const created = await (await send(tokens.local, "POST", BASE, createInput(ctx))).json() as IncomingBody;
        const path = `${BASE}/${created.data.slug}/receive`;
        const payload = {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60, supplier_batch: "B-ROUTE" }],
        };
        expect((await app.request(path, { method: "POST", body: JSON.stringify(payload) })).status).toBe(401);
        const noReceive = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, ...LOCAL_PURCHASE_KEYS]);
        expect((await send(noReceive, "POST", path, payload)).status).toBe(403);
        expect((await send(tokens.local, "POST", path, { ...payload, received_on: undefined })).status).toBe(422);
        expect((await send(tokens.local, "POST", path, { ...payload, items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60, sj_qty: 60 }] })).status).toBe(422);
        expect((await send(tokens.local, "POST", path, { ...payload, items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 0 }] })).status).toBe(422);

        const first = await send(tokens.local, "POST", path, payload);
        expect(first.status).toBe(201);
        const body = await first.json() as IncomingBody;
        expect(ResponseQCIncomingSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.status).toBe("QUANTITY_CHECK");
        const retry = await send(tokens.local, "POST", path, payload);
        expect(retry.status).toBe(200);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: `Received QC Incoming` } } })).toBe(1);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
    });
});
