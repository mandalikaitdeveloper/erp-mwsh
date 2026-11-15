/** @vitest-environment jsdom */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DataTable } from "@/components/ui/table/data";
import { RMColumns } from "@/features/inventory/rm/components/table/columns";
import { ResponseRMSchema } from "@erp/shared/inventory/rm/rm.schema";

const row = (overrides: Record<string, unknown> = {}) => ResponseRMSchema.parse({
    slug: "rm-1", sku: "RM-001", name: "Bahan Uji", status: "ACTIVE", roles: ["RM"], min_stock: null, unit: "PCS",
    raw_mat_category: null, updated_by: null, created_at: new Date("2026-11-01"), updated_at: null, deleted_at: null,
    is_others: false, z_value: null, ...overrides,
});

function renderTable(data = [row()], onSort = vi.fn()) {
    render(<DataTable columns={RMColumns({ onSort })} data={data} page={1} pageSize={25} total={data.length}
        onPageChange={vi.fn()} onPageSizeChange={vi.fn()} renderToolbar={() => null} virtualize={false} />);
    return { onSort };
}

describe("RM list columns (IM1b, IM2, IM3)", () => {
    beforeEach(() => {
        vi.stubGlobal("ResizeObserver", class {
            observe() {}
            unobserve() {}
            disconnect() {}
        });
    });
    afterEach(() => vi.unstubAllGlobals());

    test("the identity column is SKU, sorts by sku, and shows the item sku", () => {
        const { onSort } = renderTable();
        expect(screen.queryByText("BARCODE")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: /SKU/ }));
        expect(onSort).toHaveBeenCalledWith("sku");
        expect(screen.getByText("RM-001")).toBeTruthy();
    });

    test("shows the role badge and the status label", () => {
        renderTable([row({ roles: ["FG", "RM"], status: "NEW_LAUNCHING" })]);
        const cells = within(screen.getAllByRole("row")[1]);
        expect(cells.getByText("FG + RM")).toBeTruthy();
        expect(cells.getByText("New Launching")).toBeTruthy();
    });

    test("an RM-only item shows the RM badge and the Aktif status", () => {
        renderTable();
        const cells = within(screen.getAllByRole("row")[1]);
        expect(cells.getByText("RM")).toBeTruthy();
        expect(cells.getByText("Aktif")).toBeTruthy();
    });
});
