import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../setup.js";

const FG_PREFIX = "RCP-RT-FG-";
const RM_PREFIX = "RCP-RT-RM-";

let superToken: string;
let noPermToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ["forecast:recipe:read", "forecast:recipe:write"],
        is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local",
    });
});

async function cleanup() {
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: RM_PREFIX.toLowerCase() } } });
    await prisma.rawMatCategories.deleteMany({ where: { slug: "rcp-rt-cat" } });
    await prisma.unit.deleteMany({ where: { slug: "rcp-rt-unit-rm" } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function createFG(suffix: string) {
    return prisma.finishGood.create({
        data: {
            code: `${FG_PREFIX}${suffix}`,
            slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
            name: `Recipe Route FG ${suffix}`,
            updated_by: "seed@test.local",
        },
    });
}

async function createRM(suffix: string) {
    const unit = await prisma.unit.upsert({
        where: { slug: "rcp-rt-unit-rm" }, create: { name: "RCP-RT-Unit-RM", slug: "rcp-rt-unit-rm" }, update: {},
    });
    const cat = await prisma.rawMatCategories.upsert({
        where: { slug: "rcp-rt-cat" }, create: { name: "RCP-RT-Cat", slug: "rcp-rt-cat" }, update: {},
    });
    return prisma.rawMaterial.create({
        data: {
            name: `Recipe Route RM ${suffix}`, slug: `${RM_PREFIX}${suffix}`.toLowerCase(),
            unit_id: unit.id, raw_mat_categories_id: cat.id, updated_by: "seed@test.local",
        },
    });
}

describe("GET /api/app/forecast/recipe", () => {
    test("401/403 without forecast:recipe:read", async () => {
        const res = await app.request("/api/app/forecast/recipe", {
            headers: { Authorization: `Bearer ${noPermToken}` },
        });
        expect([401, 403]).toContain(res.status);
    });

    test("200 with perm", async () => {
        const res = await app.request("/api/app/forecast/recipe", {
            headers: { Authorization: `Bearer ${superToken}` },
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(Array.isArray(body.data.items)).toBe(true);
    });
});

describe("GET /api/app/forecast/recipe/:fg_slug", () => {
    test("200, item_count 0 for FG with no recipe", async () => {
        const fg = await createFG("A");
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            headers: { Authorization: `Bearer ${superToken}` },
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.item_count).toBe(0);
    });

    test("404 for unknown slug", async () => {
        const res = await app.request("/api/app/forecast/recipe/does-not-exist", {
            headers: { Authorization: `Bearer ${superToken}` },
        });
        expect(res.status).toBe(404);
    });
});

describe("PUT /api/app/forecast/recipe/:fg_slug", () => {
    test("401/403 without forecast:recipe:write", async () => {
        const fg = await createFG("B");
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${noPermToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ items: [] }),
        });
        expect([401, 403]).toContain(res.status);
    });

    test("400/422 on empty items", async () => {
        const fg = await createFG("C");
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ items: [] }),
        });
        expect(res.status).toBe(422);
    });

    test("400/422 on duplicate rm_slug in payload", async () => {
        const fg = await createFG("D");
        const rm = await createRM("D1");
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ items: [{ rm_slug: rm.slug, quantity: 1 }, { rm_slug: rm.slug, quantity: 2 }] }),
        });
        expect(res.status).toBe(422);
    });

    test("200 on valid payload, persists and logs activity", async () => {
        const fg = await createFG("E");
        const rm = await createRM("E1");
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ items: [{ rm_slug: rm.slug, quantity: 2.5 }] }),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.item_count).toBe(1);

        const log = await prisma.loggingActivity.findFirst({
            where: { activity: "UPDATE", description: { contains: fg.slug } },
            orderBy: { created_at: "desc" },
        });
        expect(log).not.toBeNull();
    });
});

describe("DELETE /api/app/forecast/recipe/:fg_slug", () => {
    test("404 when no recipe exists", async () => {
        const fg = await createFG("F");
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${superToken}` },
        });
        expect(res.status).toBe(404);
    });

    test("200 when recipe exists", async () => {
        const fg = await createFG("G");
        const rm = await createRM("G1");
        await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ items: [{ rm_slug: rm.slug, quantity: 1 }] }),
        });
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${superToken}` },
        });
        expect(res.status).toBe(200);
    });
});
