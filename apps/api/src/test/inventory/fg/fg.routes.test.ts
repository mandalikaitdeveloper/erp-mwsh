import { describe, test, expect, beforeAll, afterEach, afterAll, spyOn } from "bun:test";
import {
    FG_BULK_STATUS_BLOCKED,
    FGBulkStatusBlockedDetailsSchema,
    ResponseFGBulkStatusSchema,
} from "@erp/shared/inventory/fg/fg.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import { BadRequestError } from "../../../lib/errors.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const FG_PERMS_NO_FORECAST = ALL_PERMS.filter((p) => p !== "inventory:fg-forecast:read");

let superToken: string;
let noPermToken: string;
let noFcstToken: string;
let isSystemNoFcstToken: string;
let inventoryWriterToken: string;

async function cleanupRouteFG() {
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "RT-" } } });
    await prisma.finishGoodCategory.deleteMany({ where: { name: { startsWith: "RT-" } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { in: [88801, 88802] } } });
}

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
    // is_system MUST be false here: system claims bypass requirePerm entirely,
    // and this token exists to prove the forecast perms are enforced.
    noFcstToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: FG_PERMS_NO_FORECAST,
        is_system: false,
        email: "superadmin@test.local",
    });
    // is_system=true but WITHOUT the forecast perm — data-level gating (hasPerm)
    // must bypass for system claims just like requirePerm does.
    isSystemNoFcstToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: FG_PERMS_NO_FORECAST,
        is_system: true,
        email: "superadmin@test.local",
    });
    inventoryWriterToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: ["inventory:fg:write"],
        is_system: false,
        email: "staff@test.local",
    });
    await cleanupRouteFG();
});

afterEach(cleanupRouteFG);

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

const BASE_BODY = {
    code:     "RT-FG-001",
    name:     "Route Test FG",
    size:     88801,
    category: "RT-Category",
    unit:     "PCS",
};

async function createFG(overrides = {}) {
    const res = await app.request("/api/app/inventory/fg", {
        method:  "POST",
        headers: json(superToken),
        body:    JSON.stringify({ ...BASE_BODY, ...overrides }),
    });
    const body = (await res.json()) as { data: { slug: string } };
    return body.data;
}

describe("GET /api/app/inventory/fg", () => {
    test("401 without token", async () => {
        expect((await app.request("/api/app/inventory/fg")).status).toBe(401);
    });

    test("403 without inventory:fg:read", async () => {
        expect((await app.request("/api/app/inventory/fg", { headers: auth(noPermToken) })).status).toBe(403);
    });

    test("200 returns paginated list shape", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            data: { items: unknown[]; total: number; page: number; take: number };
        };
        expect(Array.isArray(body.data.items)).toBe(true);
        expect(typeof body.data.total).toBe("number");
        expect(body.data.page).toBe(1);
    });

    test("forecast_param present with inventory:fg-forecast:read", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg", { headers: auth(superToken) });
        const body = (await res.json()) as {
            data: { items: Array<{ code: string; forecast_param: unknown }> };
        };
        const item = body.data.items.find((i) => i.code === "RT-FG-001");
        expect(item?.forecast_param).not.toBeNull();
    });

    test("forecast_param null without inventory:fg-forecast:read", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg", { headers: auth(noFcstToken) });
        const body = (await res.json()) as {
            data: { items: Array<{ code: string; forecast_param: unknown }> };
        };
        const item = body.data.items.find((i) => i.code === "RT-FG-001");
        expect(item?.forecast_param).toBeNull();
    });

    test("forecast_param present for is_system user even without inventory:fg-forecast:read", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg", { headers: auth(isSystemNoFcstToken) });
        const body = (await res.json()) as {
            data: { items: Array<{ code: string; forecast_param: unknown }> };
        };
        const item = body.data.items.find((i) => i.code === "RT-FG-001");
        expect(item?.forecast_param).not.toBeNull();
    });

    test("trash=true returns only soft-deleted", async () => {
        const { slug } = await createFG({ code: "RT-FG-TRASH" });
        await app.request(`/api/app/inventory/fg/${slug}`, { method: "DELETE", headers: auth(superToken) });

        const res = await app.request("/api/app/inventory/fg?trash=true", { headers: auth(superToken) });
        const body = (await res.json()) as { data: { items: Array<{ slug: string }> } };
        expect(body.data.items.some((i) => i.slug === slug)).toBe(true);
    });
});

describe("POST /api/app/inventory/fg", () => {
    test("201 creates FG", async () => {
        const res = await app.request("/api/app/inventory/fg", {
            method:  "POST",
            headers: json(superToken),
            body:    JSON.stringify(BASE_BODY),
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as { data: { code: string; slug: string } };
        expect(body.data.code).toBe("RT-FG-001");
        expect(body.data.slug).toBe("route-test-fg");
    });

    test("inventory writer cannot create EDAR and SAFETY without forecast write", async () => {
        const res = await app.request("/api/app/inventory/fg", {
            method: "POST",
            headers: json(inventoryWriterToken),
            body: JSON.stringify({
                ...BASE_BODY,
                distribution_percentage: 125,
                safety_percentage: 150,
            }),
        });
        expect(res.status).toBe(403);
        expect(await prisma.finishGood.count({ where: { code: BASE_BODY.code } })).toBe(0);
    });

    test("400 on duplicate code", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg", {
            method:  "POST",
            headers: json(superToken),
            body:    JSON.stringify(BASE_BODY),
        });
        expect(res.status).toBe(400);
    });

    test("403 without inventory:fg:write", async () => {
        const res = await app.request("/api/app/inventory/fg", {
            method:  "POST",
            headers: json(noPermToken),
            body:    JSON.stringify(BASE_BODY),
        });
        expect(res.status).toBe(403);
        expect(await prisma.finishGood.count({ where: { code: BASE_BODY.code } })).toBe(0);
    });

    test("422 on missing required field", async () => {
        const res = await app.request("/api/app/inventory/fg", {
            method:  "POST",
            headers: json(superToken),
            body:    JSON.stringify({ name: "No Code" }),
        });
        expect(res.status).toBe(422);
    });
});

describe("GET /api/app/inventory/fg/:slug", () => {
    test("200 returns FG detail", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg/route-test-fg", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { code: string } };
        expect(body.data.code).toBe("RT-FG-001");
    });

    test("404 on unknown slug", async () => {
        const res = await app.request("/api/app/inventory/fg/does-not-exist", { headers: auth(superToken) });
        expect(res.status).toBe(404);
    });
});

describe("PATCH /api/app/inventory/fg/:slug", () => {
    test("200 updates FG", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg/route-test-fg", {
            method:  "PATCH",
            headers: json(superToken),
            body:    JSON.stringify({ name: "Updated Name" }),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { name: string } };
        expect(body.data.name).toBe("Updated Name");
    });

    test("inventory writer cannot update EDAR and SAFETY without forecast write", async () => {
        await createFG({ distribution_percentage: 25, safety_percentage: 30 });
        const res = await app.request("/api/app/inventory/fg/route-test-fg", {
            method: "PATCH",
            headers: json(inventoryWriterToken),
            body: JSON.stringify({
                distribution_percentage: 125,
                safety_percentage: 150,
            }),
        });
        expect(res.status).toBe(403);

        const updated = await prisma.finishGood.findUniqueOrThrow({
            where: { code: BASE_BODY.code },
            include: { forecast_param: true },
        });
        expect(updated.forecast_param?.distribution_percentage.toNumber()).toBe(25);
        expect(updated.forecast_param?.safety_percentage.toNumber()).toBe(30);
    });

    test("403 without inventory write preserves EDAR and SAFETY", async () => {
        await createFG({ distribution_percentage: 25, safety_percentage: 30 });
        const res = await app.request("/api/app/inventory/fg/route-test-fg", {
            method: "PATCH",
            headers: json(noPermToken),
            body: JSON.stringify({
                distribution_percentage: 125,
                safety_percentage: 150,
            }),
        });
        expect(res.status).toBe(403);

        const unchanged = await prisma.finishGood.findUniqueOrThrow({
            where: { code: BASE_BODY.code },
            include: { forecast_param: true },
        });
        expect(unchanged.forecast_param?.distribution_percentage.toNumber()).toBe(25);
        expect(unchanged.forecast_param?.safety_percentage.toNumber()).toBe(30);
    });

    test("404 on unknown slug", async () => {
        const res = await app.request("/api/app/inventory/fg/ghost", {
            method:  "PATCH",
            headers: json(superToken),
            body:    JSON.stringify({ name: "x" }),
        });
        expect(res.status).toBe(404);
    });
});

describe("PATCH /api/app/inventory/fg/status/:slug", () => {
    test.each(["DISCONTINUE", "NEW_LAUNCHING"])("persists %s and exposes it through status-filtered list and exports", async (status) => {
        await createFG();
        const res = await app.request(`/api/app/inventory/fg/status/route-test-fg?status=${status}`, {
            method: "PATCH",
            headers: json(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { status: string } };
        expect(body.data.status).toBe(status);
        expect((await prisma.finishGood.findUniqueOrThrow({ where: { slug: "route-test-fg" } })).status).toBe(status);

        const list = await app.request(`/api/app/inventory/fg?status=${status}`, { headers: auth(superToken) });
        expect(list.status).toBe(200);
        const listed = await list.json() as { data: { items: Array<{ slug: string; status: string }> } };
        expect(listed.data.items).toContainEqual(expect.objectContaining({ slug: "route-test-fg", status }));

        const csv = await app.request(`/api/app/inventory/fg/export?status=${status}`, { headers: auth(superToken) });
        expect(csv.status).toBe(200);
        expect(await csv.text()).toContain(status);

        const printed = await app.request(`/api/app/inventory/fg/export/print?status=${status}`, { headers: auth(superToken) });
        expect(printed.status).toBe(200);
        expect(await printed.text()).toContain(status);
    });

    test("200 changes status", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg/status/route-test-fg?status=FAVOURITE", {
            method:  "PATCH",
            headers: json(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { status: string } };
        expect(body.data.status).toBe("FAVOURITE");
    });

    test("422 on invalid status value", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg/status/route-test-fg?status=INVALID", {
            method:  "PATCH",
            headers: json(superToken),
        });
        expect(res.status).toBe(422);
    });
});

describe("DELETE /api/app/inventory/fg/:slug", () => {
    test("200 soft deletes", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg/route-test-fg", {
            method:  "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
    });

    test("deleted FG returns 404 on detail", async () => {
        await createFG();
        await app.request("/api/app/inventory/fg/route-test-fg", { method: "DELETE", headers: auth(superToken) });
        const res = await app.request("/api/app/inventory/fg/route-test-fg", { headers: auth(superToken) });
        expect(res.status).toBe(404);
    });

    test("403 without inventory:fg:delete", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg/route-test-fg", {
            method:  "DELETE",
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});

describe("PATCH /api/app/inventory/fg/restore/:slug", () => {
    test("200 restores soft-deleted FG", async () => {
        await createFG();
        await app.request("/api/app/inventory/fg/route-test-fg", { method: "DELETE", headers: auth(superToken) });

        const res = await app.request("/api/app/inventory/fg/restore/route-test-fg", {
            method:  "PATCH",
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { deleted_at: null } };
        expect(body.data.deleted_at).toBeNull();
    });
});

describe("DELETE /api/app/inventory/fg/clean", () => {
    test("200 cleans trash and returns count", async () => {
        await createFG();
        await app.request("/api/app/inventory/fg/route-test-fg", { method: "DELETE", headers: auth(superToken) });

        const res = await app.request("/api/app/inventory/fg/clean", {
            method:  "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { count: number } };
        expect(body.data.count).toBeGreaterThanOrEqual(1);
    });

    test("200 with count 0 when no trash", async () => {
        const res = await app.request("/api/app/inventory/fg/clean", {
            method:  "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { count: number } };
        expect(body.data.count).toBe(0);
    });
});

describe("Master endpoints", () => {
    test("GET /api/app/master/size returns paginated shape", async () => {
        const res = await app.request("/api/app/master/size", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { items: Array<{ size: number }> } };
        expect(Array.isArray(body.data.items)).toBe(true);
    });

    test("GET /api/app/master/fg-category returns paginated shape & filters", async () => {
        await createFG();
        const res = await app.request("/api/app/master/fg-category?search=RT", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { items: Array<{ name: string }> } };
        expect(Array.isArray(body.data.items)).toBe(true);
        expect(body.data.items.some((c) => c.name.includes("RT"))).toBe(true);
    });

    test("GET /api/app/master/unit returns paginated shape", async () => {
        const res = await app.request("/api/app/master/unit", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { items: Array<{ name: string }> } };
        expect(Array.isArray(body.data.items)).toBe(true);
    });
});

describe("GET /api/app/inventory/fg/export", () => {
    const exportSpy = spyOn(fgService, "exportCsv");

    afterEach(() => {
        exportSpy.mockReset();
    });

    afterAll(() => {
        exportSpy.mockRestore();
    });

    test("200 — returns text/csv with valid Bearer token", async () => {
        exportSpy.mockResolvedValue(Buffer.from("CODE,NAME\nEXP-001,Test FG"));
        const res = await app.request("/api/app/inventory/fg/export", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Type")).toContain("text/csv");
    });

    test("200 — Content-Disposition header includes attachment and .csv", async () => {
        exportSpy.mockResolvedValue(Buffer.from("CODE\nEXP-001"));
        const res = await app.request("/api/app/inventory/fg/export", {
            headers: auth(superToken),
        });
        const cd = res.headers.get("Content-Disposition") ?? "";
        expect(cd).toContain("attachment");
        expect(cd).toContain(".csv");
    });

    test("401 — without Bearer token", async () => {
        const res = await app.request("/api/app/inventory/fg/export");
        expect(res.status).toBe(401);
    });

    test("400 — when exportCsv throws BadRequestError (too many rows)", async () => {
        exportSpy.mockRejectedValue(new BadRequestError("Data terlalu besar"));
        const res = await app.request("/api/app/inventory/fg/export", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });

    test("passes visibleColumns query param through to service", async () => {
        exportSpy.mockResolvedValue(Buffer.from("CODE,NAME\nEXP-001,Test"));
        await app.request("/api/app/inventory/fg/export?visibleColumns=code,name", {
            headers: auth(superToken),
        });
        expect(exportSpy).toHaveBeenCalledWith(
            expect.objectContaining({ visibleColumns: "code,name" }),
            expect.any(Object),
        );
    });
});

describe("PATCH /api/app/inventory/fg/bulk/status", () => {
    const selectedSlug = "rt-bulk-status-selected";
    const validBody = { slugs: [selectedSlug], status: "FAVOURITE" };
    const request = (body: unknown, token?: string) => app.request("/api/app/inventory/fg/bulk/status", {
        method: "PATCH",
        headers: token ? json(token) : { "content-type": "application/json" },
        body: JSON.stringify(body),
    });
    const seed = (slug = selectedSlug) => prisma.finishGood.create({
        data: { code: `RT-${slug}`, name: slug, slug },
    });

    afterEach(async () => {
        await prisma.loggingActivity.deleteMany({
            where: { email: "staff@test.local", activity: "UPDATE", description: { contains: selectedSlug } },
        });
    });

    test("changes only the selected FG and records one activity for an authorized writer", async () => {
        const selected = await seed();
        const unselected = await seed("rt-bulk-status-unselected");

        const response = await request(validBody, inventoryWriterToken);

        expect(response.status).toBe(200);
        const body = (await response.json()) as { status: string; data: unknown };
        expect(body.status).toBe("success");
        expect(ResponseFGBulkStatusSchema.parse(body.data)).toEqual({ changed_count: 1 });
        expect(await prisma.finishGood.findUnique({ where: { id: selected.id } }))
            .toMatchObject({ status: "FAVOURITE", updated_by: "staff@test.local" });
        expect(await prisma.finishGood.findUnique({ where: { id: unselected.id } })).toEqual(unselected);

        const logs = await prisma.loggingActivity.findMany({
            where: { email: "staff@test.local", activity: "UPDATE", description: { contains: selectedSlug } },
        });
        expect(logs).toHaveLength(1);
        expect(logs[0]?.description).toContain("FAVOURITE");
        expect(logs[0]?.description).toContain("1 updated");
    });

    test("returns 401 without a token", async () => {
        expect((await request(validBody)).status).toBe(401);
    });

    test("returns 403 for an authenticated FG reader", async () => {
        const reader = await encryptAccess({
            sub: TEST_STAFF_ID,
            role: "staff",
            perms: ["inventory:fg:read"],
            is_system: false,
            email: "staff@test.local",
        });
        const selected = await seed();

        expect((await request(validBody, reader)).status).toBe(403);
        expect(await prisma.finishGood.findUnique({ where: { id: selected.id } })).toEqual(selected);
    });

    test.each([
        { ...validBody, status: "UNKNOWN" },
        { ...validBody, updated_by: "forged@test.local" },
    ])("rejects invalid or extra fields %# with 422", async (payload) => {
        const selected = await seed();

        const response = await request(payload, inventoryWriterToken);

        expect(response.status).toBe(422);
        expect(await prisma.finishGood.findUnique({ where: { id: selected.id } })).toEqual(selected);
    });

    test("rejects a body larger than 512 KiB before schema validation", async () => {
        const response = await request({ slugs: ["x".repeat(512 * 1024)], status: "ACTIVE" }, inventoryWriterToken);

        expect(response.status).toBe(413);
        expect(await response.json()).toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
    });

    test("returns parseable blocker details and keeps valid FG unchanged on conflict", async () => {
        const selected = await seed();
        const missing = "rt-bulk-status-missing";

        const response = await request({ ...validBody, slugs: [selectedSlug, missing] }, inventoryWriterToken);

        expect(response.status).toBe(409);
        const body = (await response.json()) as { code: string; details: unknown };
        expect(body.code).toBe(FG_BULK_STATUS_BLOCKED);
        expect(FGBulkStatusBlockedDetailsSchema.parse(body.details)).toEqual({
            blocked: [{ slug: missing, code: null, reason: "UNAVAILABLE" }],
        });
        expect(await prisma.finishGood.findUnique({ where: { id: selected.id } })).toEqual(selected);
    });
});

describe("PATCH /api/app/inventory/fg/forecast-eligibility", () => {
    test("200 bulk-sets is_others on the given slugs", async () => {
        const fg1 = await createFG({ code: "RT-FG-ELIG-1" });
        await createFG({ code: "RT-FG-ELIG-2" });

        const res = await app.request("/api/app/inventory/fg/forecast-eligibility", {
            method:  "PATCH",
            headers: json(superToken),
            body:    JSON.stringify({ slugs: [fg1.slug, "route-test-fg-2"], is_others: true }),
        });

        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { affected: number } };
        expect(body.data.affected).toBe(2);
    });

    test("403 without inventory:fg:write", async () => {
        const res = await app.request("/api/app/inventory/fg/forecast-eligibility", {
            method:  "PATCH",
            headers: json(noPermToken),
            body:    JSON.stringify({ slugs: ["rt-fg-elig-1"], is_others: true }),
        });
        expect(res.status).toBe(403);
    });
});
