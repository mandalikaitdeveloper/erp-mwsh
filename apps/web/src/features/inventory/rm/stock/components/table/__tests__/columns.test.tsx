import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { RMStockColumns } from "../columns";
import { ThemeProvider } from "@/components/providers/theme";

describe("RMStockColumns", () => {
    test("renders oversold badge when qty < 0", () => {
        const columns = RMStockColumns({ sortBy: "barcode", sortOrder: "desc", onSort: vi.fn(), onAdjust: vi.fn() });
        const locationCell = columns.find(c => c.id === "locations") as any;
        
        render(
            <ThemeProvider>
                {locationCell.cell({ row: { original: { locations: [{ location_id: "1", location_code: "L1", qty: -5 }] } } })}
            </ThemeProvider>
        );
        expect(screen.getByText("oversold")).toBeInTheDocument();
    });

    test("sort header calls onSort with correct key", () => {
        const onSort = vi.fn();
        const columns = RMStockColumns({ sortBy: "barcode", sortOrder: "desc", onSort, onAdjust: vi.fn() });
        const codeHeader = columns.find(c => c.id === "barcode") as any;
        
        render(<ThemeProvider>{codeHeader.header()}</ThemeProvider>);
        const btn = screen.getByText("BARCODE");
        btn.click();
        expect(onSort).toHaveBeenCalledWith("barcode");
    });
});
