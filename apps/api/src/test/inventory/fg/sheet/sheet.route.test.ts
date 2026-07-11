import { describe, test, expect, beforeAll, afterAll, afterEach, spyOn } from "bun:test";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { NotFoundError, ConflictError, ServiceUnavailableError } from "../../../../lib/errors.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../setup.js";
import * as sheetService from "../../../../modules/application/inventory/fg/sheet/sheet.service.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;

const resyncOneSpy       = spyOn(sheetService, "resyncOne");
const resyncFailedSpy    = spyOn(sheetService, "resyncFailed");
const resyncAllSpy       = spyOn(sheetService, "resyncAll");
const resyncAllStatusSpy = spyOn(sheetService, "getResyncAllStatus");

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
    resyncAllStatusSpy.mockReset();
});

afterAll(() => {
    resyncOneSpy.mockRestore();
    resyncFailedSpy.mockRestore();
    resyncAllSpy.mockRestore();
    resyncAllStatusSpy.mockRestore();
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

const VALID_SLUG = "test-fg-slug";

describe("POST /api/app/inventory/fg/sheet/resync/:slug", () => {
    test("202 happy path", async () => {
        resyncOneSpy.mockImplementation(async (_slug) => ({
            fgId: "550e8400-e29b-41d4-a716-446655440000",
            jobId: `upsert-550e8400-e29b-41d4-a716-446655440000`,
            state: "queued" as const,
        }));

        const res = await app.request(`/api/app/inventory/fg/sheet/resync/${VALID_SLUG}`, {
            method:  "POST",
            headers: auth(superToken),
        });

        expect(res.status).toBe(202);
        const body = await res.json() as { data: { state: string } };
        expect(body.data.state).toBe("queued");
    });

    test("404 when FG not found", async () => {
        resyncOneSpy.mockImplementation(async () => { throw new NotFoundError("not found"); });

        const res = await app.request(`/api/app/inventory/fg/sheet/resync/${VALID_SLUG}`, {
            method:  "POST",
            headers: auth(superToken),
        });
        expect(res.status).toBe(404);
    });

    test("401 without token", async () => {
        const res = await app.request(`/api/app/inventory/fg/sheet/resync/${VALID_SLUG}`, {
            method: "POST",
        });
        expect(res.status).toBe(401);
    });

    test("403 without permission", async () => {
        resyncOneSpy.mockImplementation(async (_slug) => ({
            fgId: "550e8400-e29b-41d4-a716-446655440000",
            jobId: `upsert-550e8400-e29b-41d4-a716-446655440000`,
            state: "queued" as const,
        }));
        const res = await app.request(`/api/app/inventory/fg/sheet/resync/${VALID_SLUG}`, {
            method:  "POST",
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});

describe("POST /api/app/inventory/fg/sheet/resync-failed", () => {
    test("202 happy path", async () => {
        resyncFailedSpy.mockImplementation(async () => ({ enqueued: 5, total: 5 }));

        const res = await app.request("/api/app/inventory/fg/sheet/resync-failed", {
            method:  "POST",
            headers: auth(superToken),
        });

        expect(res.status).toBe(202);
        const body = await res.json() as { data: { enqueued: number; total: number } };
        expect(body.data.enqueued).toBe(5);
    });

    test("401 without token", async () => {
        const res = await app.request("/api/app/inventory/fg/sheet/resync-failed", {
            method: "POST",
        });
        expect(res.status).toBe(401);
    });
});

describe("POST /api/app/inventory/fg/sheet/resync-all", () => {
    test("202 happy path", async () => {
        resyncAllSpy.mockImplementation(async () => ({ jobId: "fg-sheet-resync-all", state: "queued" as const }));
        const res = await app.request("/api/app/inventory/fg/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(202);
    });

    test("409 saat sudah berjalan", async () => {
        resyncAllSpy.mockImplementation(async () => { throw new ConflictError("Resync sedang berjalan"); });
        const res = await app.request("/api/app/inventory/fg/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(409);
    });

    test("503 saat sync nonaktif", async () => {
        resyncAllSpy.mockImplementation(async () => { throw new ServiceUnavailableError("Sheet sync nonaktif"); });
        const res = await app.request("/api/app/inventory/fg/sheet/resync-all", { method: "POST", headers: auth(superToken) });
        expect(res.status).toBe(503);
    });

    test("403 tanpa permission", async () => {
        const res = await app.request("/api/app/inventory/fg/sheet/resync-all", { method: "POST", headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });
});

describe("GET /api/app/inventory/fg/sheet/resync-all/status", () => {
    test("200 dengan progress", async () => {
        resyncAllStatusSpy.mockImplementation(async () => ({
            jobId: "fg-sheet-resync-all", state: "active" as const, synced: 7500, total: 12000, percent: 62.5,
        }));
        const res = await app.request("/api/app/inventory/fg/sheet/resync-all/status", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { synced: number; percent: number } };
        expect(body.data.synced).toBe(7500);
        expect(body.data.percent).toBe(62.5);
    });

    test("404 saat job tidak ada", async () => {
        resyncAllStatusSpy.mockImplementation(async () => { throw new NotFoundError("Job resync tidak ditemukan"); });
        const res = await app.request("/api/app/inventory/fg/sheet/resync-all/status", { headers: auth(superToken) });
        expect(res.status).toBe(404);
    });
});

