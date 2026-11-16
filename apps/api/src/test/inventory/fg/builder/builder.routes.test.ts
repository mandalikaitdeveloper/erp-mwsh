import { describe, test, expect, beforeAll, beforeEach, afterAll } from "bun:test";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import prisma from "../../../../config/prisma.js";
import { resetDatabase } from "../../../setup.js";
import { TEST_STAFF_ID } from "../../../setup.js";

/*
 * FG builder on the item master (plan T6): the builder creates an FG item only; the pair fields are gone
 * (ui.md "Create dialog"). The former pair cases now run on a NEW recipe material, which needs the same
 * keys (inventory:rm:write, forecast:recipe:write) and carries the supplier rows.
 */

const ENDPOINT = "/api/app/inventory/fg/builder";
const baseFG = {
    sku: "FG_PX_100",
    name: "Parfum X 100ml",
    size: 100,
    gender: "UNISEX",
    status: "ACTIVE",
    unit: "PCS",
};

let fgWriteOnly: string;
let fgRead: string;
let fgWriteRmWrite: string;
let fgWriteRecipeWrite: string;
let fgWriteRmRecipe: string;

const mint = (perms: string[]) =>
    encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms,
        is_system: false,
        email: "staff@test.local",
    });

beforeAll(async () => {
    fgWriteOnly = await mint(["inventory:fg:write"]);
    fgRead = await mint(["inventory:fg:read"]);
    fgWriteRmWrite = await mint(["inventory:fg:write", "inventory:rm:write"]);
    fgWriteRecipeWrite = await mint(["inventory:fg:write", "forecast:recipe:write"]);
    fgWriteRmRecipe = await mint([
        "inventory:fg:write",
        "inventory:rm:write",
        "forecast:recipe:write",
    ]);
});

beforeEach(async () => {
    await resetDatabase();
});

afterAll(async () => {
    await resetDatabase();
});

const post = (body: unknown, token?: string) =>
    app.request(ENDPOINT, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
    });

/** A recipe with one NEW material (an item with the RM role), optionally with supplier rows. */
const newMaterial = (suppliers?: unknown[]) => ({
    items: [{ mode: "NEW", rm: { sku: "RM-ALK-1", name: "Alkohol", unit: "LITER", ...(suppliers && { suppliers }) }, quantity: 1, use_size_calc: false }],
});

const fgItem = (sku: string) => prisma.item.findUnique({ where: { sku }, include: { fg_detail: true } });

describe("POST /inventory/fg/builder", () => {
    test("401 without a token", async () => {
        const res = await post({ fg: baseFG });
        expect(res.status).toBe(401);
    });

    test("403 without inventory:fg:write", async () => {
        const res = await post({ fg: baseFG }, fgRead);
        expect(res.status).toBe(403);
        expect(await prisma.loggingActivity.count()).toBe(0);
    });

    test("403 for a NEW recipe item without inventory:rm:write", async () => {
        const res = await post({ fg: baseFG, recipe: newMaterial() }, fgWriteRecipeWrite);
        expect(res.status).toBe(403);
    });

    test("403 for a NEW recipe item without forecast:recipe:write", async () => {
        const res = await post({ fg: baseFG, recipe: newMaterial() }, fgWriteRmWrite);
        expect(res.status).toBe(403);
    });

    test("403 for an inline supplier without supplier:create", async () => {
        const res = await post({
            fg: baseFG,
            recipe: newMaterial([{ supplier: { name: "PT Baru", country: "Indonesia" }, unit_price: 1, currency: "IDR", is_preferred: false }]),
        }, fgWriteRmRecipe);
        expect(res.status).toBe(403);
    });

    test("201 for a plain FG with only inventory:fg:write: an item with the FG role and its registry row", async () => {
        const activityBefore = await prisma.loggingActivity.count();
        const res = await post({ fg: baseFG }, fgWriteOnly);
        expect(res.status).toBe(201);

        const body = (await res.json()) as { data: { recipe_item_count: number; created_rm_slugs: string[] } };
        expect(body.data.recipe_item_count).toBe(0);
        expect(Array.isArray(body.data.created_rm_slugs)).toBe(true);
        expect(await prisma.loggingActivity.count()).toBe(activityBefore + 1);
        const saved = await fgItem(baseFG.sku);
        expect(saved?.category_id).toBeNull();
        expect(saved?.fg_detail?.removed_at).toBeNull();
        expect(await prisma.itemSkuRegistry.count({ where: { sku: baseFG.sku } })).toBe(1);
    });

    test("persists an explicit null category without creating a literal null category", async () => {
        const res = await post({ fg: { ...baseFG, sku: "FG_NULL_CATEGORY", category: null } }, fgWriteOnly);
        expect(res.status).toBe(201);
        expect((await fgItem("FG_NULL_CATEGORY"))?.category_id).toBeNull();
        expect(await prisma.itemCategory.findFirst({ where: { name: "null" } })).toBeNull();
    });

    test("201 for an FG with a NEW material: the material is an item with the RM role in the recipe", async () => {
        const res = await post({ fg: baseFG, recipe: newMaterial() }, fgWriteRmRecipe);
        expect(res.status).toBe(201);

        const body = (await res.json()) as { data: { recipe_item_count: number; created_rm_slugs: string[] } };
        expect(body.data.recipe_item_count).toBe(1);
        const material = await prisma.item.findUniqueOrThrow({ where: { sku: "RM-ALK-1" }, include: { rm_detail: true } });
        expect(material.rm_detail?.removed_at).toBeNull();
        expect(body.data.created_rm_slugs).toEqual([material.slug]);
        expect(await prisma.rawMaterialForecastParam.count({ where: { rm_id: material.id } })).toBe(1);
    });

    test("400 when an EXISTING material has no active RM role (FG-only item)", async () => {
        const token = await mint(["inventory:fg:write", "inventory:rm:read", "forecast:recipe:write"]);
        await post({ fg: { ...baseFG, sku: "FG_OTHER", name: "Other FG" } }, fgWriteOnly);
        const other = await fgItem("FG_OTHER");

        const res = await post({ fg: baseFG, recipe: { items: [{ mode: "EXISTING", rm_slug: other!.slug, quantity: 1 }] } }, token);

        expect(res.status).toBe(400);
        expect(await fgItem(baseFG.sku)).toBeNull();
    });

    // Schema validation failures return 422 (the FG module's default), distinct
    // from the 400 raised by service-level BadRequestError.
    test("422 carries a field path so the wizard can jump to the right step", async () => {
        // The unit is optional on items (create falls back to PCS); the SKU is required (IM1).
        const { sku: _drop, ...noSku } = baseFG;
        const res = await post({ fg: noSku }, fgWriteRmRecipe);
        expect(res.status).toBe(422);
        expect(JSON.stringify(await res.json())).toContain("sku");
    });

    test("hides forecast parameters from callers without inventory:fg-forecast:read", async () => {
        const res = await post({ fg: baseFG }, fgWriteOnly);
        expect(res.status).toBe(201);
        const body = (await res.json()) as { data: { fg: { forecast_param: unknown } } };
        expect(body.data.fg.forecast_param).toBeNull();
    });

    test("returns forecast parameters to callers holding inventory:fg-forecast:read", async () => {
        const token = await mint(["inventory:fg:write", "inventory:fg-forecast:read"]);
        const res = await post({ fg: baseFG }, token);
        expect(res.status).toBe(201);
        const body = (await res.json()) as { data: { fg: { forecast_param: unknown } } };
        expect(body.data.fg.forecast_param).not.toBeNull();
    });

    test("AC3: 422 VALIDATION_ERROR on a new recipe RM supplier row without currency, and nothing is written", async () => {
        const supplier = await prisma.supplier.create({ data: { slug: "nocur-recipe", code: "NOCUR-R", name: "NoCur recipe", currency: "USD" } });
        const token = await mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "supplier:read"]);

        const res = await post({ fg: baseFG, recipe: newMaterial([{ supplier_slug: supplier.slug, unit_price: 1 }]) }, token);

        expect(res.status).toBe(422);
        expect(((await res.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(await fgItem(baseFG.sku)).toBeNull();
        expect(await prisma.item.count({ where: { name: "Alkohol" } })).toBe(0);
        expect(await prisma.supplierMaterial.count({ where: { supplier_id: supplier.id } })).toBe(0);
    });

    test("/builder is not swallowed by the /:slug route", async () => {
        const res = await post({ fg: baseFG }, fgWriteOnly);
        expect(res.status).not.toBe(404);
    });
});

describe("builder business errors carry field paths", () => {
    test("duplicate FG SKU points at fg.sku (IM1 registry)", async () => {
        await post({ fg: baseFG }, fgWriteOnly);
        const res = await post({ fg: baseFG }, fgWriteOnly);
        expect(res.status).toBe(400);
        const body = await res.json();
        expect(body.details?.[0]?.path).toEqual(["fg", "sku"]);
    });

    test("invalid existing RM points at its recipe row", async () => {
        const token = await mint(["inventory:fg:write", "inventory:rm:read", "forecast:recipe:write"]);
        const res = await post({ fg: baseFG, recipe: { items: [{ mode: "EXISTING", rm_slug: "missing", quantity: 1 }] } }, token);
        expect(res.status).toBe(400);
        expect((await res.json()).details?.[0]?.path).toEqual(["recipe", "items", 0, "rm_slug"]);
    });

    test("403 when linking a fragrance supplier by slug without supplier:fragrance:read", async () => {
        const supplier = await prisma.supplier.create({ data: { slug: "ffo-builder", code: "FFO-B", name: "FFO builder", is_fragrance: true } });
        const token = await mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "supplier:read"]);
        const res = await post({ fg: baseFG, recipe: newMaterial([{ supplier_slug: supplier.slug, unit_price: 1, currency: "IDR" }]) }, token);
        expect(res.status).toBe(403);
        expect(await fgItem(baseFG.sku)).toBeNull();
    });

    test("201 when linking a fragrance supplier by slug with supplier:fragrance:read only", async () => {
        const supplier = await prisma.supplier.create({ data: { slug: "ffo-builder", code: "FFO-B", name: "FFO builder", is_fragrance: true } });
        const token = await mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "supplier:fragrance:read"]);
        const res = await post({ fg: baseFG, recipe: newMaterial([{ supplier_slug: supplier.slug, unit_price: 1, currency: "IDR" }]) }, token);
        expect(res.status).toBe(201);
        expect(await prisma.supplierMaterial.count({ where: { supplier_id: supplier.id } })).toBe(1);
    });

    test("403 when linking a general supplier by slug with supplier:fragrance:read only", async () => {
        const supplier = await prisma.supplier.create({ data: { slug: "gen-builder", code: "GEN-B", name: "General builder", is_fragrance: false } });
        const token = await mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "supplier:fragrance:read"]);
        const res = await post({ fg: baseFG, recipe: newMaterial([{ supplier_slug: supplier.slug, unit_price: 1, currency: "IDR" }]) }, token);
        expect(res.status).toBe(403);
    });

    test("403 when an inline supplier name resolves to a fragrance supplier without supplier:fragrance:read", async () => {
        const supplier = await prisma.supplier.create({ data: { slug: "ffo-inline", code: "FFO-I", name: "FFO Inline", is_fragrance: true } });
        const token = await mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "supplier:read", "supplier:create"]);
        const res = await post({ fg: baseFG, recipe: newMaterial([{ supplier: { name: "FFO Inline", country: "ID" }, unit_price: 1, currency: "IDR" }]) }, token);
        expect(res.status).toBe(403);
        expect(await prisma.supplierMaterial.count({ where: { supplier_id: supplier.id } })).toBe(0);
    });

    test("invalid supplier of a NEW material points at its suppliers", async () => {
        const token = await mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "supplier:read"]);
        const res = await post({ fg: baseFG, recipe: newMaterial([{ supplier_slug: "missing", unit_price: 1, currency: "IDR" }]) }, token);
        expect(res.status).toBe(400);
        expect((await res.json()).details?.[0]?.path).toEqual(["recipe", "items", 0, "rm", "suppliers"]);
    });
});

describe("FG builder supplier limits (rm-supplier-limit README BR2, BR7)", () => {
    const rows = (count: number) => Array.from({ length: count }, (_, index) => ({
        supplier_slug: `limit-supplier-${index}`, unit_price: 1, currency: "IDR",
    }));
    const fullToken = () => mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "supplier:read"]);

    test("AC2: 422 VALIDATION_ERROR on 6 supplier rows of a NEW recipe item, and nothing is written", async () => {
        const res = await post({ fg: baseFG, recipe: newMaterial(rows(6)) }, await fullToken());
        const body = (await res.json()) as { code: string };

        expect(res.status).toBe(422);
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(JSON.stringify(body)).toContain("Maksimal 5 supplier per bahan baku");
        expect(await fgItem(baseFG.sku)).toBeNull();
        expect(await prisma.item.count({ where: { name: "Alkohol" } })).toBe(0);
    });

    test("AC10: 413 PAYLOAD_TOO_LARGE on a body above 512 KB, and nothing is written", async () => {
        const res = await post({ fg: baseFG, padding: "x".repeat(600 * 1024) }, await fullToken());

        expect(res.status).toBe(413);
        expect(((await res.json()) as { code: string }).code).toBe("PAYLOAD_TOO_LARGE");
        expect(await fgItem(baseFG.sku)).toBeNull();
    });
});
