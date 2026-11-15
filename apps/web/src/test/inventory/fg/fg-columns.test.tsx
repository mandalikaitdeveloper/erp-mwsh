/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { afterEach, describe, expect, test, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { FGColumns } from "@/features/inventory/fg/components/table/columns";
import type { ResponseFGDTO } from "@/features/inventory/fg/fg.schema";
import { fgGroupingFixture } from "./fg-grouping-fixture";

afterEach(cleanup);

function Cells({ rows, columnIds }: { rows: ResponseFGDTO[]; columnIds?: string[] }) {
    const columns = FGColumns({ onSort: vi.fn() }).filter((column) => !columnIds || columnIds.includes(String(column.id)));
    const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel() });
    return (
        <TooltipProvider>
            <div>
                {table.getHeaderGroups().map((group) => group.headers.map((header) => (
                    <div key={header.id} data-testid={`head-${header.column.id}`}>{flexRender(header.column.columnDef.header, header.getContext())}</div>
                )))}
                {table.getRowModel().rows.map((row) => row.getVisibleCells().map((cell) => (
                    <div key={cell.id} data-testid={`cell-${cell.column.id}`}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</div>
                )))}
            </div>
        </TooltipProvider>
    );
}

describe("FG list columns (IM1b, IM19, ui.md Wording)", () => {
    test("the identity column is SKU: id, header, sort key, and value", () => {
        const columns = FGColumns({ onSort: vi.fn() });
        const sku = columns[0];
        expect(sku.id).toBe("sku");
        expect(sku.meta).toMatchObject({ label: "SKU" });
        expect(sku.enableHiding).toBe(false);

        render(<Cells rows={[fgGroupingFixture()]} columnIds={["sku"]} />);
        expect(screen.getByTestId("head-sku").textContent).toBe("SKU");
        expect(screen.getByTestId("cell-sku").textContent).toBe("FG-A");
    });

    test("no column is labeled Kode", () => {
        const labels = FGColumns({ onSort: vi.fn() }).map((column) => (column.meta as { label?: string } | undefined)?.label);
        expect(labels).not.toContain("Kode");
    });

    test("role badge reads FG for a FG-only item and FG + RM for a dual-role item", () => {
        render(<Cells rows={[fgGroupingFixture(), { ...fgGroupingFixture(), slug: "fg-b", roles: ["FG", "RM"] }]} columnIds={["roles"]} />);
        expect(screen.getByTestId("head-roles").textContent).toBe("Peran");
        expect(screen.getAllByTestId("cell-roles").map((cell) => cell.textContent)).toEqual(["FG", "FG + RM"]);
    });

    test.each([
        ["ACTIVE", "Aktif"],
        ["NEW_LAUNCHING", "New Launching"],
        ["DISCONTINUE", "Discontinue"],
    ] as const)("status %s shows %s", (status, label) => {
        render(<Cells rows={[{ ...fgGroupingFixture(), status }]} columnIds={["status"]} />);
        expect(screen.getByTestId("cell-status").textContent).toBe(label);
    });
});
