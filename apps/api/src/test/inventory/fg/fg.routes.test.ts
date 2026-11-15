import { describe, test, expect, beforeAll, afterEach, afterAll, spyOn } from "bun:test";
import {
    FG_BULK_STATUS_BLOCKED,
    FGBulkStatusBlockedDetailsSchema,
    ResponseFGBulkStatusSchema,
    ResponseFGDeleteSchema,
    ResponseFGSchema,
} from "@erp/shared/inventory/fg/fg.schema";
import { ITEM_ERROR_CODE } from "@erp/shared/inventory/item/item.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import { BadRequestError } from "../../../lib/errors.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../setup.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "./fg-item.fixture.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const FG_PERMS_NO_FORECAST = ALL_PERMS.filter((p) => p !== "inventory:fg-forecast:read");

let superToken: string;
let noPermToken: string;
let noFcstToken: string;
let isSystemNoFcstToken: string;
let inventoryWriterToken: string;

async function cleanupRouteFG() {
    await deleteItems({ sku: { startsWith: "RT-" } });
    await deleteItemLeftovers("RT-");
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: "RT-" } } });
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
    sku:      "RT-FG-001",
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

const forecastParamOf = (sku: string) =>
    prisma.finishGoodForecastParam.findFirstOrThrow({ where: { fg: { item: { sku } } } });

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
            data: { items: Array<{ sku: string; forecast_param: unknown }> };
        };
        const item = body.data.items.find((i) => i.sku === "RT-FG-001");
        expect(item?.forecast_param).not.toBeNull();
    });

    test("forecast_param null without inventory:fg-forecast:read", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg", { headers: auth(noFcstToken) });
        const body = (await res.json()) as {
            data: { items: Array<{ sku: string; forecast_param: unknown }> };
        };
        const item = body.data.items.find((i) => i.sku === "RT-FG-001");
        expect(item?.forecast_param).toBeNull();
    });

    test("forecast_param present for is_system user even without inventory:fg-forecast:read", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg", { headers: auth(isSystemNoFcstToken) });
        const body = (await res.json()) as {
            data: { items: Array<{ sku: string; forecast_param: unknown }> };
        };
        const item = body.data.items.find((i) => i.sku === "RT-FG-001");
        expect(item?.forecast_param).not.toBeNull();
    });

    test("trash=true returns only soft-deleted", async () => {
        const { slug } = await createFG({ sku: "RT-FG-TRASH" });
        await app.request(`/api/app/inventory/fg/${slug}`, { method: "DELETE", headers: auth(superToken) });

        const res = await app.request("/api/app/inventory/fg?trash=true", { headers: auth(superToken) });
        const body = (await res.json()) as { data: { items: Array<{ slug: string }> } };
        expect(body.data.items.some((i) => i.slug === slug)).toBe(true);
    });

    test("lists FG items only: an RM-only item and a removed FG role stay out (IM2)", async () => {
        await createFG();
        await seedItem({ sku: "RT-RM-ONLY", slug: "rt-rm-only", roles: ["RM"] });
        const removed = await seedItem({ sku: "RT-FG-REMOVED", slug: "rt-fg-removed", roles: ["FG", "RM"] });
        await prisma.finishGoodDetail.update({ where: { item_id: removed.id }, data: { removed_at: new Date() } });

        const res = await app.request("/api/app/inventory/fg?search=RT-", { headers: auth(superToken) });

        const body = (await res.json()) as { data: { items: Array<{ sku: string }>; total: number } };
        expect(body.data.items.map((item) => item.sku)).toEqual(["RT-FG-001"]);
        expect(body.data.total).toBe(1);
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
        const body = (await res.json()) as { data: { sku: string; slug: string } };
        expect(body.data.sku).toBe("RT-FG-001");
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
        expect(await prisma.item.count({ where: { sku: BASE_BODY.sku } })).toBe(0);
    });

    test("409 ITEM_SKU_TAKEN on a duplicate SKU", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg", {
            method:  "POST",
            headers: json(superToken),
            body:    JSON.stringify(BASE_BODY),
        });
        expect(res.status).toBe(409);
        expect(((await res.json()) as { code: string }).code).toBe(ITEM_ERROR_CODE.ITEM_SKU_TAKEN);
    });

    test("403 without inventory:fg:write", async () => {
        const res = await app.request("/api/app/inventory/fg", {
            method:  "POST",
            headers: json(noPermToken),
            body:    JSON.stringify(BASE_BODY),
        });
        expect(res.status).toBe(403);
        expect(await prisma.item.count({ where: { sku: BASE_BODY.sku } })).toBe(0);
    });

    test("422 on missing required field", async () => {
        const res = await app.request("/api/app/inventory/fg", {
            method:  "POST",
            headers: json(superToken),
            body:    JSON.stringify({ name: "No Code" }),
        });
        expect(res.status).toBe(422);
    });

    test.each(["PENDING", "FAVOURITE"])("422 for the removed status %s (IM3)", async (status) => {
        const res = await app.request("/api/app/inventory/fg", {
            method:  "POST",
            headers: json(superToken),
            body:    JSON.stringify({ ...BASE_BODY, status }),
        });
        expect(res.status).toBe(422);
        expect(await prisma.item.count({ where: { sku: BASE_BODY.sku } })).toBe(0);
    });
});

describe("GET /api/app/inventory/fg/:slug", () => {
    test("200 returns FG detail", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg/route-test-fg", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { sku: string } };
        expect(body.data.sku).toBe("RT-FG-001");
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

        const updated = await forecastParamOf(BASE_BODY.sku);
        expect(updated.distribution_percentage.toNumber()).toBe(25);
        expect(updated.safety_percentage.toNumber()).toBe(30);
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

        const unchanged = await forecastParamOf(BASE_BODY.sku);
        expect(unchanged.distribution_percentage.toNumber()).toBe(25);
        expect(unchanged.safety_percentage.toNumber()).toBe(30);
    });

    test("404 on unknown slug", async () => {
        const res = await app.request("/api/app/inventory/fg/ghost", {
            method:  "PATCH",
            headers: json(superToken),
            body:    JSON.stringify({ name: "x" }),
        });
        expect(res.status).toBe(404);
    });

    test("404 ITEM_NOT_FOUND for an item in Trash (N7)", async () => {
        await seedItem({ sku: "RT-FG-TRASHED", slug: "rt-fg-trashed", deleted_at: new Date() });
        const res = await app.request("/api/app/inventory/fg/rt-fg-trashed", {
            method:  "PATCH",
            headers: json(superToken),
            body:    JSON.stringify({ name: "x" }),
        });
        expect(res.status).toBe(404);
        expect(((await res.json()) as { code: string }).code).toBe(ITEM_ERROR_CODE.ITEM_NOT_FOUND);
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
        expect((await prisma.item.findUniqueOrThrow({ where: { slug: "route-test-fg" } })).status).toBe(status);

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

    test("200 changes status back to ACTIVE", async () => {
        await createFG({ status: "DISCONTINUE" });
        const res = await app.request("/api/app/inventory/fg/status/route-test-fg?status=ACTIVE", {
            method:  "PATCH",
            headers: json(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { status: string } };
        expect(body.data.status).toBe("ACTIVE");
    });

    test.each(["INVALID", "FAVOURITE", "PENDING"])("422 on the status value %s", async (status) => {
        await createFG();
        const res = await app.request(`/api/app/inventory/fg/status/route-test-fg?status=${status}`, {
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

// Replaces "FG delete and restore with a paired RM" (FG README TD1–TD4): one item now holds both roles.
describe("FG delete and restore of a dual-role item", () => {
    const LONG_SKU = `RT-PRM-${"X".repeat(93)}`;
    let deleteToken: string;

    beforeAll(async () => {
        deleteToken = await encryptAccess({
            sub: TEST_STAFF_ID,
            role: "staff",
            perms: ["inventory:fg:delete", "inventory:rm:delete"],
            is_system: false,
            email: "staff@test.local",
        });
    });

    async function cleanupDualRole(): Promise<void> {
        await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: "RT-PRM" } } });
    }

    afterEach(cleanupDualRole);

    async function seedDualRole(deleted = false) {
        const item = await seedItem({ sku: LONG_SKU, slug: "rt-prm-fg", name: "RT PRM FG", roles: ["FG", "RM"], deleted_at: deleted ? new Date() : null });
        await givePairUnit(item.id);
        return item;
    }

    const latestLog = (prefix: string) =>
        prisma.loggingActivity.findFirst({
            where: { description: { startsWith: prefix } },
            orderBy: { created_at: "desc" },
        });

    test("DELETE 401 without a token", async () => {
        await seedDualRole();

        const res = await app.request("/api/app/inventory/fg/rt-prm-fg", { method: "DELETE" });

        expect(res.status).toBe(401);
    });

    test("DELETE 403 with inventory:fg:write only", async () => {
        const item = await seedDualRole();

        const res = await app.request("/api/app/inventory/fg/rt-prm-fg", { method: "DELETE", headers: auth(inventoryWriterToken) });

        expect(res.status).toBe(403);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).deleted_at).toBeNull();
    });

    test("DELETE 404 for a missing FG", async () => {
        const res = await app.request("/api/app/inventory/fg/rt-prm-missing", { method: "DELETE", headers: auth(deleteToken) });

        expect(res.status).toBe(404);
    });

    test("DELETE 200 trashes the one item, removes it from its anchor group, and logs the SKU", async () => {
        const item = await seedDualRole();
        const group = await prisma.rmAnchorGroup.create({
            data: { name: "RT-PRM-GROUP", anchor_unit_label: "pack", units_per_pack: 10, stock_per_anchor_unit: 1, items: { create: [{ rm_id: item.id, role: "ANCHOR" }] } },
        });

        const res = await app.request("/api/app/inventory/fg/rt-prm-fg", { method: "DELETE", headers: auth(deleteToken) });

        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        expect(ResponseFGDeleteSchema.strict().parse(body.data)).toEqual({ slug: item.slug });
        expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).deleted_at).not.toBeNull();
        const log = await latestLog(`Soft deleted FG ${LONG_SKU}`);
        expect(log?.activity).toBe("DELETE");
        expect(log?.description).toStartWith(`Soft deleted FG ${LONG_SKU}; removed from anchor group "RT-PRM-GROUP" (ANCHOR`);
        expect(await prisma.rmAnchorGroupItem.count({ where: { group_id: group.id } })).toBe(0);
    });

    test("PATCH restore 401 without a token", async () => {
        await seedDualRole(true);

        const res = await app.request("/api/app/inventory/fg/restore/rt-prm-fg", { method: "PATCH" });

        expect(res.status).toBe(401);
    });

    test("PATCH restore 403 with inventory:fg:write only", async () => {
        const item = await seedDualRole(true);

        const res = await app.request("/api/app/inventory/fg/restore/rt-prm-fg", { method: "PATCH", headers: auth(inventoryWriterToken) });

        expect(res.status).toBe(403);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).deleted_at).not.toBeNull();
    });

    test("PATCH restore 404 for a live FG", async () => {
        await seedDualRole();

        const res = await app.request("/api/app/inventory/fg/restore/rt-prm-fg", { method: "PATCH", headers: auth(deleteToken) });

        expect(res.status).toBe(404);
    });

    test("PATCH restore 200 brings back the one item with both roles and logs the SKU", async () => {
        await seedDualRole(true);

        const res = await app.request("/api/app/inventory/fg/restore/rt-prm-fg", { method: "PATCH", headers: auth(deleteToken) });

        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        expect(ResponseFGSchema.parse(body.data)).toMatchObject({ deleted_at: null, roles: ["FG", "RM"] });
        const log = await latestLog(`Restored FG ${LONG_SKU}`);
        expect(log?.activity).toBe("UPDATE");
        expect(log?.description).toBe(`Restored FG ${LONG_SKU}`);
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
        exportSpy.mockResolvedValue(Buffer.from("SKU,NAME\nEXP-001,Test FG"));
        const res = await app.request("/api/app/inventory/fg/export", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Type")).toContain("text/csv");
    });

    test("200 — Content-Disposition header includes attachment and .csv", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SKU\nEXP-001"));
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
        exportSpy.mockResolvedValue(Buffer.from("SKU,NAME\nEXP-001,Test"));
        await app.request("/api/app/inventory/fg/export?visibleColumns=sku,name", {
            headers: auth(superToken),
        });
        expect(exportSpy).toHaveBeenCalledWith(
            expect.objectContaining({ visibleColumns: "sku,name" }),
            expect.any(Object),
        );
    });
});

describe("PATCH /api/app/inventory/fg/bulk/status", () => {
    const selectedSlug = "rt-bulk-status-selected";
    const validBody = { slugs: [selectedSlug], status: "DISCONTINUE" };
    const request = (body: unknown, token?: string) => app.request("/api/app/inventory/fg/bulk/status", {
        method: "PATCH",
        headers: token ? json(token) : { "content-type": "application/json" },
        body: JSON.stringify(body),
    });
    const seed = (slug = selectedSlug) => seedItem({ sku: `RT-${slug}`, slug, name: slug });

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
        expect(await prisma.item.findUnique({ where: { id: selected.id } }))
            .toMatchObject({ status: "DISCONTINUE", updated_by: "staff@test.local" });
        expect(await prisma.item.findUnique({ where: { id: unselected.id } })).toEqual(unselected);

        const logs = await prisma.loggingActivity.findMany({
            where: { email: "staff@test.local", activity: "UPDATE", description: { contains: selectedSlug } },
        });
        expect(logs).toHaveLength(1);
        expect(logs[0]?.description).toContain("DISCONTINUE");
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
        expect(await prisma.item.findUnique({ where: { id: selected.id } })).toEqual(selected);
    });

    test.each([
        { ...validBody, status: "UNKNOWN" },
        { ...validBody, status: "FAVOURITE" },
        { ...validBody, updated_by: "forged@test.local" },
    ])("rejects invalid or extra fields %# with 422", async (payload) => {
        const selected = await seed();

        const response = await request(payload, inventoryWriterToken);

        expect(response.status).toBe(422);
        expect(await prisma.item.findUnique({ where: { id: selected.id } })).toEqual(selected);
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
            blocked: [{ slug: missing, sku: null, reason: "UNAVAILABLE" }],
        });
        expect(await prisma.item.findUnique({ where: { id: selected.id } })).toEqual(selected);
    });
});

describe("PATCH /api/app/inventory/fg/forecast-eligibility", () => {
    test("200 bulk-sets is_others on the given slugs", async () => {
        const fg1 = await createFG({ sku: "RT-FG-ELIG-1" });
        await createFG({ sku: "RT-FG-ELIG-2" });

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
