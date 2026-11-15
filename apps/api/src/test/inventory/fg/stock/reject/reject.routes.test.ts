import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { ResponseRejectFGSchema } from "@erp/shared/inventory/fg/stock/reject/reject.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../../../app.js";
import prisma from "../../../../../config/prisma.js";
import { encryptAccess } from "../../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../../lib/permissions.js";
import * as s3Lib from "../../../../../lib/s3.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../../setup.js";
import { deleteItems, seedItem } from "../../fg-item.fixture.js";

// S06 Langkah 4/5: every reject route has a validator and a permission; outlet read does not grant reject (ST-12).
const BASE = "/api/app/inventory/fg/stock/rejects";
const P = "RJR-";
const SUPER_EMAIL = "superadmin@test.local";
const ALL_PERMS = getAllPermissions().map((p) => p.key);
const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`);
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const period = new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`);

const tokens = { super: "", none: "", outletRead: "", rejectOnly: "", reverseOnly: "", readNoReject: "" };
const token = (perms: string[], is_system = false, sub = TEST_STAFF_ID) =>
    encryptAccess({ sub, role: "staff", perms, is_system, email: is_system ? SUPER_EMAIL : "staff@test.local" });

async function cleanup() {
    const fgs = await prisma.item.findMany({ where: { sku: { startsWith: P } }, select: { id: true } });
    const fgIds = fgs.map((fg) => fg.id);
    const docs = await prisma.stockConditionDocument.findMany({ where: { OR: [{ item_id: { in: fgIds } }, { entity_id: { in: fgIds } }] }, select: { id: true } });
    const docIds = docs.map((doc) => doc.id);
    await prisma.stockMovement.deleteMany({ where: { OR: [{ item_id: { in: fgIds } }, { entity_id: { in: fgIds } }] } });
    await prisma.stockDocumentAttachment.deleteMany({ where: { document_id: { in: docIds } } });
    // Reversal documents reference their original (FK RESTRICT): delete them first.
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: docIds }, reversal_of_id: { not: null } } });
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: docIds } } });
    await deleteItems({ sku: { startsWith: P } });
    await prisma.warehouse.deleteMany({ where: { slug: "rjr-wh" } });
}

beforeAll(async () => {
    tokens.super = await token(ALL_PERMS, true, TEST_SUPERADMIN_ID);
    tokens.none = await token([]);
    tokens.outletRead = await token([PERMISSIONS.outlet.stockRead, PERMISSIONS.inventory.fgStockRead]);
    tokens.rejectOnly = await token([PERMISSIONS.inventory.fgStockReject]);
    tokens.reverseOnly = await token([PERMISSIONS.inventory.fgStockRead, PERMISSIONS.inventory.fgStockReverseReject]);
    tokens.readNoReject = await token(ALL_PERMS.filter((key) => key !== PERMISSIONS.inventory.fgStockReject));
});

beforeEach(async () => {
    await cleanup();
    const fg = await seedItem({ sku: `${P}FG`, slug: "rjr-fg", name: "Route Reject FG", roles: ["FG"] });
    const wh = await prisma.warehouse.create({ data: { slug: "rjr-wh", name: "Route Reject WH", type: ["FINISH_GOODS"] } });
    await prisma.itemStock.create({ data: { item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", period_month: period, qty: 50 } });
});
afterEach(cleanup);
afterAll(() => {
    putSpy.mockRestore();
    deleteSpy.mockRestore();
    presignSpy.mockRestore();
});

const json = (t: string) => ({ Authorization: `Bearer ${t}`, "content-type": "application/json" });
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const body = (overrides: Record<string, unknown> = {}) => ({
    fg_slug: "rjr-fg", location_type: "WAREHOUSE", location_slug: "rjr-wh", occurred_on: today, qty: 3,
    reason: `Route reject ${crypto.randomUUID()}`, idempotency_key: crypto.randomUUID(), ...overrides,
});
const post = (t: string, payload: Record<string, unknown>, path = BASE) =>
    app.request(path, { method: "POST", headers: json(t), body: JSON.stringify(payload) });

type DocumentBody = { data: { slug: string; version: number; status: string; attachments: Array<{ slug: string }> } };

describe("POST /inventory/fg/stock/rejects", () => {
    test("401 without a token", async () => {
        expect((await app.request(BASE, { method: "POST", body: JSON.stringify(body()) })).status).toBe(401);
        expect((await app.request(BASE)).status).toBe(401);
    });

    test("403 for a read-only outlet user and for a user without the reject key (ST-12)", async () => {
        expect((await post(tokens.outletRead, body())).status).toBe(403);
        expect((await post(tokens.none, body())).status).toBe(403);
        expect((await post(tokens.readNoReject, body())).status).toBe(403);
        expect(await prisma.stockConditionDocument.count({ where: { location_id: { not: "" }, entity_type: "FG", reason: { startsWith: "Route reject" } } })).toBe(0);
    });

    test("201 once, 200 on an identical retry with one activity log, 409 on a different payload, 422 on an invalid body", async () => {
        const payload = body();
        const first = await post(tokens.super, payload);
        expect(first.status).toBe(201);
        const created = await first.json() as DocumentBody;
        expect(ResponseRejectFGSchema.safeParse(created.data).success).toBe(true);
        const retry = await post(tokens.super, payload);
        expect(retry.status).toBe(200);
        expect(((await retry.json()) as DocumentBody).data.slug).toBe(created.data.slug);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: created.data.slug } } })).toBe(1);
        const conflict = await post(tokens.super, { ...payload, qty: 4 });
        expect(conflict.status).toBe(409);
        expect((await post(tokens.super, { ...payload, idempotency_key: undefined })).status).toBe(422);
        expect((await post(tokens.super, { ...payload, idempotency_key: crypto.randomUUID(), stock_condition: "GOOD" })).status).toBe(422);
        expect((await post(tokens.super, { ...payload, idempotency_key: crypto.randomUUID(), qty: 1000 })).status).toBe(400);
    });

    test("a reject-only user can create but cannot read the list without fg-stock read", async () => {
        expect((await post(tokens.rejectOnly, body())).status).toBe(201);
        expect((await app.request(BASE, { headers: auth(tokens.rejectOnly) })).status).toBe(403);
    });
});

describe("GET and reverse /inventory/fg/stock/rejects", () => {
    test("list and detail require fg-stock read and reject; reverse requires reverse-reject", async () => {
        const created = await (await post(tokens.super, body())).json() as DocumentBody;
        const slug = created.data.slug;
        const list = await app.request(`${BASE}?fg_slug=rjr-fg`, { headers: auth(tokens.super) });
        expect(list.status).toBe(200);
        expect(((await list.json()) as { data: { items: Array<{ slug: string }> } }).data.items.map((d) => d.slug)).toEqual([slug]);
        expect((await app.request(`${BASE}/${slug}`, { headers: auth(tokens.super) })).status).toBe(200);
        expect((await app.request(`${BASE}/${slug}`, { headers: auth(tokens.outletRead) })).status).toBe(403);
        expect((await app.request(`${BASE}/scd-unknown`, { headers: auth(tokens.super) })).status).toBe(404);

        const reverseBody = { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Route reverse" };
        expect((await post(tokens.rejectOnly, reverseBody, `${BASE}/${slug}/reverse`)).status).toBe(403);
        const reversed = await post(tokens.reverseOnly, reverseBody, `${BASE}/${slug}/reverse`);
        expect(reversed.status).toBe(201);
        expect((await post(tokens.reverseOnly, reverseBody, `${BASE}/${slug}/reverse`)).status).toBe(200);
        expect((await post(tokens.reverseOnly, { ...reverseBody, idempotency_key: crypto.randomUUID() }, `${BASE}/${slug}/reverse`)).status).toBe(409);
        expect((await post(tokens.reverseOnly, { reason: "x" }, `${BASE}/${slug}/reverse`)).status).toBe(422);
    });
});

describe("attachments /inventory/fg/stock/rejects/:slug/attachments", () => {
    const upload = (t: string, slug: string, fields: Record<string, string>, file?: File) => {
        const form = new FormData();
        for (const [key, value] of Object.entries(fields)) form.append(key, value);
        if (file) form.append("file", file);
        return app.request(`${BASE}/${slug}/attachments`, { method: "POST", headers: auth(t), body: form });
    };
    const pdf = () => new File([Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(16)])], "bukti.pdf", { type: "application/pdf" });

    test("upload 201, download 200, delete 200; permissions follow the document", async () => {
        const created = await (await post(tokens.super, body())).json() as DocumentBody;
        const slug = created.data.slug;
        const fields = { title: "Foto", expected_version: "1", idempotency_key: crypto.randomUUID() };
        expect((await upload(tokens.outletRead, slug, fields, pdf())).status).toBe(403);
        const uploaded = await upload(tokens.super, slug, fields, pdf());
        expect(uploaded.status).toBe(201);
        const attachment = (await uploaded.json() as { data: { slug: string } }).data;
        expect((await upload(tokens.super, slug, fields, pdf())).status).toBe(200);
        expect((await upload(tokens.super, slug, { ...fields, idempotency_key: crypto.randomUUID() })).status).toBe(422);
        expect((await upload(tokens.super, slug, { title: "Foto", idempotency_key: crypto.randomUUID() }, pdf())).status).toBe(422);

        const download = await app.request(`${BASE}/${slug}/attachments/${attachment.slug}/download`, { headers: auth(tokens.super) });
        expect(download.status).toBe(200);
        expect((await app.request(`${BASE}/${slug}/attachments/${attachment.slug}/download`, { headers: auth(tokens.outletRead) })).status).toBe(403);

        const remove = (t: string) => app.request(`${BASE}/${slug}/attachments/${attachment.slug}`, {
            method: "DELETE", headers: json(t), body: JSON.stringify({ expected_version: 2, idempotency_key: crypto.randomUUID(), reason: "Salah file" }),
        });
        expect((await remove(tokens.rejectOnly)).status).toBe(403);
        expect((await remove(tokens.super)).status).toBe(200);
        expect((await app.request(`${BASE}/${slug}/attachments/${attachment.slug}/download`, { headers: auth(tokens.super) })).status).toBe(404);
    });
});
