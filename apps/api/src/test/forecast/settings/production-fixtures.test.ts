import { describe, expect, test } from "bun:test";
import { validateSeedFixtures } from "../../../../prisma/seed-data/validate-fixtures.js";
import fg from "../../../../prisma/seed-data/fg.json" with { type: "json" };
import rm from "../../../../prisma/seed-data/rm.json" with { type: "json" };
import recipes from "../../../../prisma/seed-data/fg-recipes.json" with { type: "json" };
import suppliers from "../../../../prisma/seed-data/suppliers.json" with { type: "json" };
import supplierMaterials from "../../../../prisma/seed-data/supplier-materials.json" with { type: "json" };
import fgStocks from "../../../../prisma/seed-data/fg-stocks.json" with { type: "json" };
import rmStocks from "../../../../prisma/seed-data/rm-stocks.json" with { type: "json" };
import issuances from "../../../../prisma/seed-data/fg-issuances.json" with { type: "json" };
import warehouses from "../../../../prisma/seed-data/warehouses.json" with { type: "json" };
import { buildForecastGroupSeedPlans } from "../../../../prisma/seed-data/forecast-groups.js";
import { normalizeSlug } from "../../../lib/utils/normalize-slug.js";
import { toPercentagePoints, toNullablePercentagePoints } from "../../../../prisma/seed-data/forecast-percentages.js";

describe("production two-family fixtures", () => {
    test("selects exactly the requested code suffixes across fragrance and paper categories", () => {
        expect(fg).toHaveLength(24);
        expect(fg.every((row) => /-(GOR|HOL)$/.test(row.code))).toBe(true);
        expect(fg.filter((row) => row.code.startsWith("KT"))).toHaveLength(6);
    });

    test("contains the complete active recipe and supplier closure", () => {
        expect(rm).toHaveLength(57);
        expect(recipes).toHaveLength(24);
        expect(recipes.reduce((sum, row) => sum + row.items.length, 0)).toBe(136);
        expect(suppliers).toHaveLength(14);
        expect(supplierMaterials).toHaveLength(57);
        const fgCodes = new Set(fg.map((row) => row.code));
        const rmSlugs = new Set(rm.map((row) => row.slug));
        const supplierCodes = new Set(suppliers.map((row) => row.code));
        for (const recipe of recipes) {
            expect(fgCodes.has(recipe.fg_code)).toBe(true);
            for (const item of recipe.items) expect(rmSlugs.has(item.rm_slug)).toBe(true);
        }
        expect(new Set(recipes.flatMap((row) => row.items.map((item) => item.rm_slug)))).toEqual(rmSlugs);
        for (const link of supplierMaterials) {
            expect(rmSlugs.has(link.rm_slug)).toBe(true);
            expect(supplierCodes.has(link.supplier_code)).toBe(true);
        }
    });

    test("retains every selected monthly history with valid warehouse references", () => {
        expect(fgStocks).toHaveLength(493);
        expect(rmStocks).toHaveLength(790);
        expect(issuances).toHaveLength(1034);
        const warehouseSlugs = new Set(warehouses.map((row) => row.slug));
        for (const stock of [...fgStocks, ...rmStocks]) expect(warehouseSlugs.has(stock.warehouse_slug)).toBe(true);
        expect(issuances.every((row) => row.channel !== "ALL")).toBe(true);
    });

    test("creates only two main groups while paper FG stay outside the groups", () => {
        const plans = buildForecastGroupSeedPlans(fg.map((row) => ({
            code: row.code, slug: row.slug, name: row.name,
            category_slug: normalizeSlug(row.category), category_name: row.category,
            size: row.size ?? 0,
            distribution_percentage: toPercentagePoints(row.forecast_param.distribution_percentage),
            reference_distribution_percentage: toNullablePercentagePoints(row.forecast_param.reference_distribution_percentage),
            safety_percentage: toPercentagePoints(row.forecast_param.safety_percentage),
        })));
        expect(plans.map((plan) => plan.name)).toEqual(["GORGEOUS TUBEROSE", "HOLY SWEET"]);
        for (const plan of plans) {
            expect(plan.members).toHaveLength(9);
            expect(plan.members.every((member) => !member.sku.startsWith("KT"))).toBe(true);
            expect(plan.members.filter((member) => member.role === "VIAL")).not.toHaveLength(0);
        }
    });
});


describe("fixture validation before publishing or seeding", () => {
    const valid = () => ({
        "fg.json": [{ code: "FG-GOR", slug: "fg-gor", name: "GORGEOUS TUBEROSE", gender: "WOMEN", status: "ACTIVE", description: null, category: "EXT", size: 110, unit: null,
            forecast_param: { z_value: null, lead_time: null, distribution_percentage: 1, safety_percentage: 0, reference_distribution_percentage: null } }],
        "rm.json": [{ slug: "material", name: "Material", barcode: "MAT-1", min_stock: null, category: null, unit: null, is_others: false }],
        "suppliers.json": [], "supplier-materials.json": [],
        "fg-recipes.json": [{ fg_code: "FG-GOR", description: null, items: [{ rm_slug: "material", quantity: 1, use_size_calc: false }] }],
        "warehouses.json": [], "outlets.json": [], "outlet-warehouses.json": [],
        "fg-stocks.json": [], "rm-stocks.json": [], "fg-issuances.json": [], "forecast-growth.json": [],
    });

    test("normalizes legacy blank outlet phones to null", () => {
        const data = valid();
        const outlets = ["A", "B"].map((code) => ({ code, slug: code.toLowerCase(), name: code, type: "RETAIL", phone: " ", address: null, latitude: null, longitude: null }));
        const result = validateSeedFixtures({ ...data, "outlets.json": outlets });
        expect(result["outlets.json"].map((row) => row.phone)).toEqual([null, null]);
    });

    test("allows shared outlet phone numbers and duplicate recipe materials supported by the local schema", () => {
        const data = valid();
        const outlets = ["A", "B"].map((code) => ({ code, slug: code.toLowerCase(), name: code, type: "RETAIL", phone: "08123456789", address: null, latitude: null, longitude: null }));
        expect(validateSeedFixtures({ ...data, "outlets.json": outlets })["outlets.json"]).toHaveLength(2);
        data["fg-recipes.json"][0]!.items.push({ rm_slug: "material", quantity: 2, use_size_calc: false });
        expect(validateSeedFixtures(data)["fg-recipes.json"][0]!.items).toHaveLength(2);
    });

    test("rejects recipe materials missing from the fixture", () => {
        const data = valid();
        data["fg-recipes.json"][0]!.items[0]!.rm_slug = "missing";
        expect(() => validateSeedFixtures(data)).toThrow("fg-recipes.json RM: missing reference missing");
    });

    test("rejects an RM without a barcode, because the barcode is the item SKU", () => {
        const data = valid();
        data["rm.json"][0]!.barcode = "";
        expect(() => validateSeedFixtures(data)).toThrow("barcode");
    });

    test("rejects duplicate FG codes", () => {
        const data = valid();
        data["fg.json"].push({ ...data["fg.json"][0]! });
        expect(() => validateSeedFixtures(data)).toThrow("fg.json: duplicate key FG-GOR");
    });

    test("rejects duplicate monthly keys", () => {
        const data = valid();
        expect(() => validateSeedFixtures({ ...data, "forecast-growth.json": [{ year: 2026, month: 1, value: 0 }, { year: 2026, month: 1, value: 0.25 }] })).toThrow("forecast-growth.json: duplicate key 2026|1");
    });

    test("rejects suffix lookalikes and non-finite quantities", () => {
        const data = valid();
        data["fg.json"][0]!.code = "FG-GOR-T";
        expect(() => validateSeedFixtures(data)).toThrow("FG code must end in -GOR or -HOL");
        const nonFinite = valid();
        nonFinite["fg-recipes.json"][0]!.items[0]!.quantity = Number.NaN;
        expect(() => validateSeedFixtures(nonFinite)).toThrow();
    });
});
