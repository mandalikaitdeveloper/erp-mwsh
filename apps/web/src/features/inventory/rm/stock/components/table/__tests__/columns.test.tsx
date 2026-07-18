// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { RMStockColumns } from "../columns";
import { RootProvider } from "@/components/providers";

describe("RMStockColumns", () => {
    test("renders oversold badge when qty < 0", () => {
        const columns = RMStockColumns({ sortBy: "barcode", sortOrder: "desc", onSort: vi.fn(), onAdjust: vi.fn() });
        const locationCell = columns.find(c => c.id === "locations") as any;
        
        render(
            <RootProvider>
                {locationCell.cell({ row: { original: { locations: [{ location_code: "L1", location_name: "Loc 1", qty: -5 }] } } })}
            </RootProvider>
        );
        expect(screen.getByText("oversold")).toBeTruthy();
    });

    test("sort header calls onSort with correct key", () => {
        const onSort = vi.fn();
        const columns = RMStockColumns({ sortBy: "barcode", sortOrder: "desc", onSort, onAdjust: vi.fn() });
        const codeHeader = columns.find(c => c.id === "barcode") as any;
        
        render(<RootProvider>{codeHeader.header()}</RootProvider>);
        const btn = screen.getByText("BARCODE");
        btn.click();
        expect(onSort).toHaveBeenCalledWith("barcode");
    });
});
