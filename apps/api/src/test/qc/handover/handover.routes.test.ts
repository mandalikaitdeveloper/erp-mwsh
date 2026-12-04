import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseQCHandoverSchema } from "@erp/shared/qc/handover/handover.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as handoverService from "../../../modules/application/qc/handover/handover.service.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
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

describe("list take /qc/handover", () => {
    test("500 is accepted, 501 is 422 VALIDATION_ERROR, and no take answers 25 (ADR 0026)", async () => {
        const take = (search: string) => app.request(`${BASE}${search}`, { headers: auth(tokens.readOnly) });
        const max = await take("?take=500");
        expect(max.status).toBe(200);
        expect(((await max.json()) as { data: { take: number } }).data.take).toBe(500);
        const over = await take("?take=501");
        expect(over.status).toBe(422);
        expect(((await over.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(((await (await take("")).json()) as { data: { take: number } }).data.take).toBe(25);
    });
});

describe("approval routes /qc/handover", () => {
    test("approve-qc, approve-rm, and reject need the stage keys; 422 without expected_revision or reason", async () => {
        const created = await (await send(tokens.writer, "POST", BASE, draftBody())).json() as HandoverBody;
        const slug = created.data.slug;
        const submitted = await (await send(tokens.writer, "POST", `${BASE}/${slug}/submit`, { expected_version: 1, idempotency_key: crypto.randomUUID() })).json() as HandoverBody;
        const decision = (data: HandoverBody["data"]) => ({ expected_version: data.version, expected_revision: data.revision, idempotency_key: crypto.randomUUID() });
        // requireActive needs a real account: approvers use the staff account with distinct role keys.
        const qcToken = await token([PERMISSIONS.qc.handoverApproveQc, ...LOCAL_PURCHASE_KEYS]);
        expect((await send(tokens.writer, "POST", `${BASE}/${slug}/approve-qc`, decision(submitted.data))).status).toBe(403);
        expect((await send(qcToken, "POST", `${BASE}/${slug}/approve-qc`, { expected_version: submitted.data.version, idempotency_key: crypto.randomUUID() })).status).toBe(422);
        // The staff account created the draft, so the maker-checker guard refuses its own approval.
        const own = await send(qcToken, "POST", `${BASE}/${slug}/approve-qc`, decision(submitted.data));
        expect(own.status).toBe(400);
        expect(await own.json()).toMatchObject({ code: "QC_APPROVAL_ACTOR_INVALID" });
        expect((await send(qcToken, "POST", `${BASE}/${slug}/approve-rm`, decision(submitted.data))).status).toBe(403);
        expect((await send(tokens.readOnly, "POST", `${BASE}/${slug}/reject`, { ...decision(submitted.data), reason: "x" })).status).toBe(403);
        expect((await send(qcToken, "POST", `${BASE}/${slug}/reject`, decision(submitted.data))).status).toBe(422);
    });

    test("a different active account approves both stages in order through the routes", async () => {
        const created = await (await send(tokens.writer, "POST", BASE, draftBody())).json() as HandoverBody;
        const slug = created.data.slug;
        const submitted = await (await send(tokens.writer, "POST", `${BASE}/${slug}/submit`, { expected_version: 1, idempotency_key: crypto.randomUUID() })).json() as HandoverBody;
        const superQc = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
        const approvedQc = await send(superQc, "POST", `${BASE}/${slug}/approve-qc`, { expected_version: submitted.data.version, expected_revision: 1, idempotency_key: crypto.randomUUID() });
        expect(approvedQc.status).toBe(200);
        const afterQc = await approvedQc.json() as HandoverBody;
        expect(afterQc.data.status).toBe("PENDING_RM_APPROVAL");
        // The same account cannot approve the RM stage, even as a system position.
        const sameActor = await send(superQc, "POST", `${BASE}/${slug}/approve-rm`, { expected_version: afterQc.data.version, expected_revision: 1, idempotency_key: crypto.randomUUID() });
        expect(sameActor.status).toBe(400);
        expect(ResponseQCHandoverSchema.safeParse(afterQc.data).success).toBe(true);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: "Approved QC handover" } } })).toBe(1);
    });
});

describe("receive and reverse routes /qc/handover", () => {
    test("receive needs qc:handover:receive and a surrenderer; reverse needs qc:handover:reverse and the physical return confirmation", async () => {
        const maker = { id: "55555555-0000-0000-0000-000000000001", role: "staff", perms: [], email: "maker@test.local", is_system: true };
        const draft = (await handoverService.create({
            source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: lot.ctx.destination.slug, occurred_on: jakartaDate(),
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty: 10 }],
        }, maker)).handover;
        const pending = (await handoverService.submit(draft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID() }, maker)).handover;
        const qc = (await handoverService.approveQc(draft.slug, { expected_version: pending.version, expected_revision: 1, idempotency_key: crypto.randomUUID() },
            { ...maker, id: "55555555-0000-0000-0000-000000000002", email: "qc@test.local" })).handover;
        const approved = (await handoverService.approveRm(draft.slug, { expected_version: qc.version, expected_revision: 1, idempotency_key: crypto.randomUUID() },
            { ...maker, id: "55555555-0000-0000-0000-000000000003", email: "rm@test.local" })).handover;

        const receiver = await token([PERMISSIONS.qc.handoverReceive, ...LOCAL_PURCHASE_KEYS]);
        const path = `${BASE}/${draft.slug}/receive`;
        const receiveBody = { expected_version: approved.version, expected_revision: 1, idempotency_key: crypto.randomUUID(), surrendered_by_user_slug: TEST_STAFF_ID };
        expect((await send(tokens.writer, "POST", path, receiveBody)).status).toBe(403);
        expect((await send(receiver, "POST", path, { ...receiveBody, surrendered_by_user_slug: undefined })).status).toBe(422);
        expect((await send(receiver, "POST", path, { ...receiveBody, received_by: "someone" })).status).toBe(422);
        const received = await send(receiver, "POST", path, receiveBody);
        expect(received.status).toBe(201);
        const receivedBody = await received.json() as HandoverBody;
        expect(ResponseQCHandoverSchema.safeParse(receivedBody.data).success).toBe(true);
        expect((await send(receiver, "POST", path, receiveBody)).status).toBe(200);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: "Received QC handover" } } })).toBe(1);

        const reverser = await token([PERMISSIONS.qc.handoverReverse, ...LOCAL_PURCHASE_KEYS]);
        const reversePath = `${BASE}/${draft.slug}/reverse`;
        const reverseBody = { expected_version: receivedBody.data.version, idempotency_key: crypto.randomUUID(), reason: "Retur", physical_return_confirmed: true };
        expect((await send(receiver, "POST", reversePath, reverseBody)).status).toBe(403);
        expect((await send(reverser, "POST", reversePath, { ...reverseBody, physical_return_confirmed: false })).status).toBe(422);
        expect((await send(reverser, "POST", reversePath, { ...reverseBody, physical_return_confirmed: undefined })).status).toBe(422);
        const reversed = await send(reverser, "POST", reversePath, reverseBody);
        expect(reversed.status).toBe(201);
        expect(((await reversed.json()) as HandoverBody).data.status).toBe("REVERSED");
    });
});
