import { describe, test, expect, beforeAll, afterEach, afterAll, spyOn } from "bun:test";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { ConflictError, NotFoundError, ServiceUnavailableError } from "../../../../lib/errors.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../setup.js";
import * as fragSheetService from "../../../../modules/application/suppliers/fragrance/sheet/sheet.service.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;

const resyncOneSpy          = spyOn(fragSheetService, "resyncOne");
const resyncFailedSpy       = spyOn(fragSheetService, "resyncFailed");
const resyncAllSpy          = spyOn(fragSheetService, "resyncAll");
const getResyncAllStatusSpy = spyOn(fragSheetService, "getResyncAllStatus");

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS,
        is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [],
        is_system: false, email: "staff@test.local",
    });
});

afterEach(() => {
    resyncOneSpy.mockReset();
    resyncFailedSpy.mockReset();
    resyncAllSpy.mockReset();
    getResyncAllStatusSpy.mockReset();
});

afterAll(() => {
    resyncOneSpy.mockRestore();
    resyncFailedSpy.mockRestore();
    resyncAllSpy.mockRestore();
    getResyncAllStatusSpy.mockRestore();
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

describe("POST /api/app/suppliers/fragrance/sheet/resync/:slug", () => {
    test("202 happy path", async () => {
        resyncOneSpy.mockImplementation(async () => ({
            slug: "frag-supplier", jobId: "upsert-frag-supplier", state: "queued" as const,
        }));
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync/frag-supplier", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(202);
        const body = await res.json() as { data: { state: string; slug: string } };
        expect(body.data.state).toBe("queued");
    });

    test("422 slug whitespace", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync/%20", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(422);
        expect(resyncOneSpy).not.toHaveBeenCalled();
    });

    test("404 supplier tidak ditemukan / non-fragrance", async () => {
        resyncOneSpy.mockImplementation(async () => { throw new NotFoundError("Supplier tidak ditemukan"); });
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync/ghost", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(404);
    });

    test("503 sync disabled", async () => {
        resyncOneSpy.mockImplementation(async () => { throw new ServiceUnavailableError("Sheet sync nonaktif"); });
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync/frag-supplier", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(503);
    });

    test("401 tanpa token", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync/frag-supplier", { method: "POST" });
        expect(res.status).toBe(401);
    });

    test("403 tanpa perm supplier:fragrance:update", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync/frag-supplier", {
            method: "POST", headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});

describe("POST /api/app/suppliers/fragrance/sheet/resync-failed", () => {
    test("202 happy path", async () => {
        resyncFailedSpy.mockImplementation(async () => ({ enqueued: 1, total: 2 }));
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-failed", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(202);
        const body = await res.json() as { data: { enqueued: number; total: number } };
        expect(body.data).toEqual({ enqueued: 1, total: 2 });
    });

    test("503 sync disabled", async () => {
        resyncFailedSpy.mockImplementation(async () => { throw new ServiceUnavailableError("Sheet sync nonaktif"); });
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-failed", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(503);
    });

    test("401 tanpa token", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-failed", { method: "POST" });
        expect(res.status).toBe(401);
    });

    test("403 tanpa perm", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-failed", {
            method: "POST", headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});

describe("POST /api/app/suppliers/fragrance/sheet/resync-all", () => {
    test("202 happy path", async () => {
        resyncAllSpy.mockImplementation(async () => ({ jobId: "supplier-fragrance-sheet-resync-all", state: "queued" }));
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(202);
    });

    test("409 sudah berjalan", async () => {
        resyncAllSpy.mockImplementation(async () => { throw new ConflictError("Resync sedang berjalan"); });
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(409);
    });

    test("503 sync disabled", async () => {
        resyncAllSpy.mockImplementation(async () => { throw new ServiceUnavailableError("Sheet sync nonaktif"); });
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(503);
    });

    test("403 tanpa perm", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-all", { method: "POST", headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });
});

describe("GET /api/app/suppliers/fragrance/sheet/resync-all/status", () => {
    test("200 dengan progress", async () => {
        getResyncAllStatusSpy.mockImplementation(async () => ({
            jobId: "supplier-fragrance-sheet-resync-all", state: "active", synced: 3, total: 6, percent: 50,
        }));
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-all/status", { method: "GET", headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { synced: number } };
        expect(body.data.synced).toBe(3);
    });

    test("404 job tidak ada", async () => {
        getResyncAllStatusSpy.mockImplementation(async () => { throw new NotFoundError("Job resync tidak ditemukan"); });
        const res = await app.request("/api/app/suppliers/fragrance/sheet/resync-all/status", { method: "GET", headers: auth(superToken) });
        expect(res.status).toBe(404);
    });
});

