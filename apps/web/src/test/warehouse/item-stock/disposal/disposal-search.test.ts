import { describe, expect, it } from "vitest";
import { applyDisposalSearchPatch, validateDisposalSearch } from "@/features/warehouse/item-stock/disposal/disposal-search";

describe("disposal search", () => {
    it("defaults the window and drops bad values with the shared schema (FD04)", () => {
        expect(validateDisposalSearch({})).toMatchObject({ page: 1, take: 25, search: undefined, status: undefined });
        expect(validateDisposalSearch({ page: "bad" }).page).toBe(1);
        expect(validateDisposalSearch({ status: "APPROVED", page: "2" })).toMatchObject({ status: "APPROVED", page: 2 });
        expect(validateDisposalSearch({ status: "NOPE" }).status).toBeUndefined();
    });

    it("resets the page when the search, the status, or the page size changes", () => {
        const prev = validateDisposalSearch({ page: 3 });
        expect(applyDisposalSearchPatch(prev, { search: "DSP" })).toMatchObject({ page: 1, search: "DSP" });
        expect(applyDisposalSearchPatch(prev, { status: "CANCELLED" })).toMatchObject({ page: 1, status: "CANCELLED" });
        expect(applyDisposalSearchPatch(prev, { take: 50 })).toMatchObject({ page: 1, take: 50 });
        expect(applyDisposalSearchPatch(prev, { page: 4 }).page).toBe(4);
    });
});
