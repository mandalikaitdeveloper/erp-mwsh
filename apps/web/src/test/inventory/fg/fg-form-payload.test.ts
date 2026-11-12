import { describe, expect, test } from "vitest";
import { RequestFGSchemaForm, toFGFormValues, type ResponseFGDTO } from "@/features/inventory/fg/fg.schema";
import { fgBuilderResolver, toFGBuilderRequest } from "@/features/inventory/fg/builder/builder.utils";
import type { FGBuilderFormValues } from "@/features/inventory/fg/builder/builder.schema";
import { withFGForecastAccess } from "@/features/inventory/forecast-parameter-payload";

// Paired FG stock setting (FG README F1): every FG form submit sends the boolean.
const createValues = { code: "FG_X", name: "Produk X", size: 100, unit: "PCS", gender: "UNISEX" as const, status: "ACTIVE" as const };

const response: ResponseFGDTO = {
    code: "FG_X",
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
    paired_rm: null,
};

const builderValues: FGBuilderFormValues = { fg: createValues, has_recipe: false, create_paired_rm: false, recipe: null };
const resolverOptions = { fields: {}, shouldUseNativeValidation: false };

describe("Create FG sends the paired FG stock setting", () => {
    test("an untouched switch sends false", () => {
        const body = withFGForecastAccess(RequestFGSchemaForm.parse(createValues), false);
        expect(body.count_fg_stock_in_rm_planning).toBe(false);
    });

    test("a switched-on value sends true, also without forecast write", () => {
        const body = withFGForecastAccess(RequestFGSchemaForm.parse({ ...createValues, count_fg_stock_in_rm_planning: true }), false);
        expect(body.count_fg_stock_in_rm_planning).toBe(true);
    });
});

describe("FG Builder sends the paired FG stock setting", () => {
    test("an untouched switch sends false", async () => {
        const result = await fgBuilderResolver(builderValues, undefined, resolverOptions);
        expect(result.errors).toEqual({});
        const converted = toFGBuilderRequest(result.values as FGBuilderFormValues);
        expect(converted.ok && converted.body.fg.count_fg_stock_in_rm_planning).toBe(false);
    });

    test("a switched-on value sends true", async () => {
        const result = await fgBuilderResolver({ ...builderValues, fg: { ...createValues, count_fg_stock_in_rm_planning: true } }, undefined, resolverOptions);
        const converted = toFGBuilderRequest(result.values as FGBuilderFormValues);
        expect(converted.ok && withFGForecastAccess(converted.body.fg, false).count_fg_stock_in_rm_planning).toBe(true);
    });
});

describe("Edit FG loads and sends the stored paired FG stock setting", () => {
    test.each([true, false])("a stored %s is loaded and sent", (stored) => {
        const values = toFGFormValues({ ...response, count_fg_stock_in_rm_planning: stored });
        expect(values.count_fg_stock_in_rm_planning).toBe(stored);
        expect(withFGForecastAccess(RequestFGSchemaForm.parse(values), false).count_fg_stock_in_rm_planning).toBe(stored);
    });

    test("a response without the field loads false", () => {
        expect(toFGFormValues(response).count_fg_stock_in_rm_planning).toBe(false);
    });

    test("the loaded form keeps the other stored values", () => {
        expect(toFGFormValues(response)).toEqual({
            code: "FG_X",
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
            count_fg_stock_in_rm_planning: false,
        });
    });
});
