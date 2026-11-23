/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { recipeColumns } from "@/features/forecast/recipe/components/table/columns";
import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

function TestTable({ data }: { data: ResponseFGRecipeDTO[] }) {
    const table = useReactTable({ data, columns: recipeColumns, getCoreRowModel: getCoreRowModel() });
    return (
        <table>
            <tbody>
                {table.getRowModel().rows.map((row) => (
                    <tr key={row.id}>
                        {row.getVisibleCells().map((cell) => (
                            <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

const BASE: ResponseFGRecipeDTO = {
    fg_slug: "fg-a", fg_code: "FG-A", fg_name: "FG A", fg_unit: "PCS",
    description: null, items: [], item_count: 0, updated_by: null,
    updated_at: new Date("2026-08-01"),
};

describe("recipeColumns", () => {
    it("renders 'Belum Ada Resep' badge when item_count is 0", () => {
        render(<TestTable data={[BASE]} />);
        expect(screen.getByText("Belum Ada Resep")).toBeDefined();
    });

    it("shows the Discontinue badge in the Nama FG cell only for a DISCONTINUE row", () => {
        render(<TestTable data={[
            { ...BASE, fg_slug: "a", fg_name: "FG Mati", fg_status: "DISCONTINUE" },
            { ...BASE, fg_slug: "b", fg_name: "FG Aktif", fg_status: "ACTIVE" },
            { ...BASE, fg_slug: "c", fg_name: "FG Tanpa Status" },
        ]} />);
        const badges = screen.getAllByText("Discontinue");
        expect(badges).toHaveLength(1);
        expect(badges[0]?.closest("td")?.textContent).toContain("FG Mati");
        expect(badges[0]?.className).toContain("text-destructive");
    });

    it("renders item count badge when item_count > 0", () => {
        render(<TestTable data={[{ ...BASE, item_count: 3 }]} />);
        expect(screen.getByText("3 Baris Bahan")).toBeDefined();
    });
});
