/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type HeaderGroup } from "@tanstack/react-table";
import type { ResponseItemStockTabItemDTO } from "@erp/shared/warehouse/item-stock/tab/tab.schema";
import { getWarehouseItemStockTabColumns } from "@/features/warehouse/item-stock/tab/components/tab-columns";

vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink }));
afterEach(cleanup);

type Item = ResponseItemStockTabItemDTO;
// AC142 at one Warehouse: Good 7 (Dipesan 4, Tersedia 3), Reject 4 (Dipesan 3), Return 1 (Dipesan 0), Total 12.
const item: Item = {
    item_id: "item-1", sku: "GOR-30", name: "GORGEOUS 30ML", item_type: "FG", updated_at: new Date("2026-12-05T05:00:00Z"),
    good_qty: 7, good_reserved_qty: 4, good_available_qty: 3, hold_qty: 0, reject_qty: 4, reject_reserved_qty: 3,
    return_qty: 1, return_reserved_qty: 0, total_qty: 12,
};

function Table({ itemType, row = item }: { itemType: "FG" | "RM"; row?: Item }) {
    const columns: ColumnDef<Item>[] = getWarehouseItemStockTabColumns({
        itemType, locationSlug: "wh-1", canOpenCard: false, showHold: false, sortBy: "sku", sortOrder: "asc", onSort: vi.fn(),
    });
    const table = useReactTable({ data: [row], columns, getCoreRowModel: getCoreRowModel() });
    const headers = (group: HeaderGroup<Item>) => group.headers.map((header) => <th key={header.id} colSpan={header.colSpan}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</th>);
    return (
        <table>
            <thead>{table.getHeaderGroups().map((group) => <tr key={group.id}>{headers(group)}</tr>)}</thead>
            <tbody>{table.getRowModel().rows.map((tableRow) => <tr key={tableRow.id}>{tableRow.getVisibleCells().map((cell) => <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody>
        </table>
    );
}

describe("Detail Gudang tab Stok columns (S7e)", () => {
    it("shows the groups Gudang Reject and Gudang Return with Saldo and Dipesan for an FG item", () => {
        render(<Table itemType="FG" />);
        const names = screen.getAllByRole("columnheader").map((header) => header.textContent?.trim());
        expect(names).toEqual(expect.arrayContaining(["Good", "Gudang Reject", "Gudang Return"]));
        expect(names).not.toContain("Reject");
        const cells = within(screen.getAllByRole("row")[2]).getAllByRole("cell").map((cell) => cell.textContent?.trim());
        // SKU, Nama, Good (Saldo, Dipesan, Tersedia), Gudang Reject (Saldo, Dipesan), Gudang Return (Saldo, Dipesan), Total.
        expect(cells.slice(2)).toEqual(["7", "4", "3", "4", "3", "1", "0", "12"]);
    });
    it("shows 0 for the optional Return fields that are missing", () => {
        const { return_qty: _return, reject_reserved_qty: _reserved, return_reserved_qty: _returnReserved, ...plain } = item;
        render(<Table itemType="FG" row={plain} />);
        const cells = within(screen.getAllByRole("row")[2]).getAllByRole("cell").map((cell) => cell.textContent?.trim());
        expect(cells.slice(5, 9)).toEqual(["4", "0", "0", "0"]);
    });
    it("keeps the single Reject column for an RM item", () => {
        render(<Table itemType="RM" row={{ ...item, item_type: "RM" }} />);
        const names = screen.getAllByRole("columnheader").map((header) => header.textContent?.trim());
        expect(names).toContain("Reject");
        expect(names).not.toContain("Gudang Return");
    });
});
