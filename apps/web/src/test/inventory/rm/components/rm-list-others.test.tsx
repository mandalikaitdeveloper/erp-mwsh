// @vitest-environment jsdom
// AC42 (BR14): with FG Forecast active (RM Issuance off) the RM list selection bar hides the bulk
// "Others" action. The Others column stays in both modes.
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { RMColumns } from "@/features/inventory/rm/components/table/columns";
import { RMList } from "@/features/inventory/rm/components";

const issuance = vi.hoisted(() => ({ enabled: true }));
vi.mock("@/features/auth/use.auth", () => ({ useRmIssuanceEnabled: () => issuance.enabled }));
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const original = await importOriginal<typeof import("@tanstack/react-router")>();
    return { ...original, Link: ({ children }: { children: ReactNode }) => <span>{children}</span> };
});
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/components/ui/table/data", () => ({
    DataTable: ({ enableMultiSelect, onRowSelectionChange, renderToolbar }: {
        enableMultiSelect: boolean;
        onRowSelectionChange?: (selection: Record<string, boolean>) => void;
        renderToolbar: (columnSettings: ReactNode) => ReactNode;
    }) => (
        <div>
            {renderToolbar(<button>Kolom</button>)}
            {enableMultiSelect && (
                <button onClick={() => onRowSelectionChange?.({ "oth-tape": true, "oth-box": true })}>Select two materials</button>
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
vi.mock("@/features/master/rm-category/use.rm-category", () => ({ useRMCategorySelector: () => ({ options: [] }) }));
vi.mock("@/features/suppliers/use.supplier-options", () => ({ useReadableSupplierOptions: () => ({ suppliers: [], isLoading: false, isError: false }) }));
vi.mock("@/features/inventory/rm/use.rm", async (importOriginal) => ({
    ...await importOriginal<typeof import("@/features/inventory/rm/use.rm")>(),
    useActionRMReport: () => ({ exportCsv: vi.fn(), printPdf: vi.fn(), isPending: false }),
    useInventoryRMTableState: () => ({ queryParams: {}, search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc", onSort: vi.fn(), isTrashMode: false, toggleTrashMode: vi.fn(), resetFilters: vi.fn(), setPage: vi.fn(), setPageSize: vi.fn(), patch: vi.fn() }),
    useInventoryRMQuery: () => ({
        data: [
            { slug: "oth-tape", name: "OTH-TAPE", is_others: true },
            { slug: "oth-box", name: "OTH-BOX", is_others: false },
        ],
        meta: { total: 2 }, isLoading: false, isFetching: false, refetch: vi.fn(),
    }),
    useActionInventoryRM: () => ({ softDelete: { mutateAsync: vi.fn() }, restore: { mutateAsync: vi.fn() }, hardDelete: { mutateAsync: vi.fn() }, clean: { mutateAsync: vi.fn(), isPending: false }, exportCsv: {}, printAll: {}, bulkForecast: { mutateAsync: vi.fn(), isPending: false } }),
}));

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

describe("RM list selection bar — bulk Others action (AC42)", () => {
    test("shows the bulk Others action when FG Forecast is inactive", () => {
        issuance.enabled = true;
        render(<RMList />);
        fireEvent.click(screen.getByRole("button", { name: "Select two materials" }));
        const selection = within(screen.getByRole("group", { name: "Aksi Baris Terpilih" }));
        expect(selection.getByRole("button", { name: "Ubah Others" })).toBeTruthy();
    });

    test("hides the bulk Others action when FG Forecast is active, and keeps the other selection actions", () => {
        issuance.enabled = false;
        render(<RMList />);
        fireEvent.click(screen.getByRole("button", { name: "Select two materials" }));
        const selection = within(screen.getByRole("group", { name: "Aksi Baris Terpilih" }));
        expect(selection.queryByRole("button", { name: "Ubah Others" })).toBeNull();
        expect(selection.getByRole("button", { name: "Batalkan Pilihan" })).toBeTruthy();
    });

    test("keeps the Others column definition in both modes", () => {
        for (const enabled of [true, false]) {
            issuance.enabled = enabled;
            const columns = RMColumns({ onSort: vi.fn(), isTrashMode: false });
            expect(columns.some((column) => column.id === "is_others")).toBe(true);
        }
    });
});
