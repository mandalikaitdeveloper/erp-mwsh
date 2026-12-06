import { describe, expect, it } from "vitest";
import { validateConditionSearch, applyConditionSearchPatch } from "@/features/warehouse/item-stock/condition/condition-search";

describe("condition search", () => {
    it("defaults invalid fields and resets the page on search", () => {
        const search = validateConditionSearch({ page: "bad", search: "SKU" });
        expect(search.page).toBe(1);
        expect(search.take).toBe(25);
        expect(applyConditionSearchPatch({ ...search, page: 3 }, { search: "other" }).page).toBe(1);
    });

    it("keeps a valid move and drops an unknown one", () => {
        expect(validateConditionSearch({ move: "GOOD_RETURN" }).move).toBe("GOOD_RETURN");
        expect(validateConditionSearch({ move: "RETURN_GOOD" }).move).toBeUndefined();
    });

    it("resets the page when the move changes", () => {
        const prev = validateConditionSearch({ page: 3, move: "GOOD_REJECT" });
        expect(applyConditionSearchPatch(prev, { move: "RETURN_REJECT" })).toMatchObject({ page: 1, move: "RETURN_REJECT" });
        expect(applyConditionSearchPatch(prev, { move: undefined })).toMatchObject({ page: 1, move: undefined });
    });

    it("drops an overlong search and resets pagination for sort and take", () => {
        expect(validateConditionSearch({ search: "x".repeat(101) })).toHaveProperty("search", undefined);
        const prev = validateConditionSearch({ page: 3 });
        for (const patch of [{ sortBy: "occurred_on" }, { sortOrder: "asc" }, { take: 50 }]) expect(applyConditionSearchPatch(prev, patch as never).page).toBe(1);
    });
});
