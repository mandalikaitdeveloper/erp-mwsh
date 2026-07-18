// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { FGStockColumns } from "../columns";
import { RootProvider } from "@/components/providers";
// We need a test harness for columns, typically we render a simple table

describe("FGStockColumns", () => {
    test("renders oversold badge when qty < 0", () => {
        const columns = FGStockColumns({ sortBy: "code", sortOrder: "desc", onSort: vi.fn(), onAdjust: vi.fn() });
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
        const columns = FGStockColumns({ sortBy: "code", sortOrder: "desc", onSort, onAdjust: vi.fn() });
        const codeHeader = columns.find(c => c.id === "code") as any;
        
        render(<RootProvider>{codeHeader.header()}</RootProvider>);
        // SortableHeader usually renders a button with the label
        const btn = screen.getByText("FG CODE");
        btn.click();
        expect(onSort).toHaveBeenCalledWith("code");
    });
});
