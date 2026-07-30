import { describe, test, expect, beforeAll, afterEach, afterAll } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { ResponseRMSchema } from "../../../modules/application/inventory/rm/rm.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;

async function cleanupRoute() {
    await prisma.rawMaterial.deleteMany({ where: { name: { startsWith: "RT-RM-" } } });
    await prisma.rawMatCategories.deleteMany({ where: { name: { startsWith: "RT-RM-Cat-" } } });
    await prisma.supplier.deleteMany({ where: { name: { startsWith: "RT-RM-Supp-" } } });
    await prisma.unit.deleteMany({ where: { name: { startsWith: "RT-RM-Unit-" } } });
}

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin",
        perms: ALL_PERMS, is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: [], is_system: false, email: "staff@test.local",
    });
    await cleanupRoute();
    await prisma.exchangeRateHistory.deleteMany({ where: { usd_sell: { gte: 15999 } } });
    await prisma.exchangeRateHistory.create({
        data: {
            usd_sell:   16_000,
            cny_sell:   2_200,
            eur_sell:   17_500,
            fetched_at: new Date(),
        },
    });
});

afterAll(async () => {
    await prisma.exchangeRateHistory.deleteMany({ where: { usd_sell: { gte: 15999 } } });
});

afterEach(cleanupRoute);

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

const BASE_BODY = {
    name: "RT-RM-Patchouli Oil",
    unit: "RT-RM-Unit-KG",
    raw_mat_category: "RT-RM-Cat-Fragrance",
};

async function createRM(overrides = {}) {
    const res = await app.request("/api/app/inventory/rm", {
        method: "POST", headers: json(superToken),
        body: JSON.stringify({ ...BASE_BODY, ...overrides }),
    });
    const body = (await res.json()) as { data: { slug: string } };
    return body.data;
}

// Auth gates
describe("Auth gates", () => {
    test("401 without token", async () => {
        expect((await app.request("/api/app/inventory/rm")).status).toBe(401);
    });
    test("403 without inventory:rm:read", async () => {
        expect((await app.request("/api/app/inventory/rm", { headers: auth(noPermToken) })).status).toBe(403);
    });
});

// GET /
describe("GET /api/app/inventory/rm", () => {
    test("200 returns paginated shape", async () => {
        const res = await app.request("/api/app/inventory/rm", { headers: auth(superToken) });
        const body = (await res.json()) as { data: { items: unknown[]; total: number } };
        expect(res.status).toBe(200);
        expect(Array.isArray(body.data.items)).toBe(true);
        expect(typeof body.data.total).toBe("number");
    });
});

// POST /
describe("POST /api/app/inventory/rm", () => {
    test("201 creates RM and response passes contract", async () => {
        const res = await app.request("/api/app/inventory/rm", {
            method: "POST", headers: json(superToken),
            body: JSON.stringify(BASE_BODY),
        });
        const body = (await res.json()) as { data: unknown };
        expect(res.status).toBe(201);
        expect(ResponseRMSchema.safeParse(body.data).success).toBe(true);
    });

    test("422 on missing name", async () => {
        const res = await app.request("/api/app/inventory/rm", {
            method: "POST", headers: json(superToken),
            body: JSON.stringify({ unit: "RT-RM-Unit-KG" }),
        });
        expect(res.status).toBe(422);
    });
});

describe("PATCH /api/app/inventory/rm/forecast-eligibility", () => {
    test("200 updates bounded selected slugs", async () => {
        const rm = await createRM({ is_can_forecast: false });
        const res = await app.request("/api/app/inventory/rm/forecast-eligibility", {
            method: "PATCH",
            headers: json(superToken),
            body: JSON.stringify({ slugs: [rm.slug], is_can_forecast: true }),
        });
        const body = (await res.json()) as { data: { affected: number } };
        expect(res.status).toBe(200);
        expect(body.data.affected).toBe(1);
        expect((await prisma.rawMaterial.findUnique({ where: { slug: rm.slug } }))?.is_can_forecast).toBe(true);
    });

    test("403 without inventory:rm:write", async () => {
        const res = await app.request("/api/app/inventory/rm/forecast-eligibility", {
            method: "PATCH",
            headers: json(noPermToken),
            body: JSON.stringify({ slugs: ["rm-a"], is_can_forecast: true }),
        });
        expect(res.status).toBe(403);
    });

    test("422 rejects more than 500 selected slugs", async () => {
        const res = await app.request("/api/app/inventory/rm/forecast-eligibility", {
            method: "PATCH",
            headers: json(superToken),
            body: JSON.stringify({ slugs: Array.from({ length: 501 }, (_, index) => `rm-${index}`), is_can_forecast: true }),
        });
        expect(res.status).toBe(422);
    });
});

// GET /:slug
describe("GET /api/app/inventory/rm/:slug", () => {
    test("200 returns RM detail", async () => {
        const rm = await createRM();
        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, { headers: auth(superToken) });
        const body = (await res.json()) as { data: unknown };
        expect(res.status).toBe(200);
        expect(ResponseRMSchema.safeParse(body.data).success).toBe(true);
    });

    test("404 for unknown slug", async () => {
        const res = await app.request("/api/app/inventory/rm/rm-not-exist-999", { headers: auth(superToken) });
        expect(res.status).toBe(404);
    });
});

// PUT /:slug
describe("PUT /api/app/inventory/rm/:slug", () => {
    test("200 partial update", async () => {
        const rm = await createRM();
        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            method: "PUT", headers: json(superToken),
            body: JSON.stringify({ name: "RT-RM-Updated Oil" }),
        });
        const body = (await res.json()) as { data: { name: string } };
        expect(res.status).toBe(200);
        expect(body.data.name).toBe("RT-RM-Updated Oil");
    });
});

// DELETE /:slug (soft-delete)
describe("DELETE /api/app/inventory/rm/:slug", () => {
    test("200 soft-deletes RM", async () => {
        const rm = await createRM();
        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            method: "DELETE", headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const row = await prisma.rawMaterial.findFirst({ where: { slug: rm.slug } });
        expect(row?.deleted_at).not.toBeNull();
    });

    test("400 if already soft-deleted", async () => {
        const rm = await createRM();
        await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "DELETE", headers: auth(superToken) });
        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "DELETE", headers: auth(superToken) });
        expect(res.status).toBe(400);
    });
});

// PATCH /restore/:slug
describe("PATCH /api/app/inventory/rm/restore/:slug", () => {
    test("200 restores from trash", async () => {
        const rm = await createRM();
        await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "DELETE", headers: auth(superToken) });
        const res = await app.request(`/api/app/inventory/rm/restore/${rm.slug}`, {
            method: "PATCH", headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const row = await prisma.rawMaterial.findFirst({ where: { slug: rm.slug } });
        expect(row?.deleted_at).toBeNull();
    });
});

// DELETE /force/:slug
describe("DELETE /api/app/inventory/rm/force/:slug", () => {
    test("200 permanently deletes from trash", async () => {
        const rm = await createRM();
        await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "DELETE", headers: auth(superToken) });
        const res = await app.request(`/api/app/inventory/rm/force/${rm.slug}`, {
            method: "DELETE", headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        expect(await prisma.rawMaterial.findFirst({ where: { slug: rm.slug } })).toBeNull();
    });

    test("400 if not in trash", async () => {
        const rm = await createRM();
        const res = await app.request(`/api/app/inventory/rm/force/${rm.slug}`, {
            method: "DELETE", headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });
});

// DELETE /clean
describe("DELETE /api/app/inventory/rm/clean", () => {
    test("200 cleans all trash and returns deleted count", async () => {
        const rm = await createRM();
        await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "DELETE", headers: auth(superToken) });
        const res = await app.request("/api/app/inventory/rm/clean", {
            method: "DELETE", headers: auth(superToken),
        });
        const body = (await res.json()) as { data: { deleted: number } };
        expect(res.status).toBe(200);
        expect(body.data.deleted).toBeGreaterThanOrEqual(1);
    });

    test("400 if trash is empty", async () => {
        const res = await app.request("/api/app/inventory/rm/clean", {
            method: "DELETE", headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });
});

// GET /export
describe("GET /api/app/inventory/rm/export", () => {
    test("returns 200 text/csv with valid query", async () => {
        const res = await app.request(
            "/api/app/inventory/rm/export",
            { headers: auth(superToken) },
        );
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toMatch(/text\/csv/);
    });

    test("returns 401 when unauthenticated", async () => {
        const res = await app.request("/api/app/inventory/rm/export");
        expect(res.status).toBe(401);
    });

    test("returns 403 without inventory:rm:read permission", async () => {
        const res = await app.request(
            "/api/app/inventory/rm/export",
            { headers: auth(noPermToken) },
        );
        expect(res.status).toBe(403);
    });

    test("returns CSV with only requested visibleColumns in header", async () => {
        const res = await app.request(
            "/api/app/inventory/rm/export?visibleColumns=slug,name",
            { headers: auth(superToken) },
        );
        expect(res.status).toBe(200);
        const text   = await res.text();
        const header = text.replace(/^﻿/, "").split("\n")[0];
        expect(header).toContain("SLUG");
        expect(header).toContain("MATERIAL NAME");
        expect(header).not.toContain("CATEGORY");
    });
});

// Master endpoints
describe("Master endpoints", () => {
    test("GET /api/app/master/unit returns paginated shape", async () => {
        const res  = await app.request("/api/app/master/unit", { headers: auth(superToken) });
        const body = (await res.json()) as { data: { items: Array<{ name: string }> } };
        expect(res.status).toBe(200);
        expect(Array.isArray(body.data.items)).toBe(true);
    });

    test("GET /api/app/master/rm-category returns paginated shape", async () => {
        const res  = await app.request("/api/app/master/rm-category", { headers: auth(superToken) });
        const body = (await res.json()) as { data: { items: Array<{ name: string }> } };
        expect(res.status).toBe(200);
        expect(Array.isArray(body.data.items)).toBe(true);
    });

    test("GET /api/app/master/rm-category?search= filters by name", async () => {
        await createRM({ name: "RT-RM-Search Cat Oil", raw_mat_category: "RT-RM-Cat-Aroma" });
        const res  = await app.request("/api/app/master/rm-category?search=RT-RM-Cat", { headers: auth(superToken) });
        const body = (await res.json()) as { data: { items: Array<{ name: string }> } };
        expect(res.status).toBe(200);
        expect(body.data.items.some((c) => c.name.includes("RT-RM-Cat"))).toBe(true);
    });
});
