import { describe, test, expect, beforeAll, afterAll, afterEach, spyOn } from "bun:test";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { NotFoundError, ConflictError } from "../../../../lib/errors.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../setup.js";
import * as importService from "../../../../modules/application/inventory/fg/import/import.service.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;
let inventoryWriterToken: string;
let forecastEdarToken: string;

const previewSpy    = spyOn(importService, "preview");
const getPreviewSpy = spyOn(importService, "getPreview");
const executeSpy    = spyOn(importService, "execute");
const getStatusSpy  = spyOn(importService, "getStatus");

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS,
        is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [],
        is_system: false, email: "staff@test.local",
    });
    inventoryWriterToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: ["inventory:fg:write"],
        is_system: false, email: "staff@test.local",
    });
    forecastEdarToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:edar-manage"],
        is_system: false, email: "staff@test.local",
    });
});

afterEach(() => {
    previewSpy.mockReset();
    getPreviewSpy.mockReset();
    executeSpy.mockReset();
    getStatusSpy.mockReset();
});

afterAll(() => {
    previewSpy.mockRestore();
    getPreviewSpy.mockRestore();
    executeSpy.mockRestore();
    getStatusSpy.mockRestore();
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const IMPORT_ID = crypto.randomUUID();

describe("POST /api/app/inventory/fg/import/preview", () => {
    test("201 happy path", async () => {
        previewSpy.mockResolvedValueOnce({
            import_id: IMPORT_ID,
            total: 10,
            valid: 10,
            invalid: 0,
            rows: [],
            createdAt: Date.now(),
        });

        const formData = new FormData();
        formData.append("file", new File(["dummy"], "test.csv", { type: "text/csv" }));

        const res = await app.request("/api/app/inventory/fg/import/preview", {
            method:  "POST",
            headers: auth(superToken),
            body:    formData,
        });

        expect(res.status).toBe(201);
        const body = await res.json() as { data: { import_id: string } };
        expect(body.data.import_id).toBe(IMPORT_ID);
    });

    test("201 with inventory write and no forecast permissions", async () => {
        previewSpy.mockResolvedValueOnce({
            import_id: IMPORT_ID,
            total: 1,
            valid: 1,
            invalid: 0,
            rows: [],
            createdAt: Date.now(),
        });
        const formData = new FormData();
        formData.append("file", new File(["dummy"], "test.csv", { type: "text/csv" }));

        const res = await app.request("/api/app/inventory/fg/import/preview", {
            method: "POST",
            headers: auth(inventoryWriterToken),
            body: formData,
        });

        expect(res.status).toBe(201);
    });

    test("401 without token", async () => {
        const res = await app.request("/api/app/inventory/fg/import/preview", {
            method: "POST",
        });
        expect(res.status).toBe(401);
    });

    test("403 without permission", async () => {
        const res = await app.request("/api/app/inventory/fg/import/preview", {
            method:  "POST",
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });

    test("400 wrong MIME type (xlsx rejected)", async () => {
        const formData = new FormData();
        formData.append("file", new File(["dummy"], "test.xlsx", {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }));
        const res = await app.request("/api/app/inventory/fg/import/preview", {
            method:  "POST",
            headers: auth(superToken),
            body:    formData,
        });
        expect(res.status).toBe(400);
    });
});

describe("GET /api/app/inventory/fg/import/preview/:import_id", () => {
    test("200 happy path", async () => {
        getPreviewSpy.mockResolvedValueOnce({
            import_id: IMPORT_ID,
            total: 5,
            valid: 5,
            invalid: 0,
            rows: [],
            createdAt: Date.now(),
        });

        const res = await app.request(`/api/app/inventory/fg/import/preview/${IMPORT_ID}`, {
            method:  "GET",
            headers: auth(superToken),
        });

        expect(res.status).toBe(200);
        const body = await res.json() as { data: { total: number } };
        expect(body.data.total).toBe(5);
    });

    test("404 when cache missing", async () => {
        getPreviewSpy.mockRejectedValueOnce(new NotFoundError("not found"));

        const res = await app.request(`/api/app/inventory/fg/import/preview/${IMPORT_ID}`, {
            method:  "GET",
            headers: auth(superToken),
        });

        expect(res.status).toBe(404);
    });
});

describe("POST /api/app/inventory/fg/import/execute", () => {
    test("202 happy path", async () => {
        executeSpy.mockResolvedValueOnce({
            import_id: IMPORT_ID,
            jobId: IMPORT_ID,
            state: "queued",
        });

        const res = await app.request("/api/app/inventory/fg/import/execute", {
            method:  "POST",
            headers: { ...auth(superToken), "Content-Type": "application/json" },
            body:    JSON.stringify({ import_id: IMPORT_ID, mode: "update" }),
        });

        expect(res.status).toBe(202);
    });

    test("202 with inventory write only: the import writes no forecast parameter (BR13)", async () => {
        executeSpy.mockResolvedValueOnce({
            import_id: IMPORT_ID,
            jobId: IMPORT_ID,
            state: "queued",
        });
        const res = await app.request("/api/app/inventory/fg/import/execute", {
            method: "POST",
            headers: { ...auth(inventoryWriterToken), "Content-Type": "application/json" },
            body: JSON.stringify({ import_id: IMPORT_ID, mode: "update" }),
        });

        expect(res.status).toBe(202);
        expect(executeSpy).toHaveBeenCalled();
    });

    test("403 without inventory write", async () => {
        const res = await app.request("/api/app/inventory/fg/import/execute", {
            method: "POST",
            headers: { ...auth(noPermToken), "Content-Type": "application/json" },
            body: JSON.stringify({ import_id: IMPORT_ID, mode: "update" }),
        });

        expect(res.status).toBe(403);
        expect(executeSpy).not.toHaveBeenCalled();
    });

    test("403 with forecast:edar-manage alone and no enqueue", async () => {
        const res = await app.request("/api/app/inventory/fg/import/execute", {
            method: "POST",
            headers: { ...auth(forecastEdarToken), "Content-Type": "application/json" },
            body: JSON.stringify({ import_id: IMPORT_ID, mode: "update" }),
        });

        expect(res.status).toBe(403);
        expect(executeSpy).not.toHaveBeenCalled();
    });

    test("409 when lock conflict", async () => {
        executeSpy.mockRejectedValueOnce(new ConflictError("in progress"));

        const res = await app.request("/api/app/inventory/fg/import/execute", {
            method:  "POST",
            headers: { ...auth(superToken), "Content-Type": "application/json" },
            body:    JSON.stringify({ import_id: IMPORT_ID, mode: "update" }),
        });

        expect(res.status).toBe(409);
    });
});

describe("GET /api/app/inventory/fg/import/status/:import_id", () => {
    test("200 happy path", async () => {
        getStatusSpy.mockResolvedValueOnce({
            import_id: IMPORT_ID,
            state: "completed",
            progress: 100,
        });

        const res = await app.request(`/api/app/inventory/fg/import/status/${IMPORT_ID}`, {
            method:  "GET",
            headers: auth(superToken),
        });

        expect(res.status).toBe(200);
    });
});

describe("POST /api/app/inventory/fg/import/preview body limit (T11 F-01)", () => {
    test("answers 413 for a multipart body above 10 MB + 1 MiB", async () => {
        const form = new FormData();
        form.append("file", new File([new Uint8Array(11 * 1024 * 1024 + 1)], "large.csv", { type: "text/csv" }));

        const res = await app.request("/api/app/inventory/fg/import/preview", {
            method: "POST",
            headers: { Authorization: `Bearer ${superToken}` },
            body: form,
        });

        expect(res.status).toBe(413);
        expect(await res.json()).toMatchObject({ message: "Ukuran multipart melebihi batas 10 MB" });
    });
});
