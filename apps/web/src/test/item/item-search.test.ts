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

    it("refuses a sort key outside the shared list", () => {
        expect(() => validateItemListSearch({ sortBy: "drop_table" })).toThrow();
    });

    it("refuses a page below 1", () => {
        expect(() => validateItemListSearch({ page: "0" })).toThrow();
    });
});
