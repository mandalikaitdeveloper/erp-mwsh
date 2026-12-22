import { describe, expect, it } from "vitest";
import { validateItemListSearch } from "@/features/item/item-search";

describe("validateItemListSearch", () => {
    it("parses URL text into typed list state and fills the defaults", () => {
        const result = validateItemListSearch({ page: "2", take: "50", view: "trash" });

        expect(result).toMatchObject({
            page: 2,
            take: 50,
            view: "trash",
            sortBy: "updated_at",
            sortOrder: "desc",
        });
    });

    it("reads a number-like search text back as text", () => {
        expect(validateItemListSearch({ search: 123 }).search).toBe("123");
    });

    it("reads a digit-only supplier slug back as text (BR12)", () => {
        expect(validateItemListSearch({ supplier_slug: 123 }).supplier_slug).toBe("123");
    });

    it("keeps a text supplier slug and reads the Rencanakan Pembelian filter as a boolean (BR11, BR12)", () => {
        expect(validateItemListSearch({ supplier_slug: "pt-kaca-jaya", plan_purchase: "false" })).toMatchObject({
            supplier_slug: "pt-kaca-jaya",
            plan_purchase: false,
        });
    });

    it("falls back to the default sort key for a sort key outside the shared list (BR27)", () => {
        expect(validateItemListSearch({ sortBy: "drop_table" }).sortBy).toBe("updated_at");
    });

    it("opens page 1 for a page that is not a number, such as ?page=abc (AC29)", () => {
        expect(validateItemListSearch({ page: "abc" }).page).toBe(1);
    });

    it("opens page 1 for a page below 1 (BR27)", () => {
        expect(validateItemListSearch({ page: "0" }).page).toBe(1);
    });

    it("keeps the valid fields when another field is invalid (BR27)", () => {
        expect(validateItemListSearch({ page: "abc", take: "50", unit_id: "3", is_others: "true" })).toMatchObject({
            page: 1,
            take: 50,
            unit_id: 3,
            is_others: true,
        });
    });

    it("reads the FG size value and gender filters from the URL (BR27)", () => {
        expect(validateItemListSearch({ size: "30", gender: "MEN" })).toMatchObject({ size: 30, gender: "MEN" });
    });

    it("opens the list without a size for a size that is not a number, such as ?size=abc (AC29)", () => {
        expect(validateItemListSearch({ size: "abc", unit_id: "2" })).toMatchObject({ unit_id: 2 });
        expect(validateItemListSearch({ size: "abc" }).size).toBeUndefined();
    });

    it("drops an unknown gender value and keeps the rest of the search (BR27)", () => {
        const result = validateItemListSearch({ gender: "OTHER", category_id: "2" });

        expect(result.gender).toBeUndefined();
        expect(result.category_id).toBe(2);
    });

    it("drops a URL key that the list does not know", () => {
        expect(validateItemListSearch({ drop_table: "x", view: "trash" })).not.toHaveProperty("drop_table");
    });
});

describe("validateItemListSearch: take (AC3, BR1)", () => {
    it("keeps take 500 from the URL, and falls back to 25 for take 501", () => {
        expect(validateItemListSearch({ take: "500" }).take).toBe(500);
        expect(validateItemListSearch({ take: "501" }).take).toBe(25);
    });
});
