/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { DataTable } from "@/components/ui/table/data";
import { FGColumns } from "@/features/inventory/fg/components/table/columns";
import type { ResponseFGDTO } from "@/features/inventory/fg/fg.schema";
import { fgGroupingFixture } from "./fg-grouping-fixture";

function renderColumns(row: ResponseFGDTO) {
    return render(
        <DataTable
            columns={FGColumns({ onSort: vi.fn() })}
            data={[row]}
            page={1}
            pageSize={25}
            total={1}
            onPageChange={vi.fn()}
            onPageSizeChange={vi.fn()}
            renderToolbar={() => null}
            virtualize={false}
        />,
    );
}

// S8 BR13, AC19: the old FG list has no Forecast Group chip and no forecast parameter column.
describe("FG list columns without forecast fields", () => {
    test("the name cell shows the name and category and no group chip", () => {
        renderColumns(fgGroupingFixture());

        expect(screen.getByText("Product")).toBeTruthy();
        expect(screen.queryByText("Belum Dikelompokkan")).toBeNull();
    });

    test("no column carries a forecast parameter", () => {
        const ids = FGColumns({ onSort: vi.fn() }).map((column) => column.id);

        for (const removed of ["safety_percentage", "distribution_percentage", "z_value", "lead_time"]) {
            expect(ids).not.toContain(removed);
        }
    });
});
