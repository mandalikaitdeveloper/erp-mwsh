/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { TooltipProvider } from "@/components/ui/tooltip";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

vi.mock("@/components/auth/can", () => ({ Can: ({ children }: { children: ReactNode }) => <>{children}</> }));

import { getForecastOthersColumns } from "@/features/forecast/others/components/columns";

const row = {
    item_id: "55555555-5555-4555-8555-555555555555",
    sku: "OTH-001",
    name: "Others A",
    safety_stock_outlet: 50,
    safety_stock_warehouse: 160,
    monthly_data: [{ month: 3, year: 2026, status: "DRAFT", base_forecast: 500, final_forecast: 500, gross_forecast: 500, safety_addition: 210 }],
// reason: a partial fixture; the Others cells under test read only the fields above.
} as unknown as ResponseForecastDTO;

function columnById(id: string): ColumnDef<ResponseForecastDTO> {
    const columns = getForecastOthersColumns({ periods: [{ month: 3, year: 2026 }], salesHistoryView: 3, onEditBase: () => {}, onResetRow: () => {} });
    const found = columns.find((column) => column.id === id);
    if (!found) throw new Error(`column ${id} missing`);
    return found;
}

function renderCell(id: string) {
    const cell = columnById(id).cell;
    if (typeof cell !== "function") throw new Error("cell is not a renderer");
    // reason: a cell renderer reads only row.original in these columns.
    return render(<TooltipProvider>{cell({ row: { original: row } } as never)}</TooltipProvider>);
}

describe("Forecast Others column scope (AC10)", () => {
    test("the M1 cell shows no +Toko or +Gudang note even when the row has a safety addition", () => {
        const { container } = renderCell("forecast-values");
        expect(container.textContent).not.toContain("+Toko");
        expect(container.textContent).not.toContain("+Gudang");
    });

    test("the Total Demand hint reads Total Demand = Total Fc", () => {
        const header = columnById("total_demand").header;
        if (typeof header !== "function") throw new Error("header is not a renderer");
        // reason: the header renderer takes no props in this column.
        render(<TooltipProvider>{header({} as never)}</TooltipProvider>);
        fireEvent.focus(screen.getByRole("button", { name: /formula total demand/i }));
        expect(screen.getAllByText("Total Demand = Total Fc").length).toBeGreaterThan(0);
        expect(screen.queryByText(/Safety Stock FC/)).toBeNull();
    });
});
