import { describe, test, expect, beforeAll, afterEach, afterAll, spyOn } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { ConflictError, NotFoundError, ServiceUnavailableError } from "../../../lib/errors.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../setup.js";
import * as sheetService from "../../../modules/application/suppliers/sheet/sheet.service.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;

const resyncOneSpy          = spyOn(sheetService, "resyncOne");
const resyncFailedSpy       = spyOn(sheetService, "resyncFailed");
const resyncAllSpy          = spyOn(sheetService, "resyncAll");
const getResyncAllStatusSpy = spyOn(sheetService, "getResyncAllStatus");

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

describe("POST /api/app/suppliers/sheet/resync/:slug", () => {
    test("202 happy path", async () => {
        resyncOneSpy.mockImplementation(async () => ({
            slug: "test-supplier", jobId: "upsert-test-supplier", state: "queued" as const,
        }));
        const res = await app.request("/api/app/suppliers/sheet/resync/test-supplier", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(202);
        const body = await res.json() as { data: { state: string; slug: string } };
        expect(body.data.state).toBe("queued");
        expect(body.data.slug).toBe("test-supplier");
    });

    test("422 slug whitespace", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync/%20", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(422);
        expect(resyncOneSpy).not.toHaveBeenCalled();
    });

    test("404 supplier tidak ditemukan", async () => {
        resyncOneSpy.mockImplementation(async () => { throw new NotFoundError("Supplier tidak ditemukan"); });
        const res = await app.request("/api/app/suppliers/sheet/resync/ghost", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(404);
    });

    test("503 sync disabled", async () => {
        resyncOneSpy.mockImplementation(async () => { throw new ServiceUnavailableError("Sheet sync nonaktif"); });
        const res = await app.request("/api/app/suppliers/sheet/resync/test-supplier", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(503);
    });

    test("401 tanpa token", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync/test-supplier", { method: "POST" });
        expect(res.status).toBe(401);
    });

    test("403 tanpa perm supplier:update", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync/test-supplier", {
            method: "POST", headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});

describe("POST /api/app/suppliers/sheet/resync-failed", () => {
    test("202 happy path", async () => {
        resyncFailedSpy.mockImplementation(async () => ({ enqueued: 2, total: 3 }));
        const res = await app.request("/api/app/suppliers/sheet/resync-failed", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(202);
        const body = await res.json() as { data: { enqueued: number; total: number } };
        expect(body.data).toEqual({ enqueued: 2, total: 3 });
    });

    test("503 sync disabled", async () => {
        resyncFailedSpy.mockImplementation(async () => { throw new ServiceUnavailableError("Sheet sync nonaktif"); });
        const res = await app.request("/api/app/suppliers/sheet/resync-failed", {
            method: "POST", headers: auth(superToken),
        });
        expect(res.status).toBe(503);
    });

    test("401 tanpa token", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync-failed", { method: "POST" });
        expect(res.status).toBe(401);
    });

    test("403 tanpa perm", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync-failed", {
            method: "POST", headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});

describe("POST /api/app/suppliers/sheet/resync-all", () => {
    test("202 happy path", async () => {
        resyncAllSpy.mockImplementation(async () => ({ jobId: "supplier-sheet-resync-all", state: "queued" }));
        const res = await app.request("/api/app/suppliers/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(202);
        const body = await res.json() as { data: { state: string } };
        expect(body.data.state).toBe("queued");
    });

    test("409 sudah berjalan", async () => {
        resyncAllSpy.mockImplementation(async () => { throw new ConflictError("Resync sedang berjalan"); });
        const res = await app.request("/api/app/suppliers/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(409);
    });

    test("503 sync disabled", async () => {
        resyncAllSpy.mockImplementation(async () => { throw new ServiceUnavailableError("Sheet sync nonaktif"); });
        const res = await app.request("/api/app/suppliers/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(503);
    });

    test("403 tanpa perm", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync-all", { method: "POST", headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("401 tanpa token", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync-all", { method: "POST" });
        expect(res.status).toBe(401);
    });
});

describe("GET /api/app/suppliers/sheet/resync-all/status", () => {
    test("200 dengan progress", async () => {
        getResyncAllStatusSpy.mockImplementation(async () => ({
            jobId: "supplier-sheet-resync-all", state: "active", synced: 5, total: 10, percent: 50,
        }));
        const res = await app.request("/api/app/suppliers/sheet/resync-all/status", { method: "GET", headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { synced: number; percent: number } };
        expect(body.data.synced).toBe(5);
        expect(body.data.percent).toBe(50);
    });

    test("404 job tidak ada", async () => {
        getResyncAllStatusSpy.mockImplementation(async () => { throw new NotFoundError("Job resync tidak ditemukan"); });
        const res = await app.request("/api/app/suppliers/sheet/resync-all/status", { method: "GET", headers: auth(superToken) });
        expect(res.status).toBe(404);
    });

    test("403 tanpa perm", async () => {
        const res = await app.request("/api/app/suppliers/sheet/resync-all/status", { method: "GET", headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });
});

