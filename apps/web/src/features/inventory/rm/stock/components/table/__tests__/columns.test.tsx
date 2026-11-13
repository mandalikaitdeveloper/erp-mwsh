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

    test("groups the condition balances under KONDISI and has no TERSEDIA column", () => {
        const columns = RMStockColumns({ sortBy: "barcode", sortOrder: "desc", onSort: vi.fn(), onAdjust: vi.fn(), locationKeys: [] });
        const group = columns.find((c) => c.id === "stock_condition");
        expect(group?.header).toBe("KONDISI");
        expect((group && "columns" in group ? group.columns : [])?.map((c) => c.id)).toEqual(["good_qty", "hold_qty", "reject_qty"]);
        expect(columns.some((c) => c.id === "available_qty")).toBe(false);
    });

    test("rm-stock BR8: TOTAL shows \"Belum SO bulan ini\" with the last balance when the month has no row", () => {
        const columns = RMStockColumns({ sortBy: "barcode", sortOrder: "desc", onSort: vi.fn(), onAdjust: vi.fn(), locationKeys: [] });
        const totalCell = columns.find((c) => c.id === "total") as any;
        const { rerender } = render(
            <RootProvider>{totalCell.cell({ row: { original: { total: 0, physical_qty: 0, last_balance: { period_month: "2026-10", physical_qty: 3119.5 } } } })}</RootProvider>,
        );
        expect(screen.getByText("Belum SO bulan ini")).toBeTruthy();
        expect(screen.getByText("Saldo terakhir Okt 2026: 3.119,5")).toBeTruthy();

        rerender(<RootProvider>{totalCell.cell({ row: { original: { total: 12, physical_qty: 12, last_balance: null } } })}</RootProvider>);
        expect(screen.queryByText("Belum SO bulan ini")).toBeNull();
        expect(screen.getByText("12")).toBeTruthy();
    });
});
