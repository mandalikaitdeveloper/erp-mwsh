import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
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
    test("200 with fg_status when opening a Discontinue FG BOM directly (AC6)", async () => {
        const fg = await createFG("DISCONTINUE");
        const rm = await createRM("DISCONTINUE");
        await prisma.fGRecipe.create({ data: { fg_id: fg.id } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: 1 } });
        await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "DISCONTINUE" } });
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            headers: { Authorization: `Bearer ${recipeReadToken}` },
        });
        expect(res.status).toBe(200);
        const data = ResponseFGRecipeSchema.parse((await res.json()).data);
        expect(data.fg_status).toBe("DISCONTINUE");
        expect(data.item_count).toBe(1);
    });
    test("401 and 403 stay for a Discontinue FG BOM (AB2)", async () => {
        const fg = await createFG("DISCONTINUE-AUTH");
        await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "DISCONTINUE" } });
        expect((await app.request(`/api/app/forecast/recipe/${fg.slug}`)).status).toBe(401);
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            headers: { Authorization: `Bearer ${noPermToken}` },
        });
        expect(res.status).toBe(403);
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

// rm-model-safety (T9): the Recipe readers of the Model safety line. "Before T6" names the value before commit
// 8f48a95c6, when a Model M1 row kept S inside M1 and its safety line was 0.
describe("Recipe reads of the Model safety line (rm-model-safety AC5, AC18 b)", () => {
    const BOM_BOUND_MESSAGE = "Hasil perhitungan BOM melebihi batas angka yang didukung";
    const NOV = { month: 11, year: 2026 };
    const nov = new Date(Date.UTC(2026, 10, 1));
    const readHeaders = () => ({ Authorization: `Bearer ${recipeReadToken}` });
    let previousFgForecastActive: boolean | undefined;

    beforeEach(async () => {
        previousFgForecastActive = (await prisma.forecastSetting.findUnique({ where: { id: 1 } }))?.fg_forecast_active;
        await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, fg_forecast_active: true }, update: { fg_forecast_active: true } });
    });
    afterEach(async () => {
        if (previousFgForecastActive !== undefined) {
            await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: previousFgForecastActive } });
        }
    });

    /** One Model FG with an M1 row that is the first month of its run, its fg_safety_stocks row, and one recipe line. */
    async function seedModelFg(suffix: string, input: { base: string; final: string; manual: string; recipe: string }) {
        const fg = await createFG(suffix);
        const rm = await createRM(suffix);
        await prisma.fGRecipe.create({ data: { fg_id: fg.id } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: new Prisma.Decimal(input.recipe), use_size_calc: false } });
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, ...NOV, base_forecast: new Prisma.Decimal(input.base), final_forecast: new Prisma.Decimal(input.final),
                model_used: "LINEAR_REGRESSION", is_actionable: true, status: "DRAFT", forecast_for: nov, generated_in: nov,
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fg.id, ...NOV, mean_absolute_error: 0, z_value_used: 1.65,
                safety_stock_quantity: new Prisma.Decimal(70), safety_stock_ratio: new Prisma.Decimal(35), additional_ratio: new Prisma.Decimal(input.manual),
            },
        });
        return fg;
    }

    // AC5: Base M1 200, % sistem 35, % manual 5, stored Final M1 300: S = 80, safety line ROUND(80) = 80.
    const seedFgX = () => seedModelFg("MS-AC5", { base: "200", final: "300", manual: "5", recipe: "2" });
    const reportBody = (fgCode: string) => JSON.stringify({
        scope: "ALL", query: { search: fgCode, start_month: 11, start_year: 2026, horizon: 4 }, columns: ["fg_code", "bom-safety-stock"],
    });

    test("AC5: POST /forecast/recipe/report/csv shows bom-safety-stock 80 for FG X (before T6: 0)", async () => {
        const fg = await seedFgX();

        const res = await app.request("/api/app/forecast/recipe/report/csv", {
            method: "POST", headers: { ...readHeaders(), "Content-Type": "application/json" }, body: reportBody(fg.code),
        });

        expect(res.status).toBe(200);
        // Response.text() drops the UTF-8 BOM.
        expect((await res.text()).split("\r\n")).toEqual(["fg code,Safety Stock", `${fg.code},80`, ""]);
    });

    test("AC5: POST /forecast/recipe/report/print shows bom-safety-stock 80 for FG X (before T6: 0)", async () => {
        const fg = await seedFgX();

        const res = await app.request("/api/app/forecast/recipe/report/print", {
            method: "POST", headers: { ...readHeaders(), "Content-Type": "application/json" }, body: reportBody(fg.code),
        });

        expect(res.status).toBe(200);
        const data = (await res.json()).data;
        expect(data.columns).toEqual([{ key: "fg_code", label: "fg code" }, { key: "bom-safety-stock", label: "Safety Stock" }]);
        expect(data.rows).toEqual([{ fg_code: fg.code, "bom-safety-stock": 80 }]);
    });

    test("AC18 b, BR11: GET /forecast/recipe answers 400 with the BOM bound message when the safety line × recipe is above the safe integer (before T6: 200 with safety line 0)", async () => {
        // Base 1,000, % sistem 35, % manual 999.99, Final 1, recipe 999,999,999,999: S = 10,349.9, safety line 10,350,
        // converted 10,349,999,999,989,650 > MAX_SAFE_INTEGER. M1 read 0, so the safety line is the only value above the bound.
        const fg = await seedModelFg("MS-AC18B", { base: "1000", final: "1", manual: "999.99", recipe: "999999999999" });

        const res = await app.request(`/api/app/forecast/recipe?search=${encodeURIComponent(fg.code)}&start_month=11&start_year=2026&horizon=4`, { headers: readHeaders() });

        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ success: false, code: "BAD_REQUEST", message: BOM_BOUND_MESSAGE });
    });
});

describe("fg_status filter and Discontinue FG on list, export, and report", () => {
    const readHeaders = () => ({ Authorization: `Bearer ${recipeReadToken}` });
    const reportPost = (body: object, headers: Record<string, string> = { Authorization: `Bearer ${recipeReadToken}` }) =>
        app.request("/api/app/forecast/recipe/report/csv", {
            method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body),
        });

    async function seedStatuses() {
        const active = await createFG("ST-ACTIVE");
        const discontinued = await createFG("ST-DISCONTINUE");
        await prisma.finishGood.update({ where: { id: active.id }, data: { status: "ACTIVE" } });
        await prisma.finishGood.update({ where: { id: discontinued.id }, data: { status: "DISCONTINUE" } });
        return { active, discontinued };
    }

    test("GET / lists a Discontinue FG without recipe with its fg_status and filters by it (AC1, AC11, AC12)", async () => {
        const { active, discontinued } = await seedStatuses();
        const search = encodeURIComponent(`${FG_PREFIX}ST-`);
        const all = await app.request(`/api/app/forecast/recipe?search=${search}&recipe_state=without_recipe`, { headers: readHeaders() });
        expect(all.status).toBe(200);
        const rows = ResponseFGRecipeSchema.array().parse((await all.json()).data.items);
        expect(rows.map((row) => [row.fg_code, row.fg_status]).sort()).toEqual([
            [active.code, "ACTIVE"], [discontinued.code, "DISCONTINUE"],
        ].sort());
        const filtered = await app.request(`/api/app/forecast/recipe?search=${search}&fg_status=DISCONTINUE`, { headers: readHeaders() });
        expect(filtered.status).toBe(200);
        expect(ResponseFGRecipeSchema.array().parse((await filtered.json()).data.items).map((row) => row.fg_code)).toEqual([discontinued.code]);
    });

    test.each([
        ["GET", "/api/app/forecast/recipe?fg_status=NEW_LAUNCHING"],
        ["GET", "/api/app/forecast/recipe?fg_status=UNKNOWN"],
        ["GET", "/api/app/forecast/recipe/export/csv?fg_status=NEW_LAUNCHING"],
        ["GET", "/api/app/forecast/recipe/export/print?fg_status=NEW_LAUNCHING"],
    ])("rejects fg_status=NEW_LAUNCHING or an unknown value: %s %s (AC13, AB1)", async (method, path) => {
        const fg = await createFG("NL-HIDDEN");
        await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "NEW_LAUNCHING" } });
        const res = await app.request(path, { method, headers: readHeaders() });
        // The recipe routes use the default validate() status: 422 with code VALIDATION_ERROR.
        expect(res.status).toBe(422);
        const body = await res.json();
        expect(body.code ?? body.error?.code).toBe("VALIDATION_ERROR");
        expect(JSON.stringify(body)).not.toContain(fg.code);
    });

    test("POST /report/csv rejects query.fg_status=NEW_LAUNCHING (AC13, AB1)", async () => {
        const fg = await createFG("NL-REPORT");
        await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "NEW_LAUNCHING" } });
        const res = await reportPost({ scope: "ALL", query: { fg_status: "NEW_LAUNCHING" }, columns: ["fg_code"] });
        expect(res.status).toBe(422);
        const body = await res.json();
        expect(body.code ?? body.error?.code).toBe("VALIDATION_ERROR");
    });

    test("POST /report/csv with query.fg_status=DISCONTINUE returns only Discontinue rows (AC5, AC12)", async () => {
        const { active, discontinued } = await seedStatuses();
        const launching = await createFG("ST-NEW-LAUNCHING");
        await prisma.finishGood.update({ where: { id: launching.id }, data: { status: "NEW_LAUNCHING" } });
        const query = { search: `${FG_PREFIX}ST-`, recipe_state: "without_recipe" };

        const filtered = await reportPost({ scope: "ALL", query: { ...query, fg_status: "DISCONTINUE" }, columns: ["fg_code"] });
        expect(filtered.status).toBe(200);
        const filteredCsv = await filtered.text();
        expect(filteredCsv).toContain(discontinued.code);
        expect(filteredCsv).not.toContain(active.code);
        expect(filteredCsv).not.toContain(launching.code);

        const unfiltered = await reportPost({ scope: "ALL", query, columns: ["fg_code"] });
        expect(unfiltered.status).toBe(200);
        const unfilteredCsv = await unfiltered.text();
        expect(unfilteredCsv).toContain(active.code);
        expect(unfilteredCsv).toContain(discontinued.code);
        expect(unfilteredCsv).not.toContain(launching.code);
    });

    test("GET /export/csv includes a Discontinue FG and 401/403 stay (AC5, AB2)", async () => {
        const { discontinued } = await seedStatuses();
        const path = `/api/app/forecast/recipe/export/csv?recipe_state=without_recipe&search=${encodeURIComponent(`${FG_PREFIX}ST-DISCONTINUE`)}`;
        const res = await app.request(path, { headers: readHeaders() });
        expect(res.status).toBe(200);
        expect(await res.text()).toContain(discontinued.code);
        expect((await app.request(path)).status).toBe(401);
        expect((await app.request(path, { headers: { Authorization: `Bearer ${noPermToken}` } })).status).toBe(403);
        const reportPath = "/api/app/forecast/recipe/report/csv";
        const noToken = await app.request(reportPath, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope: "ALL", query: {} }) });
        expect(noToken.status).toBe(401);
        const noPerm = await reportPost({ scope: "ALL", query: {} }, { Authorization: `Bearer ${noPermToken}` });
        expect(noPerm.status).toBe(403);
    });
});

describe("Recipes to Forecast Discontinue (AC8)", () => {
    test("saving a recipe with one counted RM for a Discontinue FG lists it on Forecast Discontinue", async () => {
        const fg = await createFG("V2P");
        await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "DISCONTINUE" } });
        const rm = await createRM("V2P");
        const discontinueToken = await encryptAccess({
            sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read"], is_system: false, email: "staff@test.local",
        });
        const listDiscontinue = () => app.request(
            `/api/app/forecast/discontinue/fg?month=3&year=2032&search=${encodeURIComponent(fg.code)}`,
            { headers: { Authorization: `Bearer ${discontinueToken}` } },
        );
        const before = await listDiscontinue();
        expect(before.status).toBe(200);
        expect((await before.json()).data.items).toEqual([]);

        const saved = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${recipeOnlyToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ items: [{ rm_slug: rm.slug, quantity: 1 }] }),
        });
        expect(saved.status).toBe(200);
        expect((await saved.json()).data.fg_status).toBe("DISCONTINUE");

        const after = await listDiscontinue();
        expect(after.status).toBe(200);
        const items: Array<{ fg_code: string }> = (await after.json()).data.items;
        expect(items.map((row) => row.fg_code)).toEqual([fg.code]);
    });
});
