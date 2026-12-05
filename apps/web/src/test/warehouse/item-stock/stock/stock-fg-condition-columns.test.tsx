/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { getStockDaftarColumns } from "@/features/warehouse/item-stock/stock/components/stock-columns";

vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink }));
afterEach(cleanup);
const sort = { sortBy: "sku", sortOrder: "asc" } as const;
const base = { hold_qty: 0, total_qty: 0, good_qty: 0, balances: [] };
// Distinct numbers per field: a cell that reads the wrong field shows the wrong number.
const full: ResponseItemStockItemDTO = { ...base, item_id: "item-1", sku: "GOR-30", name: "GORGEOUS 30ML", reject_qty: 4, reject_reserved_qty: 3, return_qty: 9, return_reserved_qty: 2 };
const sparse: ResponseItemStockItemDTO = { ...base, item_id: "item-2", sku: "GOR-50", name: "GORGEOUS 50ML", reject_qty: 6 };

/** Renders the real header groups and the cells of the first row through TanStack Table. */
function Grid({ columns, rows }: { columns: ColumnDef<ResponseItemStockItemDTO>[]; rows: ResponseItemStockItemDTO[] }) {
    const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel(), getRowId: (row) => row.item_id });
    return (
        <div>
            {table.getHeaderGroups().map((group, level) => (
                <div key={group.id} data-testid={`header-${level}`}>
                    {group.headers.filter((header) => !header.isPlaceholder).map((header) => <span key={header.id} data-header={header.column.id} data-span={header.colSpan}>{flexRender(header.column.columnDef.header, header.getContext())}</span>)}
                </div>
            ))}
            {table.getRowModel().rows.map((row) => (
                <div key={row.id} data-testid={`row-${row.id}`}>
                    {row.getVisibleCells().map((cell) => <span key={cell.id} data-cell={cell.column.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</span>)}
                </div>
            ))}
        </div>
    );
}
const cellText = (rowId: string, column: string) => within(screen.getByTestId(`row-${rowId}`)).getByText((_, node) => node?.getAttribute("data-cell") === column).textContent;

describe("FG Daftar columns: Gudang Reject and Gudang Return groups (AC124, AC142)", () => {
    it("shows both groups with Saldo and Dipesan under each", () => {
        render(<Grid columns={getStockDaftarColumns({ type: "fg", locations: [], sort, onSort: vi.fn() })} rows={[full]} />);
        const groups = Array.from(document.querySelectorAll("[data-testid=header-0] [data-header]")).map((node) => [node.textContent, node.getAttribute("data-span")]);
        expect(groups).toContainEqual(["Gudang Reject", "2"]);
        expect(groups).toContainEqual(["Gudang Return", "2"]);
        const leaves = Array.from(document.querySelectorAll("[data-testid=header-1] [data-header]")).map((node) => [node.getAttribute("data-header"), node.textContent]);
        expect(leaves).toEqual(expect.arrayContaining([["reject_qty", "Saldo"], ["reject_reserved_qty", "Dipesan"], ["return_qty", "Saldo"], ["return_reserved_qty", "Dipesan"]]));
    });

    it("reads each of the four cells from its own field", () => {
        render(<Grid columns={getStockDaftarColumns({ type: "fg", locations: [], sort, onSort: vi.fn() })} rows={[full]} />);
        expect(cellText("item-1", "reject_qty")).toBe("4");
        expect(cellText("item-1", "reject_reserved_qty")).toBe("3");
        expect(cellText("item-1", "return_qty")).toBe("9");
        expect(cellText("item-1", "return_reserved_qty")).toBe("2");
    });

    it("shows 0 for an optional value the server did not send", () => {
        render(<Grid columns={getStockDaftarColumns({ type: "fg", locations: [], sort, onSort: vi.fn() })} rows={[sparse]} />);
        expect(cellText("item-2", "reject_qty")).toBe("6");
        expect(cellText("item-2", "reject_reserved_qty")).toBe("0");
        expect(cellText("item-2", "return_qty")).toBe("0");
        expect(cellText("item-2", "return_reserved_qty")).toBe("0");
    });

    it("keeps a single Reject column and no Return column for RM", () => {
        const ids = getStockDaftarColumns({ type: "rm", locations: [], sort, onSort: vi.fn() }).map((column) => column.id);
        expect(ids).toContain("reject_qty");
        expect(ids).not.toContain("return");
    });
});
