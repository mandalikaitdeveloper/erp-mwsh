/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { recipeColumns } from "@/features/forecast/recipe/components/table/columns";
import { recipeBomColumns } from "@/features/forecast/recipe/components/recipe-bom-columns";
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

describe("AC13 T4: recipeBomColumns safety caption", () => {
    function renderSafetyCell(calculation: NonNullable<ResponseFGRecipeDTO["calculation"]>) {
        const column = recipeBomColumns({ start_month: 11, start_year: 2026, horizon: 4 }).find((item) => item.id === "bom-safety-stock");
        const cell = column?.cell as ((context: never) => ReactNode) | undefined;
        render(<div>{cell?.({ row: { original: { ...BASE, calculation } } } as never)}</div>);
    }
    const month = { month: 11, year: 2026, amount: { available: true as const, value: 220 } };
    const calculation = {
        period: { start_month: 11, start_year: 2026, horizon: 4 }, eligible: true,
        history: [month, month, month, month], forecast: [month],
        safety_stock: { available: true as const, value: 80 }, ingredients: [],
    };

    it("wraps the FORECAST caption and states the Model case and FG Others", () => {
        renderSafetyCell({ ...calculation, safety_source: "FORECAST" });
        const caption = screen.getByText("= Safety Stock FC, atau bagian safety M1 bila FG Model di bulan pertama run. FG Others 0");
        expect(caption.className).toContain("whitespace-normal");
        expect(caption.className).not.toContain("whitespace-nowrap");
        expect(screen.queryByText("= Safety Stock FC (Forecast FG)")).toBeNull();
    });
    it("keeps the AVG_SALES caption", () => {
        renderSafetyCell({ ...calculation, safety_source: "AVG_SALES", safety_window_months: 4 });
        expect(screen.getByText("= rata-rata Sales 4 bln × %Safety FG")).toBeTruthy();
    });
});
