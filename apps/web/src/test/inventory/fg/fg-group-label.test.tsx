/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { ResponseForecastGroupMembershipSchema } from "@erp/shared/forecast/settings/group.schema";
import { DataTable } from "@/components/ui/table/data";
import { FGColumns } from "@/features/inventory/fg/components/table/columns";
import type { ResponseFGDTO } from "@/features/inventory/fg/fg.schema";
import { fgGroupingFixture } from "./fg-grouping-fixture";

const unisexGroup = ResponseForecastGroupMembershipSchema.parse({
    id: "0f3f56dc-51ae-4d91-ae77-4419ffca2e94",
    name: "UNISEX PARFUME",
    role: "MAIN_BOTTLE",
});

function renderNameCell(row: ResponseFGDTO, showUngroupedLabel: boolean) {
    const columns = FGColumns({ onSort: vi.fn(), showUngroupedLabel }).filter(({ id }) => id === "name");
    return render(
        <DataTable
            columns={columns}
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

describe("FG name cell group label", () => {
    test("hides Belum Dikelompokkan outside Percentage with FG Forecast active", () => {
        renderNameCell(fgGroupingFixture(), false);

        expect(screen.getByText("Product")).toBeTruthy();
        expect(screen.queryByText("Belum Dikelompokkan")).toBeNull();
    });

    test("keeps the named group label outside Percentage", () => {
        renderNameCell({ ...fgGroupingFixture(), forecast_group: unisexGroup }, false);

        expect(screen.getByText("UNISEX PARFUME")).toBeTruthy();
    });

    test("shows Belum Dikelompokkan in Percentage with FG Forecast active", () => {
        renderNameCell(fgGroupingFixture(), true);

        expect(screen.getByText("Belum Dikelompokkan")).toBeTruthy();
    });
});
