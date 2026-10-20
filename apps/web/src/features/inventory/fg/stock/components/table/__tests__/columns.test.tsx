// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { FGStockColumns } from "../columns";
import { RootProvider } from "@/components/providers";

describe("FGStockColumns", () => {
    test("renders oversold badge when qty < 0", () => {
        const columns = FGStockColumns({ sortBy: "code", sortOrder: "desc", onSort: vi.fn(), onAdjust: vi.fn(), locationKeys: [["L1", "Loc 1"]] });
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
        const columns = FGStockColumns({ sortBy: "code", sortOrder: "desc", onSort, onAdjust: vi.fn(), locationKeys: [] });
        const nameHeader = columns.find(c => c.id === "name") as any;
        
        render(<RootProvider>{nameHeader.header()}</RootProvider>);
        const btn = screen.getByText("NAMA");
        btn.click();
        expect(onSort).toHaveBeenCalledWith("name");
    });

    test("groups the condition balances under KONDISI and has no TERSEDIA column", () => {
        const columns = FGStockColumns({ sortBy: "code", sortOrder: "desc", onSort: vi.fn(), onAdjust: vi.fn(), locationKeys: [] });
        const group = columns.find((c) => c.id === "stock_condition");
        expect(group?.header).toBe("KONDISI");
        expect((group && "columns" in group ? group.columns : [])?.map((c) => c.id)).toEqual(["good_qty", "reject_qty"]);
        expect(columns.some((c) => c.id === "available_qty")).toBe(false);
    });
});
