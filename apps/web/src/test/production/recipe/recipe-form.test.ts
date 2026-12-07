import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import {
    RecipeFormSchema,
    invalidRecipeUnitLines,
    isStaleRecipeVersion,
    isSubmittedLine,
    parseRecipeQuantity,
    recipeQuantityText,
    toRecipeSaveRequest,
} from "@/features/production/recipe/recipe-form";

const RM_ID = "22222222-2222-4222-8222-222222222222";

const line = (quantity: string, use_size_calc = false, unit_id: number | null = null) => ({ component_item_id: RM_ID, quantity, unit_id, use_size_calc });

describe("production recipe form schema (BR3, BR35)", () => {
    it("accepts a quantity typed with a decimal comma or a dot", () => {
        expect(RecipeFormSchema.safeParse({ description: "", items: [line("1,5"), line("2")] }).success).toBe(true);
    });

    it("refuses a quantity below 0.000001 with the shared message (BR3)", () => {
        const result = RecipeFormSchema.safeParse({ description: "", items: [line("0")] });

        expect(result.success).toBe(false);
        expect(result.error?.issues[0]?.message).toBe("Kuantitas minimal 0.000001");
    });

    it("refuses a quantity with 7 decimals (BR3)", () => {
        const result = RecipeFormSchema.safeParse({ description: "", items: [line("0,1234567")] });

        expect(result.error?.issues[0]?.message).toBe("Kuantitas maksimal 6 angka desimal");
    });

    it("accepts a null or a positive whole unit_id on a line (BR37)", () => {
        expect(RecipeFormSchema.safeParse({ description: "", items: [line("1", false, null), line("1", false, 4)] }).success).toBe(true);
    });

    it("refuses a unit_id of 0, a fraction, or a string on a line (BR37)", () => {
        for (const unit_id of [0, -1, 1.5, "4"]) {
            const result = RecipeFormSchema.safeParse({ description: "", items: [{ ...line("1"), unit_id }] });
            expect(result.success).toBe(false);
            expect(result.error?.issues[0]?.path).toEqual(["items", 0, "unit_id"]);
        }
    });

    it("refuses a quantity text that is not a number", () => {
        const result = RecipeFormSchema.safeParse({ description: "", items: [line("abc")] });

        expect(result.error?.issues[0]?.message).toBe("Kuantitas wajib berupa angka");
    });

    it("refuses an empty line list with the Indonesian message (BR2)", () => {
        const result = RecipeFormSchema.safeParse({ description: "", items: [] });

        expect(result.error?.issues[0]?.message).toBe("Resep minimal punya 1 bahan baku");
    });

    it("refuses a description over 500 characters (BR2)", () => {
        const result = RecipeFormSchema.safeParse({ description: "a".repeat(501), items: [line("1")] });

        expect(result.error?.issues[0]?.message).toBe("Keterangan maksimal 500 karakter");
    });
});

describe("production recipe save converter (BR33, BR35)", () => {
    it("sends the loaded version and numbers, not strings", () => {
        const body = toRecipeSaveRequest({ description: "Batch A", items: [line("1,5", true)] }, 3);

        expect(body).toEqual({
            version: 3,
            description: "Batch A",
            items: [{ component_item_id: RM_ID, quantity: 1.5, unit_id: null, use_size_calc: true }],
        });
    });

    it("sends unit_id: null for the item unit and the unit id for another unit (BR37)", () => {
        const body = toRecipeSaveRequest({ description: "", items: [line("1", false, null), line("1", false, 4)] }, 2);

        expect(body.items.map((item) => item.unit_id)).toEqual([null, 4]);
    });

    it("sends a blank description as null", () => {
        const body = toRecipeSaveRequest({ description: "   ", items: [line("2")] }, 1);

        expect(body.description).toBeNull();
    });

    it("keeps two lines of one component as two lines (BR35)", () => {
        const body = toRecipeSaveRequest({ description: "", items: [line("1"), line("2")] }, 4);

        expect(body.items).toEqual([
            { component_item_id: RM_ID, quantity: 1, unit_id: null, use_size_calc: false },
            { component_item_id: RM_ID, quantity: 2, unit_id: null, use_size_calc: false },
        ]);
    });
});

describe("production recipe STALE_VERSION mapping (BR33)", () => {
    it("recognises a 409 with the STALE_VERSION code", () => {
        expect(isStaleRecipeVersion(new ApiClientError(409, "Resep sudah diubah", { code: "STALE_VERSION" }))).toBe(true);
    });

    it("does not treat another 409 as a stale version", () => {
        expect(isStaleRecipeVersion(new ApiClientError(409, "Hapus gagal", { code: "CONFLICT" }))).toBe(false);
    });

    it("does not treat a plain error as a stale version", () => {
        expect(isStaleRecipeVersion(new Error("STALE_VERSION"))).toBe(false);
    });
});

describe("production recipe INVALID_RECIPE_UNIT mapping (BR38, AC90)", () => {
    const refused = (details: unknown) => new ApiClientError(400, "Satuan tidak ada di konversi bahan", { code: "INVALID_RECIPE_UNIT", details });

    it("returns the line indexes of the refusal", () => {
        expect(invalidRecipeUnitLines(refused({ lines: [{ index: 0 }, { index: 2 }] }))).toEqual([0, 2]);
    });

    it("returns an empty list when the details hold no line", () => {
        expect(invalidRecipeUnitLines(refused(undefined))).toEqual([]);
        expect(invalidRecipeUnitLines(refused({ lines: [{ index: "0" }, {}] }))).toEqual([]);
    });

    it("ignores another code, another status, and a plain error", () => {
        expect(invalidRecipeUnitLines(new ApiClientError(400, "x", { code: "INVALID_RECIPE_COMPONENT", details: { lines: [{ index: 0 }] } }))).toBeNull();
        expect(invalidRecipeUnitLines(new ApiClientError(409, "x", { code: "INVALID_RECIPE_UNIT", details: { lines: [{ index: 0 }] } }))).toBeNull();
        expect(invalidRecipeUnitLines(new Error("INVALID_RECIPE_UNIT"))).toBeNull();
    });
});

describe("production recipe submitted line check (FS09)", () => {
    const submitted = { component_item_id: RM_ID, quantity: 1.5, unit_id: 4, use_size_calc: false };

    it("accepts the same line, and null for an absent unit_id", () => {
        expect(isSubmittedLine(line("1,5", false, 4), submitted)).toBe(true);
        expect(isSubmittedLine(line("1,5"), { ...submitted, unit_id: undefined })).toBe(true);
    });

    it("refuses a missing line and a line that changed in any field", () => {
        expect(isSubmittedLine(undefined, submitted)).toBe(false);
        expect(isSubmittedLine(line("1,5", false, 4), undefined)).toBe(false);
        expect(isSubmittedLine({ ...line("1,5", false, 4), component_item_id: "33333333-3333-4333-8333-333333333333" }, submitted)).toBe(false);
        expect(isSubmittedLine(line("2", false, 4), submitted)).toBe(false);
        expect(isSubmittedLine(line("1,5", false, null), submitted)).toBe(false);
        expect(isSubmittedLine(line("1,5", true, 4), submitted)).toBe(false);
    });
});

describe("production recipe quantity text (BR3, FF04)", () => {
    it.each([
        [10.85, "10,85"],
        [0.7, "0,7"],
        [1, "1"],
        [0.001437, "0,001437"],
    ])("loads the stored quantity %s as the form text %s with a decimal comma", (quantity, text) => {
        expect(recipeQuantityText(quantity)).toBe(text);
    });

    it("round-trips: the loaded text parses back to the stored number", () => {
        for (const quantity of [10.85, 0.7, 1, 0.001437, 250.5]) {
            expect(parseRecipeQuantity(recipeQuantityText(quantity))).toBe(quantity);
        }
    });
});
