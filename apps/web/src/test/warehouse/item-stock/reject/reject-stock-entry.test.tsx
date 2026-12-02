/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { getStockDaftarColumns } from "@/features/warehouse/item-stock/stock/components/stock-columns";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";

const row = { item_id: "item-1", sku: "SKU", name: "Item", balances: [], good_qty: 1, reject_qty: 0, hold_qty: 0, total_qty: 1 };
function Actions({ adjust, reject, type = "fg" }: { adjust?: () => void; reject?: () => void; type?: "fg" | "rm" }) {
    const columns = getStockDaftarColumns({ type, locations: [], sort: { sortBy: "sku", sortOrder: "asc" }, onSort: vi.fn(), onAdjust: adjust, onReject: reject });
    const table = useReactTable({ data: [row], columns, getCoreRowModel: getCoreRowModel() });
    const cell = table.getRowModel().rows[0].getVisibleCells().find((item) => item.column.id === "actions");
    return cell ? flexRender(cell.column.columnDef.cell, cell.getContext()) : null;
}
describe("stock reject entry", () => {
    it("shows a menu with both actions", async () => {
        const reject = vi.fn();
        render(<Actions adjust={vi.fn()} reject={reject} />);
        fireEvent.keyDown(screen.getByRole("button", { name: "Pilih aksi" }), { key: "Enter" });
        expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Adjust Stok", "Reject Stok"]);
        fireEvent.click(screen.getByRole("menuitem", { name: "Reject Stok" }));
        await waitFor(() => expect(reject).toHaveBeenCalledOnce());
    });
    it("shows a direct action for one permission and none for RM reject", () => {
        const view = render(<Actions reject={vi.fn()} />);
        expect(screen.getByRole("button", { name: "Reject Stok" })).toBeTruthy();
        view.rerender(<Actions reject={vi.fn()} type="rm" />);
        expect(screen.queryByRole("button", { name: "Reject Stok" })).toBeNull();
    });
});
