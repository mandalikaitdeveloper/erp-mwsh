import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import {
    OUTLET_UPLOAD_MAX_FILE_BYTES,
    OUTLET_UPLOAD_MAX_ROWS,
    ResponseOutletUploadDetailSchema,
    ResponseOutletUploadPreviewSchema,
    ResponseOutletUploadSchema,
} from "../../../modules/application/outlet/upload/upload.schema.js";
import { resolveOutletPeriodPath } from "../../../modules/application/outlet/upload/upload.shared.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const PREFIX = "UPR-";
const OUT = `${PREFIX}OUT`;
const FG = `${PREFIX}FG`;

let superToken: string;
let bypassToken: string;
let noPermToken: string;
let salesToken: string;
let bardatToken: string;
let storageRoot = "";

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const row = (over: Record<string, unknown> = {}) => ({
    outlet_code: OUT,
    product_code: FG,
    date: "2026-04-07",
    quantity: 1,
    ...over,
});

const jsonForm = (value: unknown, name = "sales.json"): FormData => {
    const form = new FormData();
    form.append("file", new File([JSON.stringify(value)], name, { type: "application/json" }));
    return form;
};

const activeBytes = (kind: "SALES" | "BARDAT", year: number, month: number): Promise<string | null> =>
    readFile(resolveOutletPeriodPath(kind, year, month), "utf8").catch(() => null);

async function cleanup() {
    await prisma.outlet.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { slug: "upr-ref" } });
    await prisma.unit.deleteMany({ where: { slug: "upr-ref" } });
    await prisma.finishGoodSize.deleteMany({ where: { size: 9946 } });
    const keys = await redisClient.keys("outlet:json:*");
    if (keys.length > 0) await redisClient.del(...keys);
}

beforeAll(async () => {
    storageRoot = await mkdtemp(join(tmpdir(), "outlet-json-routes-"));
    process.env.OUTLET_JSON_STORAGE_DIR = storageRoot;
    await cleanup();
    await prisma.outlet.create({ data: { code: OUT, slug: "upr-out", name: "Route Outlet" } });
    const [category, unit, size] = await Promise.all([
        prisma.itemCategory.upsert({ where: { slug: "upr-ref" }, update: {}, create: { slug: "upr-ref", name: "UPR REF" } }),
        prisma.unit.upsert({ where: { slug: "upr-ref" }, update: {}, create: { slug: "upr-ref", name: "UPR REF UNIT" } }),
        prisma.finishGoodSize.upsert({ where: { size: 9946 }, update: {}, create: { size: 9946 } }),
    ]);
    // AC1: a DISCONTINUE FG item is a valid product.
    await prisma.item.create({ data: { sku: FG, type: "FG", name: "Route FG", status: "DISCONTINUE", category_id: category.id, unit_id: unit.id, size_id: size.id, gender: "WOMEN", updated_by: PREFIX } });

    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: "superadmin@test.local",
    });
    bypassToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local",
    });
    salesToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: ["outlet:sales:upload"], is_system: false, email: "sales.uploader@test.local",
    });
    bardatToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: ["outlet:bardat:upload"], is_system: false, email: "bardat.uploader@test.local",
    });
});

afterAll(async () => {
    delete process.env.OUTLET_JSON_STORAGE_DIR;
    await cleanup();
    await rm(storageRoot, { recursive: true, force: true });
});

const SALES_PREVIEW = "/api/app/outlet/sales/upload/preview";
const BARDAT_PREVIEW = "/api/app/outlet/bardat/upload/preview";

describe("upload routes — auth", () => {
    test("401 without token on every endpoint", async () => {
        const calls: Array<[string, string]> = [
            ["POST", SALES_PREVIEW],
            ["POST", BARDAT_PREVIEW],
            ["GET", `${SALES_PREVIEW}/${crypto.randomUUID()}?page=1&take=25`],
            ["GET", `${BARDAT_PREVIEW}/${crypto.randomUUID()}?page=1&take=25`],
            ["POST", "/api/app/outlet/sales/upload/execute"],
            ["POST", "/api/app/outlet/bardat/upload/execute"],
        ];
        for (const [method, path] of calls) {
            const res = await app.request(path, { method, body: method === "POST" ? jsonForm([row()]) : undefined });
            expect(res.status).toBe(401);
        }
    });

    test("403 for non-system token without the upload permission", async () => {
        const preview = await app.request(SALES_PREVIEW, { method: "POST", headers: auth(noPermToken), body: jsonForm([row()]) });
        expect(preview.status).toBe(403);
        const execute = await app.request("/api/app/outlet/sales/upload/execute", {
            method: "POST", headers: { ...auth(noPermToken), "Content-Type": "application/json" },
            body: JSON.stringify({ upload_id: crypto.randomUUID() }),
        });
        expect(execute.status).toBe(403);
    });

    test("is_system bypass and kind-scoped positive permission", async () => {
        const bypass = await app.request(SALES_PREVIEW, { method: "POST", headers: auth(bypassToken), body: jsonForm([row({ date: "2026-04-01" })]) });
        expect(bypass.status).toBe(201);

        const scoped = await app.request(BARDAT_PREVIEW, { method: "POST", headers: auth(bardatToken), body: jsonForm([row({ date: "2026-04-02" })], "bardat.json") });
        expect(scoped.status).toBe(201);
    });
});

describe("upload routes — happy path", () => {
    test("sales preview → GET (paginated invalid) → execute writes the active file", async () => {
        const previewRes = await app.request(SALES_PREVIEW, {
            method: "POST", headers: auth(superToken),
            body: jsonForm([
                row({ date: "2026-05-01", quantity: 1 }),
                row({ date: "2026-05-02", quantity: "x" }),
                row({ date: "2026-05-03", quantity: null }),
            ]),
        });
        expect(previewRes.status).toBe(201);
        const previewBody = await previewRes.json() as { status: string; data: unknown };
        expect(previewBody.status).toBe("success");
        const previewParsed = ResponseOutletUploadPreviewSchema.safeParse(previewBody.data);
        expect(previewParsed.success).toBe(true);
        if (!previewParsed.success) throw new Error("unreachable");
        expect(await activeBytes("SALES", 2026, 5)).toBeNull();

        const uploadId = previewParsed.data.upload_id;
        const getRes = await app.request(`${SALES_PREVIEW}/${uploadId}?page=1&take=1`, { headers: auth(superToken) });
        expect(getRes.status).toBe(200);
        const getBody = await getRes.json() as { data: unknown };
        const detailParsed = ResponseOutletUploadDetailSchema.safeParse(getBody.data);
        expect(detailParsed.success).toBe(true);
        if (detailParsed.success) {
            expect(detailParsed.data.invalid.total).toBe(2);
            expect(detailParsed.data.invalid.items).toHaveLength(1);
        }

        const execRes = await app.request("/api/app/outlet/sales/upload/execute", {
            method: "POST", headers: { ...auth(superToken), "Content-Type": "application/json" },
            body: JSON.stringify({ upload_id: uploadId }),
        });
        expect(execRes.status).toBe(200);
        const execBody = await execRes.json() as { data: unknown };
        const execParsed = ResponseOutletUploadSchema.safeParse(execBody.data);
        expect(execParsed.success).toBe(true);
        if (execParsed.success) expect(execParsed.data.replaced).toBe(false);
        expect(await activeBytes("SALES", 2026, 5)).toBe(
            JSON.stringify([{ outlet_code: OUT, product_code: FG, date: "2026-05-01", quantity: 1 }]),
        );
    });

    test("bardat preview + execute writes its own kind file", async () => {
        const previewRes = await app.request(BARDAT_PREVIEW, {
            method: "POST", headers: auth(superToken), body: jsonForm([row({ date: "2026-06-15", quantity: 4 })], "bardat.json"),
        });
        expect(previewRes.status).toBe(201);
        const previewBody = await previewRes.json() as { data: { upload_id: string } };
        const execRes = await app.request("/api/app/outlet/bardat/upload/execute", {
            method: "POST", headers: { ...auth(superToken), "Content-Type": "application/json" },
            body: JSON.stringify({ upload_id: previewBody.data.upload_id }),
        });
        expect(execRes.status).toBe(200);
        expect(await activeBytes("BARDAT", 2026, 6)).toContain('"quantity":4');
    });

    test("filename traversal string is display-only; the active path stays server-generated", async () => {
        const previewRes = await app.request(SALES_PREVIEW, {
            method: "POST", headers: auth(superToken),
            body: jsonForm([row({ date: "2026-07-01", quantity: 2 })], "../../evil.json"),
        });
        expect(previewRes.status).toBe(201);
        const previewBody = await previewRes.json() as { data: { upload_id: string; original_filename: string } };
        expect(previewBody.data.original_filename).toContain("evil");
        const execRes = await app.request("/api/app/outlet/sales/upload/execute", {
            method: "POST", headers: { ...auth(superToken), "Content-Type": "application/json" },
            body: JSON.stringify({ upload_id: previewBody.data.upload_id }),
        });
        expect(execRes.status).toBe(200);
        expect(await activeBytes("SALES", 2026, 7)).toContain('"quantity":2');
    });
});

describe("upload routes — request boundaries", () => {
    test("400 for non-multipart, missing file, unsupported extension and malformed JSON", async () => {
        const nonMultipart = await app.request(SALES_PREVIEW, {
            method: "POST", headers: { ...auth(superToken), "Content-Type": "application/json" }, body: JSON.stringify([row()]),
        });
        expect(nonMultipart.status).toBe(400);

        const missing = new FormData();
        const missingRes = await app.request(SALES_PREVIEW, { method: "POST", headers: auth(superToken), body: missing });
        expect(missingRes.status).toBe(400);

        const wrongExt = new FormData();
        wrongExt.append("file", new File(["[]"], "sales.txt", { type: "text/plain" }));
        const wrongExtRes = await app.request(SALES_PREVIEW, { method: "POST", headers: auth(superToken), body: wrongExt });
        expect(wrongExtRes.status).toBe(400);

        const malformed = new FormData();
        malformed.append("file", new File(["{not json"], "sales.json", { type: "application/json" }));
        const malformedRes = await app.request(SALES_PREVIEW, { method: "POST", headers: auth(superToken), body: malformed });
        expect(malformedRes.status).toBe(400);
    });

    test("413 for file size, row limit and multipart body limit", async () => {
        const bigFile = new FormData();
        bigFile.append("file", new File([new Uint8Array(OUTLET_UPLOAD_MAX_FILE_BYTES + 1)], "big.json", { type: "application/json" }));
        expect((await app.request(SALES_PREVIEW, { method: "POST", headers: auth(superToken), body: bigFile })).status).toBe(413);

        const manyRows = Array.from({ length: OUTLET_UPLOAD_MAX_ROWS + 1 }, () => row());
        expect((await app.request(SALES_PREVIEW, { method: "POST", headers: auth(superToken), body: jsonForm(manyRows) })).status).toBe(413);

        const oversizedBody = new FormData();
        oversizedBody.append("file", new File([new Uint8Array(OUTLET_UPLOAD_MAX_FILE_BYTES + 1024 * 1024 + 1024)], "huge.json", { type: "application/json" }));
        expect((await app.request(SALES_PREVIEW, { method: "POST", headers: auth(superToken), body: oversizedBody })).status).toBe(413);
    });

    test("422 for invalid execute body, param and query", async () => {
        const badBody = await app.request("/api/app/outlet/sales/upload/execute", {
            method: "POST", headers: { ...auth(superToken), "Content-Type": "application/json" }, body: JSON.stringify({ upload_id: "nope" }),
        });
        expect(badBody.status).toBe(422);

        const badParam = await app.request(`${SALES_PREVIEW}/not-a-uuid?page=1&take=25`, { headers: auth(superToken) });
        expect(badParam.status).toBe(422);

        const badQuery = await app.request(`${SALES_PREVIEW}/${crypto.randomUUID()}?page=1&take=101`, { headers: auth(superToken) });
        expect(badQuery.status).toBe(422);
    });
});

describe("upload routes — ownership and concurrency", () => {
    test("404 for another actor or the wrong kind", async () => {
        const previewRes = await app.request(BARDAT_PREVIEW, {
            method: "POST", headers: auth(salesToken), body: jsonForm([row({ date: "2026-08-01", quantity: 1 })], "bardat.json"),
        });
        // salesToken lacks outlet:bardat:upload → 403 first (correct security boundary)
        expect(previewRes.status).toBe(403);

        const own = await app.request(BARDAT_PREVIEW, {
            method: "POST", headers: auth(bardatToken), body: jsonForm([row({ date: "2026-08-01", quantity: 1 })], "bardat.json"),
        });
        expect(own.status).toBe(201);
        const uploadId = (await own.json() as { data: { upload_id: string } }).data.upload_id;

        const wrongKind = await app.request(`/api/app/outlet/sales/upload/preview/${uploadId}?page=1&take=25`, { headers: auth(salesToken) });
        expect(wrongKind.status).toBe(404);
        const wrongActor = await app.request(`/api/app/outlet/bardat/upload/preview/${uploadId}?page=1&take=25`, { headers: auth(superToken) });
        expect(wrongActor.status).toBe(404);
    });

    test("409 when a preview is stale against a newer commit", async () => {
        const p1 = await app.request(SALES_PREVIEW, { method: "POST", headers: auth(superToken), body: jsonForm([row({ date: "2026-09-01", quantity: 1 })]) });
        const p2 = await app.request(SALES_PREVIEW, { method: "POST", headers: auth(superToken), body: jsonForm([row({ date: "2026-09-01", quantity: 2 })]) });
        const id1 = (await p1.json() as { data: { upload_id: string } }).data.upload_id;
        const id2 = (await p2.json() as { data: { upload_id: string } }).data.upload_id;

        const first = await app.request("/api/app/outlet/sales/upload/execute", {
            method: "POST", headers: { ...auth(superToken), "Content-Type": "application/json" }, body: JSON.stringify({ upload_id: id1 }),
        });
        expect(first.status).toBe(200);
        const second = await app.request("/api/app/outlet/sales/upload/execute", {
            method: "POST", headers: { ...auth(superToken), "Content-Type": "application/json" }, body: JSON.stringify({ upload_id: id2 }),
        });
        expect(second.status).toBe(409);
    });

    test("AC4: an item sent to Trash after the preview answers 409 and keeps the old file", async () => {
        const exec = (uploadId: string) => app.request("/api/app/outlet/sales/upload/execute", {
            method: "POST", headers: { ...auth(salesToken), "Content-Type": "application/json" }, body: JSON.stringify({ upload_id: uploadId }),
        });
        const seed = await app.request(SALES_PREVIEW, { method: "POST", headers: auth(salesToken), body: jsonForm([row({ date: "2026-10-01", quantity: 1 })]) });
        const seedId = (await seed.json() as { data: { upload_id: string } }).data.upload_id;
        expect((await exec(seedId)).status).toBe(200);
        const oldBytes = await activeBytes("SALES", 2026, 10);
        expect(oldBytes).not.toBeNull();

        const next = await app.request(SALES_PREVIEW, { method: "POST", headers: auth(salesToken), body: jsonForm([row({ date: "2026-10-02", quantity: 9 })]) });
        expect(next.status).toBe(201);
        const nextId = (await next.json() as { data: { upload_id: string } }).data.upload_id;

        await prisma.item.update({ where: { sku: FG }, data: { deleted_at: new Date() } });
        try {
            const res = await exec(nextId);
            expect(res.status).toBe(409);
            const body = await res.json() as { message: string };
            expect(body.message).toBe("Master berubah sejak preview, buat preview ulang");
            expect(await activeBytes("SALES", 2026, 10)).toBe(oldBytes);
        } finally {
            await prisma.item.update({ where: { sku: FG }, data: { deleted_at: null } });
        }
    });
});
