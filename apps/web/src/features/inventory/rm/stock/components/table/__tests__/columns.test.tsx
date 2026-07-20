// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { RMStockColumns } from "../columns";
import { RootProvider } from "@/components/providers";

describe("RMStockColumns", () => {
    test("renders oversold badge when qty < 0", () => {
        const columns = RMStockColumns({ sortBy: "barcode", sortOrder: "desc", onSort: vi.fn(), onAdjust: vi.fn(), locationKeys: [["L1", "Loc 1"]] });
        const locCell = columns.find(c => c.id === "loc-L1") as any;
        
        render(
            <RootProvider>
                {locCell.cell({ row: { original: { locations: [{ location_code: "L1", location_name: "Loc 1", qty: -5 }] } } })}
            </RootProvider>
        );
        expect(screen.getByText("oversold")).toBeTruthy();
    });

    test("sort header calls onSort with correct key", () => {
        const onSort = vi.fn();
        const columns = RMStockColumns({ sortBy: "barcode", sortOrder: "desc", onSort, onAdjust: vi.fn(), locationKeys: [] });
        const nameHeader = columns.find(c => c.id === "name") as any;
        
        render(<RootProvider>{nameHeader.header()}</RootProvider>);
        const btn = screen.getByText("NAMA");
        btn.click();
        expect(onSort).toHaveBeenCalledWith("name");
    });
});
