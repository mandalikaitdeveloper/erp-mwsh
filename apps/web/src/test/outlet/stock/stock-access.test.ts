import { expect, it } from "vitest";
import { shouldFetchOutletStock } from "@/features/outlet/stock/stock-access";

it("follows the permission × trash matrix of spec §6.3", () => {
    const deleted = new Date("2026-10-01T00:00:00.000Z");
    expect(shouldFetchOutletStock({ canInfo: false, canStock: false, deletedAt: undefined })).toBe(false);
    expect(shouldFetchOutletStock({ canInfo: true, canStock: false, deletedAt: null })).toBe(false);
    expect(shouldFetchOutletStock({ canInfo: false, canStock: true, deletedAt: undefined })).toBe(true);
    expect(shouldFetchOutletStock({ canInfo: true, canStock: true, deletedAt: undefined })).toBe(false);
    expect(shouldFetchOutletStock({ canInfo: true, canStock: true, deletedAt: null })).toBe(true);
    expect(shouldFetchOutletStock({ canInfo: true, canStock: true, deletedAt: deleted })).toBe(false);
});
