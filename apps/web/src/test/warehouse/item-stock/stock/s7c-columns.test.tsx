/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { getStockDaftarColumns } from "@/features/warehouse/item-stock/stock/components/stock-columns";
import { getWarehouseItemStockTabColumns } from "@/features/warehouse/item-stock/tab/components/tab-columns";

describe("GOOD reservation columns", () => {
    it("shows balance, reserved and available in both stock tables", () => {
        const daftar = getStockDaftarColumns({ type: "fg", locations: [], sort: { sortBy: "sku", sortOrder: "asc" }, onSort: vi.fn() });
        const tab = getWarehouseItemStockTabColumns({ itemType: "FG", locationSlug: "gfg-sby", canOpenCard: false, showHold: false, sortBy: "sku", sortOrder: "asc", onSort: vi.fn() });
        for (const columns of [daftar, tab]) {
            const good = columns.find((column) => column.id === "good");
            expect(good && "columns" in good && good.columns?.map((column) => column.id)).toEqual(["good_qty", "good_reserved_qty", "good_available_qty"]);
        }
    });
});
