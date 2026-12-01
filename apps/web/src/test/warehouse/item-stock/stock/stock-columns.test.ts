import { describe, expect, it, vi } from "vitest";
import { getStockDaftarColumns, getStockRingkasanColumns } from "@/features/warehouse/item-stock/stock/components/stock-columns";
import { getWarehouseItemStockTabColumns } from "@/features/warehouse/item-stock/tab/components/tab-columns";

const sort = { sortBy: "sku", sortOrder: "asc" } as const;

describe("item stock columns: the SKU is the identifier (DS-G02)", () => {
    it("Daftar leads with the SKU and the user cannot hide it", () => {
        const columns = getStockDaftarColumns({ type: "fg", locations: [], sort, onSort: vi.fn() });

        expect(columns[0]?.id).toBe("sku");
        expect(columns[0]?.enableHiding).toBe(false);
    });

    it("Ringkasan leads with the SKU and the user cannot hide it", () => {
        const columns = getStockRingkasanColumns({ type: "rm", sort, onSort: vi.fn() });

        expect(columns[0]?.id).toBe("sku");
        expect(columns[0]?.enableHiding).toBe(false);
    });

    it("the tab Stok of Detail Gudang leads with the SKU and the user cannot hide it", () => {
        const columns = getWarehouseItemStockTabColumns({
            itemType: "FG",
            locationSlug: "gfg-sby",
            canOpenCard: true,
            showHold: false,
            sortBy: "sku",
            sortOrder: "asc",
            onSort: vi.fn(),
        });

        expect(columns[0]?.id).toBe("sku");
        expect(columns[0]?.enableHiding).toBe(false);
    });
});
