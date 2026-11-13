import { describe, test, expect, beforeAll, beforeEach, afterAll } from "bun:test";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import prisma from "../../../../config/prisma.js";
import { resetDatabase } from "../../../setup.js";
import { TEST_STAFF_ID } from "../../../setup.js";

const ENDPOINT = "/api/app/inventory/fg/builder";
const baseFG = {
    code: "FG_PX_100",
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

describe("POST /inventory/fg/builder", () => {
    test("401 without a token", async () => {
        const res = await post({ fg: baseFG, create_paired_rm: false });
        expect(res.status).toBe(401);
    });

    test("403 without inventory:fg:write", async () => {
        const res = await post({ fg: baseFG, create_paired_rm: false }, fgRead);
        expect(res.status).toBe(403);
        expect(await prisma.loggingActivity.count()).toBe(0);
    });

    test("403 when pairing without inventory:rm:write", async () => {
        const res = await post({ fg: baseFG, create_paired_rm: true }, fgWriteRecipeWrite);
        expect(res.status).toBe(403);
    });

    test("403 when pairing without forecast:recipe:write", async () => {
        const res = await post({ fg: baseFG, create_paired_rm: true }, fgWriteRmWrite);
        expect(res.status).toBe(403);
    });

    test("403 for a NEW recipe item without inventory:rm:write", async () => {
        const res = await post({
            fg: baseFG,
            create_paired_rm: false,
            recipe: { items: [{ mode: "NEW", rm: { name: "Alkohol", unit: "LITER" }, quantity: 1, use_size_calc: false }] },
        }, fgWriteRecipeWrite);
        expect(res.status).toBe(403);
    });

    test("403 for an inline supplier without supplier:create", async () => {
        const res = await post({
            fg: baseFG,
            create_paired_rm: true,
            paired_rm_suppliers: [{ supplier: { name: "PT Baru", country: "Indonesia" }, unit_price: 1, currency: "IDR", is_preferred: false }],
        }, fgWriteRmRecipe);
        expect(res.status).toBe(403);
    });

    test("201 for a plain FG with only inventory:fg:write", async () => {
        const activityBefore = await prisma.loggingActivity.count();
        const res = await post({ fg: baseFG, create_paired_rm: false }, fgWriteOnly);
        expect(res.status).toBe(201);

        const body = (await res.json()) as {
            data: { paired_rm_slug: string | null; recipe_item_count: number; created_rm_slugs: string[] };
        };
        expect(body.data.paired_rm_slug).toBeNull();
        expect(body.data.recipe_item_count).toBe(0);
        expect(Array.isArray(body.data.created_rm_slugs)).toBe(true);
        expect(await prisma.loggingActivity.count()).toBe(activityBefore + 1);
        const saved = await prisma.finishGood.findUniqueOrThrow({ where: { code: baseFG.code } });
        expect(saved.category_id).toBeNull();
    });

    test("persists an explicit null category without creating a literal null category", async () => {
        const res = await post({ fg: { ...baseFG, code: "FG_NULL_CATEGORY", category: null } }, fgWriteOnly);
        expect(res.status).toBe(201);
        const saved = await prisma.finishGood.findUniqueOrThrow({ where: { code: "FG_NULL_CATEGORY" } });
        expect(saved.category_id).toBeNull();
        expect(await prisma.finishGoodCategory.findFirst({ where: { name: "null" } })).toBeNull();
    });

    test("201 for a paired FG with the full permission set", async () => {
        const res = await post({ fg: baseFG, create_paired_rm: true }, fgWriteRmRecipe);
        expect(res.status).toBe(201);

        const body = (await res.json()) as {
            data: { paired_rm_slug: string | null; recipe_item_count: number };
        };
        expect(body.data.paired_rm_slug).not.toBeNull();
        expect(body.data.recipe_item_count).toBe(1);
    });

    // Schema validation failures return 422 (the FG module's default), distinct
    // from the 400 raised by service-level BadRequestError.
    test("422 carries a field path so the wizard can jump to the right step", async () => {
        const { unit: _drop, ...noUnit } = baseFG;
        const res = await post({ fg: noUnit, create_paired_rm: true }, fgWriteRmRecipe);
        expect(res.status).toBe(422);

        const body = await res.json();
        expect(JSON.stringify(body)).toContain("unit");
    });

    test("hides forecast parameters from callers without inventory:fg-forecast:read", async () => {
        const res = await post({ fg: baseFG, create_paired_rm: false }, fgWriteOnly);
        expect(res.status).toBe(201);

        const body = (await res.json()) as { data: { fg: { forecast_param: unknown } } };
        expect(body.data.fg.forecast_param).toBeNull();
    });

    test("returns forecast parameters to callers holding inventory:fg-forecast:read", async () => {
        const token = await mint(["inventory:fg:write", "inventory:fg-forecast:read"]);
        const res = await post({ fg: baseFG, create_paired_rm: false }, token);
        expect(res.status).toBe(201);

        const body = (await res.json()) as { data: { fg: { forecast_param: unknown } } };
        expect(body.data.fg.forecast_param).not.toBeNull();
    });

    test("AC3: 422 VALIDATION_ERROR on a paired RM supplier row without currency, and nothing is written", async () => {
        const supplier = await prisma.supplier.create({ data: { slug: "nocur-paired", code: "NOCUR-P", name: "NoCur paired", currency: "USD" } });
        const token = await mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "supplier:read"]);

        const res = await post({ fg: baseFG, create_paired_rm: true, paired_rm_suppliers: [{ supplier_slug: supplier.slug, unit_price: 1 }] }, token);

        expect(res.status).toBe(422);
        expect(((await res.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(await prisma.finishGood.findUnique({ where: { code: baseFG.code } })).toBeNull();
        expect(await prisma.supplierMaterial.count({ where: { supplier_id: supplier.id } })).toBe(0);
    });

    test("AC3: 422 VALIDATION_ERROR on a new recipe RM supplier row without currency, and nothing is written", async () => {
        const supplier = await prisma.supplier.create({ data: { slug: "nocur-recipe", code: "NOCUR-R", name: "NoCur recipe", currency: "USD" } });
        const token = await mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "supplier:read"]);

        const res = await post({
            fg: baseFG,
            create_paired_rm: false,
            recipe: { items: [{ mode: "NEW", rm: { name: "Alkohol", unit: "LITER", suppliers: [{ supplier_slug: supplier.slug, unit_price: 1 }] }, quantity: 1, use_size_calc: false }] },
        }, token);

        expect(res.status).toBe(422);
        expect(((await res.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(await prisma.finishGood.findUnique({ where: { code: baseFG.code } })).toBeNull();
        expect(await prisma.rawMaterial.count({ where: { name: "Alkohol" } })).toBe(0);
        expect(await prisma.supplierMaterial.count({ where: { supplier_id: supplier.id } })).toBe(0);
    });

    test("/builder is not swallowed by the /:slug route", async () => {
        const res = await post({ fg: baseFG, create_paired_rm: false }, fgWriteOnly);
        expect(res.status).not.toBe(404);
    });
});


describe("builder business errors carry field paths", () => {
    test("duplicate FG code points at fg.code", async () => {
        await post({ fg: baseFG }, fgWriteOnly);
        const res = await post({ fg: baseFG }, fgWriteOnly);
        expect(res.status).toBe(400);
        const body = await res.json();
        expect(body.details).toEqual([{ path: ["fg", "code"], message: "Kode FG sudah digunakan" }]);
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
        const res = await post({ fg: baseFG, create_paired_rm: true, paired_rm_suppliers: [{ supplier_slug: supplier.slug, unit_price: 1, currency: "IDR" }] }, token);
        expect(res.status).toBe(403);
        expect(await prisma.finishGood.findUnique({ where: { code: baseFG.code } })).toBeNull();
    });

    test("201 when linking a fragrance supplier by slug with supplier:fragrance:read only", async () => {
        const supplier = await prisma.supplier.create({ data: { slug: "ffo-builder", code: "FFO-B", name: "FFO builder", is_fragrance: true } });
        const token = await mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "supplier:fragrance:read"]);
        const res = await post({ fg: baseFG, create_paired_rm: true, paired_rm_suppliers: [{ supplier_slug: supplier.slug, unit_price: 1, currency: "IDR" }] }, token);
        expect(res.status).toBe(201);
        expect(await prisma.supplierMaterial.count({ where: { supplier_id: supplier.id } })).toBe(1);
    });

    test("403 when linking a general supplier by slug with supplier:fragrance:read only", async () => {
        const supplier = await prisma.supplier.create({ data: { slug: "gen-builder", code: "GEN-B", name: "General builder", is_fragrance: false } });
        const token = await mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "supplier:fragrance:read"]);
        const res = await post({ fg: baseFG, create_paired_rm: true, paired_rm_suppliers: [{ supplier_slug: supplier.slug, unit_price: 1, currency: "IDR" }] }, token);
        expect(res.status).toBe(403);
    });

    test("403 when an inline supplier name resolves to a fragrance supplier without supplier:fragrance:read", async () => {
        const supplier = await prisma.supplier.create({ data: { slug: "ffo-inline", code: "FFO-I", name: "FFO Inline", is_fragrance: true } });
        const token = await mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "supplier:read", "supplier:create"]);
        const res = await post({ fg: baseFG, create_paired_rm: true, paired_rm_suppliers: [{ supplier: { name: "FFO Inline", country: "ID" }, unit_price: 1, currency: "IDR" }] }, token);
        expect(res.status).toBe(403);
        expect(await prisma.supplierMaterial.count({ where: { supplier_id: supplier.id } })).toBe(0);
    });

    test("invalid paired supplier points at paired_rm_suppliers", async () => {
        const token = await mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "supplier:read"]);
        const res = await post({ fg: baseFG, create_paired_rm: true, paired_rm_suppliers: [{ supplier_slug: "missing", unit_price: 1, currency: "IDR" }] }, token);
        expect(res.status).toBe(400);
        expect((await res.json()).details?.[0]?.path).toEqual(["paired_rm_suppliers"]);
    });
});

describe("FG builder supplier limits (rm-supplier-limit README BR2, BR7)", () => {
    const rows = (count: number) => Array.from({ length: count }, (_, index) => ({
        supplier_slug: `limit-supplier-${index}`, unit_price: 1, currency: "IDR",
    }));
    const fullToken = () => mint(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "supplier:read"]);

    test("AC2: 422 VALIDATION_ERROR on 6 paired RM supplier rows, and nothing is written", async () => {
        const res = await post({ fg: baseFG, create_paired_rm: true, paired_rm_suppliers: rows(6) }, await fullToken());
        const body = (await res.json()) as { code: string };

        expect(res.status).toBe(422);
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(JSON.stringify(body)).toContain("Maksimal 5 supplier per bahan baku");
        expect(await prisma.finishGood.findUnique({ where: { code: baseFG.code } })).toBeNull();
    });

    test("AC2: 422 VALIDATION_ERROR on 6 supplier rows of a NEW recipe item, and nothing is written", async () => {
        const res = await post({
            fg: baseFG,
            create_paired_rm: false,
            recipe: { items: [{ mode: "NEW", rm: { name: "Alkohol", unit: "LITER", suppliers: rows(6) }, quantity: 1, use_size_calc: false }] },
        }, await fullToken());
        const body = (await res.json()) as { code: string };

        expect(res.status).toBe(422);
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(JSON.stringify(body)).toContain("Maksimal 5 supplier per bahan baku");
        expect(await prisma.finishGood.findUnique({ where: { code: baseFG.code } })).toBeNull();
        expect(await prisma.rawMaterial.count({ where: { name: "Alkohol" } })).toBe(0);
    });

    test("AC10: 413 PAYLOAD_TOO_LARGE on a body above 512 KB, and nothing is written", async () => {
        const res = await post({ fg: baseFG, create_paired_rm: false, padding: "x".repeat(600 * 1024) }, await fullToken());

        expect(res.status).toBe(413);
        expect(((await res.json()) as { code: string }).code).toBe("PAYLOAD_TOO_LARGE");
        expect(await prisma.finishGood.findUnique({ where: { code: baseFG.code } })).toBeNull();
    });
});
