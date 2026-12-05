/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { getStockDaftarColumns } from "@/features/warehouse/item-stock/stock/components/stock-columns";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";

const row = { item_id: "item-1", sku: "SKU", name: "Item", balances: [], good_qty: 1, reject_qty: 0, hold_qty: 0, total_qty: 1 };
function Actions({ adjust, change, type = "fg" }: { adjust?: () => void; change?: () => void; type?: "fg" | "rm" }) {
    const columns = getStockDaftarColumns({ type, locations: [], sort: { sortBy: "sku", sortOrder: "asc" }, onSort: vi.fn(), onAdjust: adjust, onChangeCondition: change });
    const table = useReactTable({ data: [row], columns, getCoreRowModel: getCoreRowModel() });
    const cell = table.getRowModel().rows[0].getVisibleCells().find((item) => item.column.id === "actions");
    return cell ? flexRender(cell.column.columnDef.cell, cell.getContext()) : null;
}
describe("stock condition entry", () => {
    it("shows a menu with both actions", async () => {
        const change = vi.fn();
        render(<Actions adjust={vi.fn()} change={change} />);
        fireEvent.keyDown(screen.getByRole("button", { name: "Pilih aksi" }), { key: "Enter" });
        expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Adjust Stok", "Ubah Kondisi"]);
        fireEvent.click(screen.getByRole("menuitem", { name: "Ubah Kondisi" }));
        await waitFor(() => expect(change).toHaveBeenCalledOnce());
    });
    it("shows a direct action for one permission and none for RM", () => {
        const view = render(<Actions change={vi.fn()} />);
        expect(screen.getByRole("button", { name: "Ubah Kondisi" })).toBeTruthy();
        view.rerender(<Actions change={vi.fn()} type="rm" />);
        expect(screen.queryByRole("button", { name: "Ubah Kondisi" })).toBeNull();
    });
});
