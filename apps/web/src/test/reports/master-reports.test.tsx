// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildFGReportRequest } from "@/features/inventory/fg/use.fg";
import { buildRMReportRequest } from "@/features/inventory/rm/use.rm";
import { buildSupplierReportRequest } from "@/features/suppliers/use.supplier";
import { buildFragranceReportRequest } from "@/features/suppliers/fragrance/use.fragrance";
for (const [name, build] of [["FG", buildFGReportRequest], ["RM", buildRMReportRequest], ["Supplier", buildSupplierReportRequest], ["Fragrance", buildFragranceReportRequest]] as const) {
    describe(`${name} report snapshots`, () => {
        it("strips paging and old display columns while retaining filters and ordering", () => {
            const options = { scope: "SELECTED" as const, query: { page: 3, take: 10, search: "Example", trash: true, sortBy: "updated_at" as const, sortOrder: "asc" as const, visibleColumns: "name" }, selectedIds: ["second", "first", "second"], columnIds: ["select", "name", "actions"] };
            const snapshot = build(options);
            options.selectedIds.push("third"); options.columnIds.reverse();
            expect(snapshot).toEqual({ scope: "SELECTED", query: { search: "Example", trash: true, sortBy: "updated_at", sortOrder: "asc" }, columns: ["name"], selected_ids: ["second", "first"] });
            expect(build({ ...options, scope: "ALL" })).not.toHaveProperty("selected_ids");
        });
        it("keeps chosen column order and rejects empty selected reports", () => {
            expect(build({ scope: "ALL", query: {}, columnIds: ["name", "name"], selectedIds: [] }).columns).toEqual(["name"]);
            expect(() => build({ scope: "SELECTED", query: {}, columnIds: ["name"], selectedIds: [] })).toThrow();
            expect(() => build({ scope: "ALL", query: {}, columnIds: ["select", "actions"], selectedIds: [] })).toThrow();
        });
    });
}
it("keeps FG numeric/domain filters and RM supplier membership", () => {
    expect(buildFGReportRequest({ scope: "ALL", query: { category_slug: "category", size: 30, category_id: 2, unit_id: 3, size_id: 4, is_others: false, gender: "MEN" }, columnIds: ["size", "name"], selectedIds: [] }).query).toMatchObject({ category_slug: "category", size: 30, category_id: 2, unit_id: 3, size_id: 4, is_others: false, gender: "MEN" });
    expect(buildRMReportRequest({ scope: "SELECTED", query: { category_slug: "category", unit_slug: "gram", supplier_slug: "supplier", is_others: true }, columnIds: ["supplier", "name"], selectedIds: ["material"] }).query).toMatchObject({ category_slug: "category", unit_slug: "gram", supplier_slug: "supplier", is_others: true });
});
it("maps displayed FG and RM column IDs without printing actions or checkbox columns", () => {
    expect(buildFGReportRequest({ scope: "ALL", query: {}, columnIds: ["select", "unit", "distribution_percentage", "is_others", "name", "actions"], selectedIds: [] }).columns).toEqual(["uom", "distribution", "others", "name"]);
    expect(buildRMReportRequest({ scope: "ALL", query: {}, columnIds: ["suppliers", "z_value", "is_others", "name"], selectedIds: [] }).columns).toEqual(["supplier", "zValue", "others", "name"]);
});

import { type ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { FGExportButton } from "@/features/inventory/fg/components/fg-export-button";
import { FGPrintButton } from "@/features/inventory/fg/components/fg-print-button";
import { RMExportButton } from "@/features/inventory/rm/components/rm-export-button";
import { RMPrintButton } from "@/features/inventory/rm/components/rm-print-button";
import { SupplierExportButton } from "@/features/suppliers/components/supplier-export-button";
import { SupplierPrintButton } from "@/features/suppliers/components/supplier-print-button";
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const original = await importOriginal<typeof import("@tanstack/react-router")>();
    return { ...original, Link: ({ children }: { children: ReactNode }) => <span>{children}</span> };
});
afterEach(cleanup);
const idle = {
    context: undefined, data: undefined, error: null, failureCount: 0, failureReason: null, isError: false, isIdle: true,
    isPaused: false, isPending: false, isSuccess: false, reset: vi.fn(), status: "idle", submittedAt: 0, variables: undefined,
} as const;
for (const [name, Component] of [["FG", FGExportButton], ["RM", RMExportButton], ["Supplier", SupplierExportButton]] as const) {
    it(`${name} CSV picker retains chosen columns through the report callback`, async () => {
        const mutate = vi.fn(), onReport = vi.fn(async (_query: { search?: string; visibleColumns?: string }) => {});
        const exportCsv = { ...idle, mutate, mutateAsync: vi.fn(async () => new Blob()) };
        render(<Component exportCsv={exportCsv} queryParams={{ search: "Example" }} onReport={onReport} />);
        fireEvent.keyDown(screen.getByRole("button", { name: "Pilih kolom ekspor" }), { key: "ArrowDown" });
        const choices = await screen.findAllByRole("menuitemcheckbox");
        fireEvent.click(choices[0]); fireEvent.keyDown(choices[0], { key: "Escape" });
        fireEvent.click(screen.getByRole("button", { name: /CSV/ }));
        expect(onReport).toHaveBeenCalledOnce(); expect(mutate).not.toHaveBeenCalled();
        expect(onReport.mock.calls[0]?.[0]).toMatchObject({ search: "Example", visibleColumns: expect.any(String) });
    });
}
for (const [name, Component] of [["FG", FGPrintButton], ["RM", RMPrintButton], ["Supplier", SupplierPrintButton]] as const) {
    it(`${name} print picker routes to the report callback and shares pending protection`, () => {
        const mutate = vi.fn(), onReport = vi.fn(async (_query: { search?: string; visibleColumns?: string }) => {});
        const printAll = { ...idle, mutate, mutateAsync: vi.fn(async () => ({ columns: [], rows: [] })) };
        const props = { printAll, queryParams: { search: "Example" }, onReport, onPopupBlocked: vi.fn(), onNoData: vi.fn(), title: "Master" };
        const { rerender } = render(<Component {...props} />);
        fireEvent.click(screen.getByRole("button", { name: /Cetak PDF|Print PDF/ }));
        expect(onReport).toHaveBeenCalledWith({ search: "Example", visibleColumns: undefined }); expect(mutate).not.toHaveBeenCalled();
        rerender(<Component {...props} isReportPending />);
        fireEvent.click(screen.getByRole("button", { name: /Memuat/ }));
        expect(onReport).toHaveBeenCalledOnce();
    });
}

import { RMList } from "@/features/inventory/rm/components";
const rmPermissions = vi.hoisted(() => ({ write: false }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (permission: string) => permission === "inventory:rm:write" ? rmPermissions.write : true, hasAny: () => true, hasAll: () => true }) }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/components/ui/table/data", () => ({ DataTable: ({ onRowSelectionChange }: { onRowSelectionChange: (selection: Record<string, boolean>) => void }) => <button onClick={() => onRowSelectionChange({ material: true })}>Select material report</button> }));
vi.mock("@/features/inventory/rm/components/rm-toolbar", () => ({ RMToolbar: () => null }));
vi.mock("@/features/inventory/rm/components/rm-filter-dialog", () => ({ RMFilterDialog: () => null }));
vi.mock("@/features/inventory/rm/components/rm-sheet-sync-drawer", () => ({ RMSheetSyncDrawer: () => null }));
vi.mock("@/features/inventory/rm/components/rm-form-dialog", () => ({ CreateRMDialog: () => null, EditRMDialog: () => null }));
vi.mock("@/features/inventory/rm/components/form/create", () => ({ CreateRMBody: () => null }));
vi.mock("@/features/inventory/rm/components/form/edit", () => ({ EditRMBody: () => null }));
vi.mock("@/features/inventory/rm/sheet/use.sheet", () => ({ useRMSheetSync: () => ({ resyncOne: { mutate: vi.fn() }, disabled: false }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/rm-category/use.rm-category", () => ({ useRMCategorySelector: () => ({ options: [] }) }));
vi.mock("@/features/suppliers/use.supplier", async (importOriginal) => ({ ...await importOriginal<typeof import("@/features/suppliers/use.supplier")>(), useSupplierQuery: () => ({ data: [] }) }));
vi.mock("@/features/inventory/rm/use.rm", async (importOriginal) => ({
    ...await importOriginal<typeof import("@/features/inventory/rm/use.rm")>(),
    useActionRMReport: () => ({ exportCsv: vi.fn(), printPdf: vi.fn(), isPending: false }),
    useInventoryRMTableState: () => ({ queryParams: {}, search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc", onSort: vi.fn(), isTrashMode: false, toggleTrashMode: vi.fn(), resetFilters: vi.fn(), setPage: vi.fn(), setPageSize: vi.fn(), patch: vi.fn() }),
    useInventoryRMQuery: () => ({ data: [{ slug: "material", name: "Material" }], meta: { total: 1 }, isLoading: false, isFetching: false, refetch: vi.fn() }),
    useActionInventoryRM: () => ({ softDelete: { mutate: vi.fn() }, restore: { mutate: vi.fn() }, hardDelete: { mutate: vi.fn() }, clean: { mutate: vi.fn(), isPending: false }, exportCsv: {}, printAll: {}, bulkForecast: { mutate: vi.fn(), isPending: false } }),
}));
it.each([false, true])("RM selected reports remain available while write actions require permission (write=%s)", (write) => {
    rmPermissions.write = write;
    render(<RMList />);
    fireEvent.click(screen.getByRole("button", { name: "Select material report" }));
    expect(screen.getByRole("button", { name: "CSV Terpilih" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cetak / PDF Terpilih" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Batal pilih" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tandai Others" }) !== null).toBe(write);
    expect(screen.queryByRole("button", { name: "Batal Others" }) !== null).toBe(write);
});
