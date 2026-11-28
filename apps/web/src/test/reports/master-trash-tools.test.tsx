/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { OutletList } from "@/features/outlet/components";
import { SupplierList } from "@/features/suppliers/components";
import { FragranceList } from "@/features/suppliers/fragrance/components";
import { WarehouseList } from "@/features/warehouse/components";

const view = vi.hoisted(() => ({ trash: false, isError: false, canDelete: true }));
const refetch = vi.hoisted(() => vi.fn());
const listQuery = () => ({ data: [], meta: { total: 0 }, isError: view.isError, refetch });
const tableState = () => ({
    queryParams: { trash: view.trash },
    isTrashMode: view.trash,
    search: "",
    onSort: vi.fn(),
});
const listActions = () => ({
    remove: { mutate: vi.fn() },
    restore: { mutate: vi.fn() },
    clean: { mutate: vi.fn(), isPending: false },
    exportCsv: { isPending: false },
    printAll: { isPending: false },
});
const report = () => ({ exportCsv: vi.fn(), printPdf: vi.fn(), isPending: false });
const sheetSync = () => ({ resyncOne: { mutate: vi.fn() }, disabled: false });

vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...await importOriginal<typeof import("@tanstack/react-router")>(),
    Link: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (permission: string) => !permission.endsWith(":delete") || view.canDelete;
    // Keys the lists check, plus warehouse:read for Tambah Outlet. `perms` keeps only the keys `has` grants.
    const keys = [
        "supplier:read", "supplier:create", "supplier:update", "supplier:delete", "supplier:restore",
        "supplier:fragrance:read", "supplier:fragrance:create", "supplier:fragrance:update",
        "supplier:fragrance:delete", "supplier:fragrance:restore",
        "outlet:read", "outlet:create", "outlet:update", "outlet:delete", "outlet:restore",
        "warehouse:read", "warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore",
    ];
    return {
        usePermissions: () => ({
            perms: keys.filter(has),
            isSuperAdmin: false,
            has,
            hasAny: (permissions: readonly string[]) => permissions.some(has),
            hasAll: (permissions: readonly string[]) => permissions.every(has),
        }),
    };
});
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/features/outlet/use.outlet", () => ({
    useOutletQuery: () => listQuery(),
    useOutletTableState: () => tableState(),
    useOutletActions: () => listActions(),
}));
vi.mock("@/features/warehouse/use.warehouse", () => ({
    useWarehouseQuery: () => listQuery(),
    useWarehouseTableState: () => tableState(),
    useWarehouseActions: () => listActions(),
}));
vi.mock("@/features/suppliers/use.supplier", () => ({
    useSupplierQuery: () => listQuery(),
    useSupplierTableState: () => tableState(),
    useSupplierActions: () => listActions(),
    useActionSupplierReport: () => report(),
}));
vi.mock("@/features/suppliers/fragrance/use.fragrance", () => ({
    useFragranceQuery: () => listQuery(),
    useFragranceTableState: () => tableState(),
    useFragranceActions: () => listActions(),
    useActionFragranceReport: () => report(),
}));
vi.mock("@/features/suppliers/sheet/use.sheet", () => ({ useSupplierSheetSync: () => sheetSync() }));
vi.mock("@/features/suppliers/fragrance/sheet/use.sheet", () => ({ useFragranceSheetSync: () => sheetSync() }));
vi.mock("@/features/suppliers/components/supplier-form-dialog", () => ({ SupplierFormDialog: () => null }));
vi.mock("@/features/suppliers/fragrance/components/fragrance-form-dialog", () => ({ FragranceFormDialog: () => null }));
vi.mock("@/features/suppliers/components/supplier-sheet-sync-drawer", () => ({ SupplierSheetSyncDrawer: () => null }));
vi.mock("@/features/suppliers/fragrance/components/fragrance-sheet-sync-drawer", () => ({ FragranceSheetSyncDrawer: () => null }));
vi.mock("@/features/outlet/components/outlet-form-dialog", () => ({ OutletFormDialog: () => null }));
vi.mock("@/features/warehouse/components/warehouse-form-dialog", () => ({ WarehouseFormDialog: () => null }));

beforeEach(() => {
    view.trash = false;
    view.isError = false;
    view.canDelete = true;
    refetch.mockClear();
    localStorage.clear();
    vi.stubGlobal("ResizeObserver", class {
        observe() {}
        unobserve() {}
        disconnect() {}
    });
});
afterEach(() => vi.unstubAllGlobals());

test.each([
    { name: "Supplier", List: SupplierList, tableId: "supplier-table", reports: true },
    { name: "Fragrance", List: FragranceList, tableId: "fragrance-table", reports: true },
    { name: "Outlet", List: OutletList, tableId: "outlet-table", reports: false },
])("$name keeps cleanup and error recovery in Trash", ({ name, List, tableId, reports }) => {
    if (tableId) localStorage.setItem(`${tableId}-visibility`, '{"actions":false}');
    const { rerender } = render(<List />);
    expect(screen.getByRole("button", { name: `Tambah ${name}` })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeTruthy();
    if (tableId) {
        expect(screen.getByRole("button", { name: "Kolom" })).toBeTruthy();
        expect(screen.queryByRole("columnheader", { name: "AKSI" })).toBeNull();
    }
    if (reports) {
        expect(screen.getByRole("button", { name: "Export CSV" })).toBeTruthy();
        expect(screen.getByRole("button", { name: /Print PDF|Cetak PDF/ })).toBeTruthy();
        expect(screen.getByRole("checkbox", { name: "Select all" })).toBeTruthy();
    }

    view.trash = true;
    rerender(<List />);
    expect(screen.getByRole("button", { name: "Lihat Aktif" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Kosongkan Sampah" }));
    const dialog = within(screen.getByRole("dialog", { name: /^Kosongkan Sampah/ }));
    expect(dialog.getByText(/di luar hasil filter/)).toBeTruthy();
    expect(dialog.getByRole("button", { name: "Kosongkan Sampah" })).toBeTruthy();
    if (name === "Outlet") expect(dialog.getByText(/riwayat penugasan lokasi stok/)).toBeTruthy();
    if (name === "Gudang") expect(dialog.getByText(/outlet atau dokumen QC/)).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Batal" }));
    expect(screen.queryAllByRole("button", { name: /Tambah|Refresh|Kolom|CSV|PDF|Sync Sheet/i })).toEqual([]);
    expect(screen.queryByRole("checkbox", { name: "Select all" })).toBeNull();
    expect(screen.queryByText("Import")).toBeNull();
    if (tableId) {
        expect(screen.getByRole("columnheader", { name: "AKSI" })).toBeTruthy();
        expect(localStorage.getItem(`${tableId}-visibility`)).toBe('{"actions":false}');
    }

    view.isError = true;
    rerender(<List />);
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(refetch).toHaveBeenCalledTimes(1);

    view.isError = false;
    view.canDelete = false;
    rerender(<List />);
    expect(screen.queryByRole("button", { name: "Kosongkan Sampah" })).toBeNull();
    expect(screen.getByRole("button", { name: "Lihat Aktif" })).toBeTruthy();

    view.trash = false;
    rerender(<List />);
    expect(screen.getByRole("button", { name: `Tambah ${name}` })).toBeTruthy();
    if (tableId) expect(screen.queryByRole("columnheader", { name: "AKSI" })).toBeNull();
});

// Gudang is a list report with view tabs Aktif | Sampah and one table toolbar (warehouse list layout plan, 2026-11-27).
test("Gudang keeps cleanup and error recovery in Sampah", () => {
    const { rerender } = render(<WarehouseList />);
    expect(screen.getByRole("button", { name: "Tambah Gudang" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Muat Ulang Gudang" })).toBeTruthy();

    view.trash = true;
    rerender(<WarehouseList />);
    expect(screen.getByRole("button", { name: "Sampah" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Kosongkan Sampah" }));
    const dialog = within(screen.getByRole("dialog", { name: /^Kosongkan Sampah/ }));
    expect(dialog.getByText(/di luar hasil filter/)).toBeTruthy();
    expect(dialog.getByText(/outlet atau dokumen QC/)).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Batal" }));
    expect(screen.queryAllByRole("button", { name: /Tambah|Muat Ulang Gudang|Kolom|CSV|PDF/i })).toEqual([]);

    view.isError = true;
    rerender(<WarehouseList />);
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang Daftar" }));
    expect(refetch).toHaveBeenCalledTimes(1);

    view.isError = false;
    view.canDelete = false;
    rerender(<WarehouseList />);
    expect(screen.queryByRole("button", { name: "Kosongkan Sampah" })).toBeNull();
    expect(screen.getByRole("button", { name: "Aktif" })).toBeTruthy();

    view.trash = false;
    rerender(<WarehouseList />);
    expect(screen.getByRole("button", { name: "Tambah Gudang" })).toBeTruthy();
});
