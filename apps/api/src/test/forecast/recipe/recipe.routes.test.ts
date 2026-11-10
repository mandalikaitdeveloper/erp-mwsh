import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../setup.js";
import { ResponseFGRecipeSchema } from "@erp/shared/forecast/recipe/recipe.schema";

const FG_PREFIX = "RCP-RT-FG-";
const RM_PREFIX = "RCP-RT-RM-";

let superToken: string;
let noPermToken: string;
let recipeOnlyToken: string;
let recipeReadToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ["forecast:recipe:read", "forecast:recipe:write"],
        is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local",
    });
    recipeOnlyToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:recipe:read", "forecast:recipe:write"],
        is_system: false, email: "staff@test.local",
    });
    recipeReadToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:recipe:read"],
        is_system: false, email: "staff@test.local",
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
    test("401 without a token", async () => {
        const res = await app.request("/api/app/forecast/recipe");
        expect(res.status).toBe(401);
    });
    test("401/403 without forecast:recipe:read", async () => {
        const res = await app.request("/api/app/forecast/recipe", {
            headers: { Authorization: `Bearer ${noPermToken}` },
        });
        expect(res.status).toBe(403);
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

describe("GET /api/app/forecast/recipe/lookup/materials", () => {
    test("recipe-only non-system actor can search materials without inventory access", async () => {
        const rm = await createRM("OPT");
        const res = await app.request(`/api/app/forecast/recipe/lookup/materials?search=${encodeURIComponent(rm.name)}&take=1`, {
            headers: { Authorization: `Bearer ${recipeOnlyToken}` },
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.items).toEqual([{ slug: rm.slug, name: rm.name, barcode: null }]);
        expect(body.data.total).toBe(1);
        const inventoryRes = await app.request("/api/app/inventory/rm", {
            headers: { Authorization: `Bearer ${recipeOnlyToken}` },
        });
        expect(inventoryRes.status).toBe(403);
    });

    test("rejects unauthenticated and recipe-read-only actors", async () => {
        expect((await app.request("/api/app/forecast/recipe/lookup/materials")).status).toBe(401);
        const res = await app.request("/api/app/forecast/recipe/lookup/materials", {
            headers: { Authorization: `Bearer ${recipeReadToken}` },
        });
        expect(res.status).toBe(403);
    });

    test("validates pagination before looking up materials", async () => {
        const res = await app.request("/api/app/forecast/recipe/lookup/materials?take=501", {
            headers: { Authorization: `Bearer ${recipeOnlyToken}` },
        });
        expect(res.status).toBe(422);
    });
});

describe("GET /api/app/forecast/recipe/:fg_slug", () => {
    test("404 when opening a New Launching FG BOM directly", async () => {
        const fg = await createFG("NEW-LAUNCHING");
        await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "NEW_LAUNCHING" } });
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            headers: { Authorization: `Bearer ${recipeReadToken}` },
        });
        expect(res.status).toBe(404);
    });
    test("404 when opening a Discontinue FG BOM directly", async () => {
        const fg = await createFG("DISCONTINUE");
        await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "DISCONTINUE" } });
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            headers: { Authorization: `Bearer ${recipeReadToken}` },
        });
        expect(res.status).toBe(404);
    });

    test("read-only actor can open an FG whose slug is materials", async () => {
        const fg = await createFG("MATERIALS");
        await prisma.finishGood.update({ where: { id: fg.id }, data: { slug: "materials" } });
        const res = await app.request("/api/app/forecast/recipe/materials", {
            headers: { Authorization: `Bearer ${recipeReadToken}` },
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.fg_slug).toBe("materials");
    });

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
        expect(res.status).toBe(403);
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

    test.each([false, true])("saves ordered repeated RM rows and replaces them for is_others=%s", async (isOthers) => {
        const fg = await createFG(isOthers ? "D-OTHERS" : "D");
        await prisma.finishGood.update({ where: { id: fg.id }, data: { is_others: isOthers } });
        const rm = await createRM("D1");
        const items = [
            { rm_slug: rm.slug, quantity: 1, use_size_calc: true },
            { rm_slug: rm.slug, quantity: 1, use_size_calc: false },
            { rm_slug: rm.slug, quantity: 5, use_size_calc: false },
        ];
        const headers = { Authorization: `Bearer ${recipeOnlyToken}`, "Content-Type": "application/json" };
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT", headers, body: JSON.stringify({ items }),
        });
        expect(res.status).toBe(200);
        const saved = ResponseFGRecipeSchema.parse((await res.json()).data);
        const expected = items.map((item) => ({ ...item, rm_name: rm.name, rm_barcode: null, rm_unit: "RCP-RT-Unit-RM" }));
        expect(saved.items).toEqual(expected);
        expect(saved.item_count).toBe(3);
        const detailRes = await app.request(`/api/app/forecast/recipe/${fg.slug}`, { headers });
        expect(detailRes.status).toBe(200);
        expect(ResponseFGRecipeSchema.parse((await detailRes.json()).data).items).toEqual(expected);
        const listRes = await app.request(`/api/app/forecast/recipe?search=${encodeURIComponent(fg.code)}`, { headers });
        expect(listRes.status).toBe(200);
        const listed = ResponseFGRecipeSchema.array().parse((await listRes.json()).data.items);
        expect(listed.find((item) => item.fg_slug === fg.slug)?.items).toEqual(expected);
        const replaceRes = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT", headers, body: JSON.stringify({ items: [items[2]] }),
        });
        expect(replaceRes.status).toBe(200);
        const replacedRes = await app.request(`/api/app/forecast/recipe/${fg.slug}`, { headers });
        expect(replacedRes.status).toBe(200);
        const replaced = ResponseFGRecipeSchema.parse((await replacedRes.json()).data);
        expect(replaced.items).toEqual(expected.slice(2));
        expect(replaced.item_count).toBe(1);
        expect(await prisma.fGRecipeItem.count({ where: { fg_id: fg.id } })).toBe(1);
    });

    test("rejects repeated RM Others rows without creating a recipe", async () => {
        const fg = await createFG("D-INVALID");
        const rm = await createRM("D-INVALID");
        await prisma.rawMaterial.update({ where: { id: rm.id }, data: { is_others: true } });
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${recipeOnlyToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ items: [
                { rm_slug: rm.slug, quantity: 1, use_size_calc: true },
                { rm_slug: rm.slug, quantity: 5, use_size_calc: false },
            ] }),
        });
        expect(res.status).toBe(400);
        expect(await prisma.fGRecipe.count({ where: { fg_id: fg.id } })).toBe(0);
    });

    test("rejects unrepresentable quantities without creating a recipe", async () => {
        const fg = await createFG("BOUNDS");
        const rm = await createRM("BOUNDS");
        for (const quantity of [0.0000001, 1.1234567, 1_000_000_000_000]) {
            const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
                method: "PUT",
                headers: { Authorization: `Bearer ${recipeOnlyToken}`, "Content-Type": "application/json" },
                body: JSON.stringify({ items: [{ rm_slug: rm.slug, quantity }] }),
            });
            expect(res.status).toBe(422);
        }
        expect(await prisma.fGRecipe.count({ where: { fg_id: fg.id } })).toBe(0);
    });

    test("recipe-only actor saves a multi-RM recipe for Others FG", async () => {
        const fg = await createFG("OTHERS");
        await prisma.finishGood.update({ where: { id: fg.id }, data: { is_others: true } });
        const rm1 = await createRM("OTHERS1");
        const rm2 = await createRM("OTHERS2");
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${recipeOnlyToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ items: [{ rm_slug: rm1.slug, quantity: 1 }, { rm_slug: rm2.slug, quantity: 0.000001 }] }),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.item_count).toBe(2);
        expect(body.data.items).toEqual(expect.arrayContaining([
            expect.objectContaining({ rm_slug: rm2.slug, quantity: 0.000001 }),
        ]));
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
            where: { activity: "CREATE", description: { contains: fg.slug } },
            orderBy: { created_at: "desc" },
        });
        expect(log).not.toBeNull();
        const updated = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT", headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ items: [{ rm_slug: rm.slug, quantity: 3 }] }),
        });
        expect(updated.status).toBe(200);
        expect(await prisma.loggingActivity.findFirst({ where: { activity: "UPDATE", description: { contains: fg.slug } } })).not.toBeNull();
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

describe("POST /api/app/forecast/recipe/report/csv — removed BOM safety keys (issue #229)", () => {
    const post = (columns: string[]) => app.request("/api/app/forecast/recipe/report/csv", {
        method: "POST",
        headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "ALL", query: {}, columns }),
    });

    test.each(["bom-safety-stock-outlet", "bom-total-safety-stock"])("422 for the removed column %s", async (column) => {
        expect((await post(["fg_code", column])).status).toBe(422);
    });

    test("200 for a current column list", async () => {
        expect((await post(["fg_code", "fg_name"])).status).toBe(200);
    });
});
