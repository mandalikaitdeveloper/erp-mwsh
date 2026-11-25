import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, spyOn } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";
import * as fragranceService from "../../modules/application/suppliers/fragrance/fragrance.service.js";
import { BadRequestError } from "../../lib/errors.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
        is_system: true,
        email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
        is_system: false,
        email: "staff@test.local",
    });
});

beforeEach(async () => {
    await prisma.supplier.deleteMany();
});

describe("Fragrance Supplier Routes (/api/app/suppliers/fragrance)", () => {
    const baseFragrance = {
        name: "PT Aroma Route Test",
        addresses: "Jl. Wewangian No 1",
        country: "Indonesia",
        phone: "0812345678",
        source: "LOCAL",
        currency: "IDR",
    };

    describe("Authentication & Authorization", () => {
        it("returns 401 when unauthenticated", async () => {
            const res = await app.request("/api/app/suppliers/fragrance");
            expect(res.status).toBe(401);
        });

        it("returns 403 without supplier:fragrance:read", async () => {
            const res = await app.request("/api/app/suppliers/fragrance", { headers: auth(noPermToken) });
            expect(res.status).toBe(403);
        });

        it("returns 403 on POST without supplier:fragrance:create", async () => {
            const res = await app.request("/api/app/suppliers/fragrance", {
                method: "POST",
                headers: json(noPermToken),
                body: JSON.stringify(baseFragrance),
            });
            expect(res.status).toBe(403);
        });
    });

    describe("CRUD Flow", () => {
        it("creates (201), lists (200), details (200), updates (200) — slug immutable", async () => {
            const createRes = await app.request("/api/app/suppliers/fragrance", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify(baseFragrance),
            });
            expect(createRes.status).toBe(201);
            const { data: created } = (await createRes.json()) as { data: { slug: string; name: string; code: string } };
            expect(created.code).toMatch(/^SUP-[A-Z0-9]{5}-\d{4}$/);

            const listRes = await app.request("/api/app/suppliers/fragrance", { headers: auth(superToken) });
            expect(listRes.status).toBe(200);
            const { data: listed } = (await listRes.json()) as { data: { total: number; items: unknown[] } };
            expect(listed.total).toBe(1);

            const detailRes = await app.request(`/api/app/suppliers/fragrance/${created.slug}`, { headers: auth(superToken) });
            expect(detailRes.status).toBe(200);

            const updateRes = await app.request(`/api/app/suppliers/fragrance/${created.slug}`, {
                method: "PUT",
                headers: json(superToken),
                body: JSON.stringify({ name: "PT Aroma Updated" }),
            });
            expect(updateRes.status).toBe(200);
            const { data: updated } = (await updateRes.json()) as { data: { name: string; slug: string } };
            expect(updated.name).toBe("PT Aroma Updated");
            expect(updated.slug).toBe(created.slug); // slug immutable
        });

        it("returns 400 on duplicate name", async () => {
            await app.request("/api/app/suppliers/fragrance", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify(baseFragrance),
            });
            const res2 = await app.request("/api/app/suppliers/fragrance", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseFragrance, phone: "0899999999" }),
            });
            expect(res2.status).toBe(400);
        });

        it("returns 422 on invalid body (missing name)", async () => {
            const res = await app.request("/api/app/suppliers/fragrance", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ source: "LOCAL", currency: "IDR" }),
            });
            expect(res.status).toBe(422);
        });
    });

    describe("Soft Delete & Restore", () => {
        it("soft deletes (200) → detail 404 → restore (200) → detail 200", async () => {
            const createRes = await app.request("/api/app/suppliers/fragrance", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseFragrance, name: "PT Frag Lifecycle", phone: "0877777777" }),
            });
            const { data } = (await createRes.json()) as { data: { slug: string } };

            const delRes = await app.request(`/api/app/suppliers/fragrance/${data.slug}`, {
                method: "DELETE",
                headers: auth(superToken),
            });
            expect(delRes.status).toBe(200);

            const detailRes = await app.request(`/api/app/suppliers/fragrance/${data.slug}`, { headers: auth(superToken) });
            expect(detailRes.status).toBe(404);

            const restRes = await app.request(`/api/app/suppliers/fragrance/${data.slug}/restore`, {
                method: "POST",
                headers: auth(superToken),
            });
            expect(restRes.status).toBe(200);

            const detailAfterRestore = await app.request(`/api/app/suppliers/fragrance/${data.slug}`, { headers: auth(superToken) });
            expect(detailAfterRestore.status).toBe(200);
        });
    });

    describe("Trash Clean", () => {
        it("DELETE /trash/clean returns 200 and deleted count", async () => {
            const createRes = await app.request("/api/app/suppliers/fragrance", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseFragrance, name: "Frag Trash Target", phone: "0866666666" }),
            });
            const { data } = (await createRes.json()) as { data: { slug: string } };
            await app.request(`/api/app/suppliers/fragrance/${data.slug}`, {
                method: "DELETE",
                headers: auth(superToken),
            });

            const cleanRes = await app.request("/api/app/suppliers/fragrance/trash/clean", {
                method: "DELETE",
                headers: auth(superToken),
            });
            expect(cleanRes.status).toBe(200);
            const { data: cleanData } = (await cleanRes.json()) as { data: { deleted: number } };
            expect(cleanData.deleted).toBeGreaterThanOrEqual(1);
        });
    });

    describe("Race condition", () => {
        it("2 concurrent POSTs same code → statuses [201, 400]", async () => {
            const [r1, r2] = await Promise.all([
                app.request("/api/app/suppliers/fragrance", {
                    method: "POST",
                    headers: json(superToken),
                    body: JSON.stringify({ name: "PT Frag Race A", source: "LOCAL", currency: "IDR", code: "FRACE-001" }),
                }),
                app.request("/api/app/suppliers/fragrance", {
                    method: "POST",
                    headers: json(superToken),
                    body: JSON.stringify({ name: "PT Frag Race B", source: "LOCAL", currency: "IDR", code: "FRACE-001" }),
                }),
            ]);
            const statuses = [r1!.status, r2!.status].sort((a, b) => a - b);
            expect(statuses).toEqual([201, 400]);
        });
    });
});

describe("GET /api/app/suppliers/fragrance/export", () => {
    const exportSpy = spyOn(fragranceService, "exportCsv");

    afterEach(() => { exportSpy.mockReset(); });
    afterAll(() => { exportSpy.mockRestore(); });

    it("200 — returns text/csv with valid Bearer token", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SLUG,CODE,NAME\nfragrance-test,SUP-0001,Fragrance Test"));
        const res = await app.request("/api/app/suppliers/fragrance/export", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Type")).toContain("text/csv");
    });

    it("200 — the route derived with .omit still loads and ignores page and take (AC9)", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SLUG,CODE,NAME\nfragrance-test,SUP-0001,Fragrance Test"));
        const res = await app.request("/api/app/suppliers/fragrance/export?page=99999999&take=500", { headers: auth(superToken) });
        expect(res.status).toBe(200);
    });

    it("200 — Content-Disposition header contains attachment and .csv", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SLUG,CODE\nfragrance-test,SUP-0001"));
        const res = await app.request("/api/app/suppliers/fragrance/export", {
            headers: auth(superToken),
        });
        const cd = res.headers.get("Content-Disposition") ?? "";
        expect(cd).toContain("attachment");
        expect(cd).toContain(".csv");
    });

    it("401 — without Bearer token", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/export");
        expect(res.status).toBe(401);
    });

    it("403 — no supplier:fragrance:read permission", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SLUG\nfragrance-test"));
        const res = await app.request("/api/app/suppliers/fragrance/export", {
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });

    it("400 — when exportCsv throws BadRequestError (too many rows)", async () => {
        exportSpy.mockRejectedValue(new BadRequestError("Data terlalu besar (50001 baris). Gunakan filter. Maks 50000 baris."));
        const res = await app.request("/api/app/suppliers/fragrance/export", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });

    it("passes visibleColumns query param through to service", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SLUG,CODE\nfragrance-test,SUP-0001"));
        await app.request("/api/app/suppliers/fragrance/export?visibleColumns=slug,code", {
            headers: auth(superToken),
        });
        expect(exportSpy).toHaveBeenCalledWith(
            expect.objectContaining({ visibleColumns: "slug,code" }),
        );
    });
});

describe("GET /api/app/suppliers/fragrance/export/print", () => {
    const exportRowsSpy = spyOn(fragranceService, "exportRows");

    afterEach(() => { exportRowsSpy.mockReset(); });
    afterAll(() => { exportRowsSpy.mockRestore(); });

    it("200 — returns JSON { columns, rows } with valid Bearer token", async () => {
        exportRowsSpy.mockResolvedValue({
            columns: [{ key: "slug", label: "SLUG" }],
            rows: [{ slug: "fragrance-test" }],
        });
        const res = await app.request("/api/app/suppliers/fragrance/export/print", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.columns).toEqual([{ key: "slug", label: "SLUG" }]);
        expect(body.data.rows).toEqual([{ slug: "fragrance-test" }]);
    });

    it("401 — without Bearer token", async () => {
        const res = await app.request("/api/app/suppliers/fragrance/export/print");
        expect(res.status).toBe(401);
    });

    it("403 — no supplier:fragrance:read permission", async () => {
        exportRowsSpy.mockResolvedValue({ columns: [], rows: [] });
        const res = await app.request("/api/app/suppliers/fragrance/export/print", {
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });

    it("400 — when exportRows throws BadRequestError (too many rows)", async () => {
        exportRowsSpy.mockRejectedValue(new BadRequestError("Data terlalu besar (50001 baris). Gunakan filter. Maks 50000 baris."));
        const res = await app.request("/api/app/suppliers/fragrance/export/print", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });
});
