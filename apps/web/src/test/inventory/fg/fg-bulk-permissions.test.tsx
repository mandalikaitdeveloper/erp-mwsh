import type { OnChangeFn, RowSelectionState } from "@tanstack/react-table";
/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
};

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));
const multiSelectState = vi.hoisted(() => ({ enabled: null as boolean | null }));
const queryState = vi.hoisted(() => ({ isLoading: false, isFetching: false }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((permission) => permissionState.permissions.has(permission)),
        hasAll: (permissions: string[]) => permissions.every((permission) => permissionState.permissions.has(permission)),
    }),
}));

vi.mock("@/components/ui/table/data", () => ({
    DataTable: (props: { enableMultiSelect?: boolean; onRowSelectionChange?: OnChangeFn<RowSelectionState> }) => {
        multiSelectState.enabled = props.enableMultiSelect ?? null;
        return <button data-testid="datatable" onClick={() => props.onRowSelectionChange?.({ "fg-selected": true })}>Select report row</button>;
    },
}));

vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => {} }));
vi.mock("@/features/inventory/fg/sheet/use.sheet", () => ({
    useFGSheetSync: () => ({ resyncOne: { mutate: vi.fn() }, disabled: false }),
}));
vi.mock("@/features/inventory/fg/components/form/create", () => ({ CreateFGBody: () => null }));
vi.mock("@/features/inventory/fg/components/form/edit", () => ({ EditFGBody: () => null }));
vi.mock("@/features/inventory/fg/components/fg-sheet-sync-drawer", () => ({ FGSheetSyncDrawer: () => null }));
vi.mock("@/features/inventory/fg/components/fg-toolbar", () => ({ FGToolbar: () => null, FGCreateButton: () => null }));
vi.mock("@/features/inventory/fg/components/fg-form-dialog", () => ({
    CreateFGDialog: () => null,
    EditFGDialog: () => null,
}));
vi.mock("@/features/inventory/fg/components/fg-filter-dialog", () => ({ FGFilterDialog: () => null }));
vi.mock("@/features/inventory/fg/components/table/columns", () => ({ FGColumns: () => [] }));
vi.mock("@/components/ui/usage/table.skeleton", () => ({ TableSkeleton: () => <div data-testid="table-skeleton" /> }));

vi.mock("@/features/inventory/fg/use.fg", () => ({
    useActionFGReport: () => ({ exportCsv: vi.fn(), printPdf: vi.fn(), isPending: false }),
    useInventoryFGQuery: () => ({ data: [], meta: { total: 0 }, ...queryState, refetch: vi.fn() }),
    useInventoryFGTableState: () => ({
        queryParams: {},
        search: "",
        setSearch: vi.fn(),
        sortBy: "updated_at",
        sortOrder: "desc",
        onSort: vi.fn(),
        isTrashMode: false,
        toggleTrashMode: vi.fn(),
        resetFilters: vi.fn(),
        setPage: vi.fn(),
        setPageSize: vi.fn(),
        patch: vi.fn(),
    }),
    useActionInventoryFG: () => ({
        changeStatus: { mutate: vi.fn(), isPending: false },
        remove: { mutate: vi.fn(), isPending: false },
        restore: { mutate: vi.fn(), isPending: false },
        clean: { mutate: vi.fn(), isPending: false },
        exportCsv: {},
        printAll: {},
        bulkForecast: { mutate: vi.fn(), isPending: false },
    }),
}));

import { FGList } from "@/features/inventory/fg/components";

describe("FG list bulk-write permission gate", () => {
    beforeEach(() => {
        permissionState.permissions = new Set();
        multiSelectState.enabled = null;
        queryState.isLoading = false;
        queryState.isFetching = false;
    });

    test("read-only users can select reports and see no bulk write actions", () => {
        permissionState.permissions = new Set(["inventory:fg:read"]);
        render(<FGList />);

        expect(multiSelectState.enabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Select report row" }));
        expect(screen.getByRole("button", { name: "CSV Terpilih" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Cetak / PDF Terpilih" })).toBeTruthy();
        expect(screen.queryByText("Tandai Others")).toBeNull();
        expect(screen.queryByText("Batal Others")).toBeNull();
    });

    test("inventory:fg:write users can multi-select for bulk actions", () => {
        permissionState.permissions = new Set(["inventory:fg:read", "inventory:fg:write"]);
        render(<FGList />);

        expect(multiSelectState.enabled).toBe(true);
    });
});

describe("FG list loading state", () => {
    beforeEach(() => {
        permissionState.permissions = new Set(["inventory:fg:read"]);
        queryState.isLoading = false;
        queryState.isFetching = false;
    });

    test("keeps the table on a background refetch after a mutation invalidates the list", () => {
        queryState.isFetching = true;
        render(<FGList />);

        expect(screen.getByTestId("datatable")).toBeTruthy();
        expect(screen.queryByTestId("table-skeleton")).toBeNull();
    });

    test("shows the skeleton on the first load", () => {
        queryState.isLoading = true;
        queryState.isFetching = true;
        render(<FGList />);

        expect(screen.getByTestId("table-skeleton")).toBeTruthy();
        expect(screen.queryByTestId("datatable")).toBeNull();
    });
});
