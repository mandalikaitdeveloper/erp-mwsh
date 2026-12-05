import { describe, expect, it } from "vitest";
import { applyOutletReturnSearchPatch, validateOutletReturnSearch } from "@/features/warehouse/item-stock/outlet-return/outlet-return-search";

describe("outlet return search", () => {
    it("defaults the window and drops bad values with the shared schema (FD04)", () => {
        expect(validateOutletReturnSearch({})).toMatchObject({ page: 1, take: 25, search: undefined });
        expect(validateOutletReturnSearch({ page: "bad" }).page).toBe(1);
        expect(validateOutletReturnSearch({ page: "2", search: "OUT" })).toMatchObject({ page: 2, search: "OUT" });
        expect(validateOutletReturnSearch({ search: "x".repeat(101) })).toHaveProperty("search", undefined);
    });

    it("resets the page when the search or the page size changes", () => {
        const prev = validateOutletReturnSearch({ page: 3 });
        expect(applyOutletReturnSearchPatch(prev, { search: "OUT" })).toMatchObject({ page: 1, search: "OUT" });
        expect(applyOutletReturnSearchPatch(prev, { take: 50 })).toMatchObject({ page: 1, take: 50 });
        expect(applyOutletReturnSearchPatch(prev, { page: 4 }).page).toBe(4);
    });
});
