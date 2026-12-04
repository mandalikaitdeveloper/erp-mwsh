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
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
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
beforeEach(() => {
    HTMLElement.prototype.scrollIntoView ??= () => {};
    vi.stubGlobal("ResizeObserver", class {
        observe() {}
        unobserve() {}
        disconnect() {}
    });
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});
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
        expect(onReport).not.toHaveBeenCalled();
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
const rmPermissions = vi.hoisted(() => ({ write: false, delete: true }));
const rmView = vi.hoisted(() => ({ trash: false }));
const patchRMFilters = vi.hoisted(() => vi.fn());
const rmBulkOthers = vi.hoisted(() => vi.fn(async () => ({ affected: 1 })));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => {
            if (permission === "inventory:rm:write") return rmPermissions.write;
            if (permission === "inventory:rm:delete") return rmPermissions.delete;
            return true;
        },
        hasAny: () => true,
        hasAll: () => true,
    }),
}));
// BR14: the bulk Others action shows only while RM Issuance is on (FG Forecast inactive).
vi.mock("@/features/auth/use.auth", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/auth/use.auth")>()),
    useRmIssuanceEnabled: () => true,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/components/ui/table/data", () => ({
    DataTable: ({ tableId, enableMultiSelect, onRowSelectionChange, renderToolbar }: {
        tableId: string;
        enableMultiSelect: boolean;
        onRowSelectionChange?: (selection: Record<string, boolean>) => void;
        renderToolbar: (columnSettings: ReactNode) => ReactNode;
    }) => (
        <div data-testid="rm-data-table" data-table-id={tableId}>
            {renderToolbar(<button>Kolom</button>)}
            {enableMultiSelect && (
                <button onClick={() => onRowSelectionChange?.({ material: true })}>Select material report</button>
            )}
        </div>
    ),
}));
vi.mock("@/features/inventory/rm/components/rm-sheet-sync-drawer", () => ({ RMSheetSyncDrawer: () => null }));
vi.mock("@/features/inventory/rm/components/rm-form-dialog", () => ({ CreateRMDialog: () => null, EditRMDialog: () => null }));
vi.mock("@/features/inventory/rm/components/form/create", () => ({ CreateRMBody: () => null }));
vi.mock("@/features/inventory/rm/components/form/edit", () => ({ EditRMBody: () => null }));
vi.mock("@/features/inventory/rm/sheet/use.sheet", () => ({ useRMSheetSync: () => ({ resyncOne: { mutate: vi.fn() }, disabled: false }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/rm-category/use.rm-category", () => ({ useRMCategorySelector: () => ({ options: [{ value: "packaging", label: "Packaging" }] }) }));
vi.mock("@/features/suppliers/use.supplier-options", () => ({ useReadableSupplierOptions: () => ({ suppliers: [], isLoading: false, isError: false }) }));
vi.mock("@/features/inventory/rm/use.rm", async (importOriginal) => ({
    ...await importOriginal<typeof import("@/features/inventory/rm/use.rm")>(),
    useActionRMReport: () => ({ exportCsv: vi.fn(), printPdf: vi.fn(), isPending: false }),
    useInventoryRMTableState: () => ({ queryParams: rmView.trash ? { trash: true } : {}, search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc", onSort: vi.fn(), isTrashMode: rmView.trash, toggleTrashMode: vi.fn(), resetFilters: vi.fn(), setPage: vi.fn(), setPageSize: vi.fn(), patch: patchRMFilters }),
    useInventoryRMQuery: () => ({ data: [{ slug: "material", name: "Material", is_others: false }], meta: { total: 1 }, isLoading: false, isFetching: false, refetch: vi.fn() }),
    useActionInventoryRM: () => ({ softDelete: { mutate: vi.fn() }, restore: { mutate: vi.fn() }, hardDelete: { mutate: vi.fn() }, clean: { mutate: vi.fn(), isPending: false }, exportCsv: {}, printAll: {}, bulkForecast: { mutateAsync: rmBulkOthers, isPending: false } }),
}));

it.each([true, false])("RM Trash only offers cleanup when delete is permitted (delete=%s)", (canDelete) => {
    rmPermissions.write = true;
    rmPermissions.delete = canDelete;
    const { rerender } = render(<RMList />);
    fireEvent.click(screen.getByRole("button", { name: "Select material report" }));
    expect(screen.getByRole("button", { name: "CSV" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tambah Bahan Baku" })).toBeTruthy();
    expect(screen.getByTestId("rm-data-table").dataset.tableId).toBe("rm-table");

    rmView.trash = true;
    try {
        rerender(<RMList />);
        const toolbar = within(screen.getByRole("group", { name: "Toolbar Daftar Bahan Baku" }));
        expect(toolbar.queryAllByRole("button").map((button) => button.textContent?.trim())).toEqual(
            canDelete ? ["Kosongkan Sampah"] : [],
        );
        expect(screen.queryByRole("button", { name: "Select material report" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Tambah Bahan Baku" })).toBeNull();
        expect(screen.getByTestId("rm-data-table").dataset.tableId).toBe("rm-trash-table");
    } finally {
        rmView.trash = false;
        rmPermissions.delete = true;
    }
});
it("RM shows CSV and Print PDF as buttons and no Ekspor popover (AC9)", () => {
    rmPermissions.write = true;
    render(<RMList />);
    expect(screen.getByRole("button", { name: "CSV" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Print PDF" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Ekspor/ })).toBeNull();
});

it.each([false, true])("RM selected reports remain available while write actions require permission (write=%s)", (write) => {
    rmPermissions.write = write;
    render(<RMList />);
    fireEvent.click(screen.getByRole("button", { name: "Select material report" }));
    const selection = within(screen.getByRole("group", { name: "Aksi Baris Terpilih" }));
    expect(selection.getByRole("button", { name: "Batalkan Pilihan" })).toBeTruthy();
    expect(selection.queryByRole("button", { name: "Ubah Others" }) !== null).toBe(write);
    expect(selection.getByRole("button", { name: "CSV Terpilih" })).toBeTruthy();
    expect(selection.getByRole("button", { name: "Cetak / PDF Terpilih" })).toBeTruthy();
});

it("RM confirms an Others change for the selected material", async () => {
    rmPermissions.write = true;
    rmBulkOthers.mockClear();
    render(<RMList />);
    fireEvent.click(screen.getByRole("button", { name: "Select material report" }));
    fireEvent.click(screen.getByRole("button", { name: "Ubah Others" }));
    const dialog = within(screen.getByRole("dialog", { name: "Ubah Others" }));
    expect(dialog.getByText("Perubahan berlaku untuk 1 bahan baku terpilih di halaman ini.")).toBeTruthy();
    fireEvent.click(dialog.getByRole("combobox", { name: "Nilai Others" }));
    fireEvent.click(screen.getByRole("option", { name: /^Aktif$/ }));
    expect(rmBulkOthers).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(rmBulkOthers).toHaveBeenCalledExactlyOnceWith({ slugs: ["material"], is_others: true }));
});

it("RM applies a filter with a single navigation to page one", () => {
    patchRMFilters.mockClear();
    render(<RMList />);
    fireEvent.click(screen.getByRole("combobox", { name: "Kategori Bahan Baku" }));
    fireEvent.click(screen.getByRole("option", { name: "Packaging" }));
    expect(patchRMFilters).toHaveBeenCalledExactlyOnceWith({ category_slug: "packaging", page: 1 });
});
