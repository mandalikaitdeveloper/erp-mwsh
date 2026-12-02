import { describe, expect, it } from "vitest";
import { validateRejectSearch, applyRejectSearchPatch } from "@/features/warehouse/item-stock/reject/reject-search";

describe("reject search", () => {
    it("defaults invalid fields and resets the page on search", () => {
        const search = validateRejectSearch({ page: "bad", search: "SKU" });
        expect(search.page).toBe(1);
        expect(search.take).toBe(25);
        expect(applyRejectSearchPatch({ ...search, page: 3 }, { search: "other" }).page).toBe(1);
    });
});

it("drops an overlong search and resets pagination for sort and take", () => {
    expect(validateRejectSearch({ search: "x".repeat(101) })).toHaveProperty("search", undefined);
    const prev = validateRejectSearch({ page: 3 });
    for (const patch of [{ sortBy: "qty" }, { sortOrder: "asc" }, { take: 50 }]) expect(applyRejectSearchPatch(prev, patch as never).page).toBe(1);
});
