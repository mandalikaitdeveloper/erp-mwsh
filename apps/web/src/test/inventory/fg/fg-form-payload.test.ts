import { describe, expect, test } from "vitest";
import { RequestFGSchemaForm, toFGFormValues, type ResponseFGDTO } from "@/features/inventory/fg/fg.schema";
import { fgBuilderResolver, toFGBuilderRequest } from "@/features/inventory/fg/builder/builder.utils";
import type { FGBuilderFormValues } from "@/features/inventory/fg/builder/builder.schema";
import { withFGForecastAccess } from "@/features/inventory/forecast-parameter-payload";

// IM1b: the FG form sends `sku`. The paired FG stock setting is gone with the pair (IM19).
const createValues = { sku: "FG_X", name: "Produk X", size: 100, unit: "PCS", gender: "UNISEX" as const, status: "ACTIVE" as const };

const response: ResponseFGDTO = {
    sku: "FG_X",
    slug: "fg-x",
    name: "Produk X",
    gender: "UNISEX",
    status: "ACTIVE",
    category: "EDP",
    size: 100,
    unit: "PCS",
    description: null,
    is_others: false,
    updated_by: "user@test.com",
    created_at: new Date("2026-11-01T00:00:00.000Z"),
    updated_at: new Date("2026-11-01T00:00:00.000Z"),
    deleted_at: null,
    forecast_group: null,
    forecast_param: { z_value: 1.65, lead_time: 30, distribution_percentage: 0, safety_percentage: 0 },
    roles: ["FG"],
};

const builderValues: FGBuilderFormValues = { fg: createValues, has_recipe: false, recipe: null };
const resolverOptions = { fields: {}, shouldUseNativeValidation: false };

describe("Create FG form payload", () => {
    test("sends the SKU and no pair or paired FG stock field", () => {
        const body = withFGForecastAccess(RequestFGSchemaForm.parse(createValues), false);
        expect(body).toEqual({ sku: "FG_X", name: "Produk X", size: 100, unit: "PCS", gender: "UNISEX", status: "ACTIVE", is_others: false });
        expect(Object.keys(body)).not.toContain("code");
        expect(Object.keys(body)).not.toContain("count_fg_stock_in_rm_planning");
        expect(Object.keys(body)).not.toContain("paired_rm");
    });

    test("accepts a status of the item master and refuses the removed values", () => {
        expect(RequestFGSchemaForm.safeParse({ ...createValues, status: "NEW_LAUNCHING" }).success).toBe(true);
        expect(RequestFGSchemaForm.safeParse({ ...createValues, status: "FAVOURITE" }).success).toBe(false);
        expect(RequestFGSchemaForm.safeParse({ ...createValues, status: "PENDING" }).success).toBe(false);
    });
});

describe("FG Builder form payload", () => {
    test("a plain FG converts with the SKU and no pair field", async () => {
        const result = await fgBuilderResolver(builderValues, undefined, resolverOptions);
        expect(result.errors).toEqual({});
        const converted = toFGBuilderRequest(result.values as FGBuilderFormValues);
        expect(converted.ok && converted.body.fg.sku).toBe("FG_X");
        expect(converted.ok && Object.keys(converted.body)).not.toContain("create_paired_rm");
    });

    test("a recipe without materials shows the shared message on its items (V6)", async () => {
        const result = await fgBuilderResolver({ ...builderValues, has_recipe: true, recipe: { items: [] } }, undefined, resolverOptions);
        const itemsError = result.errors.recipe?.items;
        expect(itemsError?.message ?? itemsError?.root?.message).toBe("Resep minimal punya 1 bahan baku");
    });
});

describe("Edit FG loads the stored values", () => {
    test("the loaded form keeps the stored values with sku", () => {
        expect(toFGFormValues(response)).toEqual({
            sku: "FG_X",
            name: "Produk X",
            gender: "UNISEX",
            status: "ACTIVE",
            size: 100,
            category: "EDP",
            unit: "PCS",
            description: "",
            is_others: false,
            z_value: 1.65,
            lead_time: 30,
            distribution_percentage: 0,
            safety_percentage: 0,
        });
    });

    test("a response without forecast_param loads the planning defaults", () => {
        const values = toFGFormValues({ ...response, forecast_param: null });
        expect([values.z_value, values.lead_time, values.distribution_percentage, values.safety_percentage]).toEqual([1.65, 30, 0, 0]);
    });
});
