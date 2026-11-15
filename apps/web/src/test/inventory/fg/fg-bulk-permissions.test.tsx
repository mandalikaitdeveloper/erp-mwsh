/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import type { OnChangeFn, RowSelectionState } from "@tanstack/react-table";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { FG_BULK_STATUS_BLOCKED } from "@erp/shared/inventory/fg/fg.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { beforeEach, describe, expect, test, vi } from "vitest";

globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
};

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));
const multiSelectState = vi.hoisted(() => ({ enabled: null as boolean | null }));
const tableState = vi.hoisted(() => ({ page: 1, trash: false, search: "" }));
const bulkStatus = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const bulkForecast = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const clean = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const queryState = vi.hoisted(() => ({ isLoading: false, isFetching: false, isError: false, isEmpty: false, mixedOthers: false, total: undefined as number | undefined }));
const listRefetch = vi.hoisted(() => vi.fn());
const columnProps = vi.hoisted(() => ({ last: {} as Record<string, unknown> }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((permission) => permissionState.permissions.has(permission)),
        hasAll: (permissions: string[]) => permissions.every((permission) => permissionState.permissions.has(permission)),
    }),
}));

vi.mock("@/components/ui/table/data", () => ({
    DataTable: (props: { tableId: string; enableMultiSelect?: boolean; page: number; onRowSelectionChange?: OnChangeFn<RowSelectionState>; renderToolbar?: (columns: ReactNode) => ReactNode }) => {
        multiSelectState.enabled = props.enableMultiSelect ?? null;
        return (
            <>
                {props.renderToolbar?.(null)}
                <button data-testid="datatable" data-table-id={props.tableId} onClick={() => props.onRowSelectionChange?.((previous) => ({
                    ...previous, [`fg-${props.page}`]: true, unchecked: false,
                }))}>Select report row</button>
                <button onClick={() => props.onRowSelectionChange?.({ "fg-1": true, "fg-2": true })}>Select mixed rows</button>
                <button onClick={() => props.onRowSelectionChange?.(Object.fromEntries(
                    Array.from({ length: 501 }, (_, index) => [`fg-${index}`, true]),
                ))}>Select 501 rows</button>
            </>
        );
    },
}));

vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => {} }));
vi.mock("@/features/inventory/fg/sheet/use.sheet", () => ({
    useFGSheetSync: () => ({ resyncOne: { mutate: vi.fn() }, disabled: false }),
}));
vi.mock("@/features/inventory/fg/components/form/create", () => ({ CreateFGBody: () => null }));
vi.mock("@/features/inventory/fg/components/form/edit", () => ({ EditFGBody: () => null }));
vi.mock("@/features/inventory/fg/components/fg-sheet-sync-drawer", () => ({ FGSheetSyncDrawer: () => null }));
vi.mock("@/features/inventory/fg/components/fg-toolbar", async (importOriginal) => ({
    ...await importOriginal<typeof import("@/features/inventory/fg/components/fg-toolbar")>(),
    FGCreateButton: () => <button>Tambah Produk</button>,
}));
vi.mock("@/features/inventory/fg/components/fg-form-dialog", () => ({
    CreateFGDialog: () => null,
    EditFGDialog: () => null,
}));
vi.mock("@/features/inventory/fg/components/fg-filters", () => ({ FGFilters: () => null }));
vi.mock("@/features/inventory/fg/components/table/columns", () => ({
    FGColumns: (props: Record<string, unknown>) => {
        columnProps.last = props;
        return [];
    },
}));
vi.mock("@/components/ui/usage/table.skeleton", () => ({ TableSkeleton: () => <div data-testid="table-skeleton" /> }));

vi.mock("@/features/inventory/fg/use.fg", async (importOriginal) => ({
    readFGBulkStatusBlockedDetails: (await importOriginal<typeof import("@/features/inventory/fg/use.fg")>()).readFGBulkStatusBlockedDetails,
    useActionFGReport: () => ({ exportCsv: vi.fn(), printPdf: vi.fn(), isPending: false }),
    useInventoryFGQuery: () => {
        const data = queryState.isEmpty ? [] : [{ slug: `fg-${tableState.page}`, is_others: tableState.page === 2 }];
        if (queryState.mixedOthers) data.push({ slug: "fg-2", is_others: true });
        return { data, meta: { total: queryState.total ?? data.length }, ...queryState, refetch: listRefetch };
    },
    useInventoryFGTableState: () => ({
        queryParams: { page: tableState.page, trash: tableState.trash, search: tableState.search },
        search: tableState.search,
        setSearch: vi.fn(),
        sortBy: "updated_at",
        sortOrder: "desc",
        onSort: vi.fn(),
        isTrashMode: tableState.trash,
        view: tableState.trash ? "trash" : "products",
        setView: vi.fn(),
        resetFilters: vi.fn(),
        setPage: vi.fn(),
        setPageSize: vi.fn(),
        patch: vi.fn(),
    }),
    useActionFGRole: () => ({
        addRmRole: { mutateAsync: vi.fn(), isPending: false },
        removeRmRole: { mutateAsync: vi.fn(), isPending: false },
    }),
    useActionInventoryFG: () => ({
        changeStatus: { mutate: vi.fn(), isPending: false },
        changeBulkStatus: bulkStatus,
        remove: { mutate: vi.fn(), isPending: false },
        restore: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
        clean,
        exportCsv: {},
        printAll: {},
        bulkForecast,
    }),
}));

import { FGList } from "@/features/inventory/fg/components";

const selectRow = () => fireEvent.click(screen.getByRole("button", { name: "Select report row" }));
const statusButton = () => screen.getByRole("button", { name: "Ubah Status" });

function renderAsWriter() {
    permissionState.permissions = new Set(["inventory:fg:read", "inventory:fg:write"]);
    const store = createStore();
    const list = <Provider store={store}><FGList /></Provider>;
    const view = render(list);
    return { store, refresh: () => view.rerender(<Provider store={store}><FGList /></Provider>) };
}

function openStatusDialog() {
    fireEvent.click(statusButton());
    return screen.getByRole("dialog", { name: "Ubah Status Produk" });
}

function chooseNewLaunching(dialog: HTMLElement) {
    fireEvent.click(within(dialog).getByRole("combobox", { name: /Status baru/ }));
    fireEvent.click(screen.getByRole("option", { name: "New Launching" }));
}

function confirm(dialog: HTMLElement) {
    fireEvent.click(within(dialog).getByRole("button", { name: "Ubah Status" }));
}

function openOthersDialog() {
    fireEvent.click(screen.getByRole("button", { name: "Ubah Others" }));
    return screen.getByRole("dialog", { name: "Ubah Others" });
}

function chooseOthers(dialog: HTMLElement, name: "Aktif" | "Nonaktif") {
    fireEvent.click(within(dialog).getByRole("combobox", { name: "Nilai Others" }));
    fireEvent.click(screen.getByRole("option", { name: new RegExp(`^${name}$`) }));
}

describe("FG list bulk-write permission gate", () => {
    beforeEach(() => {
        permissionState.permissions = new Set();
        multiSelectState.enabled = null;
        tableState.page = 1;
        tableState.trash = false;
        tableState.search = "";
        clean.mutateAsync.mockReset().mockResolvedValue({ count: 0, skipped_count: 0 });
        bulkStatus.mutateAsync.mockReset();
        bulkForecast.mutateAsync.mockReset().mockResolvedValue({ affected: 1 });
        HTMLElement.prototype.scrollIntoView ??= () => {};
        queryState.isLoading = false;
        queryState.isFetching = false;
        queryState.isError = false;
        queryState.isEmpty = false;
        queryState.mixedOthers = false;
    });

    test("read-only users can select reports and see no bulk write actions", () => {
        permissionState.permissions = new Set(["inventory:fg:read"]);
        render(<FGList />);

        expect(multiSelectState.enabled).toBe(true);
        expect(screen.getByTestId("datatable").dataset.tableId).toBe("fg-table");
        fireEvent.click(screen.getByRole("button", { name: "Select report row" }));
        fireEvent.click(screen.getByRole("button", { name: /^Ekspor$/ }));
        expect(screen.getByRole("button", { name: "CSV Terpilih" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Cetak / PDF Terpilih" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Ubah Others" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Ubah Status" })).toBeNull();
    });

    test("shows cleanup only to users who can delete products in Trash", () => {
        tableState.trash = true;
        const { refresh } = renderAsWriter();

        const toolbar = within(screen.getByRole("group", { name: "Toolbar Daftar Produk" }));
        expect(multiSelectState.enabled).toBe(false);
        expect(screen.getByTestId("datatable").dataset.tableId).toBe("fg-trash-table");
        expect(screen.queryByRole("button", { name: "Tambah Produk" })).toBeNull();
        expect(toolbar.queryAllByRole("button")).toEqual([]);
        permissionState.permissions.add("inventory:fg:delete");
        refresh();
        expect(toolbar.getAllByRole("button")).toEqual([
            toolbar.getByRole("button", { name: "Kosongkan Sampah" }),
        ]);
    });

    test("confirms permanent cleanup beyond the current filter", async () => {
        tableState.trash = true;
        tableState.search = "no matching products";
        queryState.isEmpty = true;
        permissionState.permissions = new Set(["inventory:fg:read", "inventory:fg:delete"]);
        render(<FGList />);

        const cleanup = screen.getByRole("button", { name: "Kosongkan Sampah" });
        fireEvent.click(cleanup);
        const dialog = screen.getByRole("dialog", { name: "Kosongkan Sampah Produk?" });
        expect(within(dialog).getByText(/termasuk produk di luar hasil filter/)).toBeTruthy();
        expect(within(dialog).getByText(/forecast Finalized atau riwayat pergerakan stok/)).toBeTruthy();
        fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
        expect(clean.mutateAsync).not.toHaveBeenCalled();

        fireEvent.click(cleanup);
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Kosongkan Sampah" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(clean.mutateAsync).toHaveBeenCalledExactlyOnceWith();
    });

    test("shows the scope and saves only checked products on the current page", async () => {
        const { refresh } = renderAsWriter();
        selectRow();
        tableState.page = 2;
        refresh();
        expect(screen.getByRole("button", { name: "Ubah Others" })).toHaveProperty("disabled", true);
        selectRow();

        const dialog = openOthersDialog();
        expect(within(dialog).getByText("Perubahan berlaku untuk 1 dari 2 produk terpilih di halaman ini.")).toBeTruthy();
        expect(within(dialog).getByRole("combobox", { name: "Nilai Others" }).textContent).toBe("Aktif");
        expect(within(dialog).getByRole("button", { name: "Simpan" })).toHaveProperty("disabled", true);

        chooseOthers(dialog, "Nonaktif");
        expect(bulkForecast.mutateAsync).not.toHaveBeenCalled();
        const save = within(dialog).getByRole("button", { name: "Simpan" });
        fireEvent.click(save);
        fireEvent.click(save);
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(bulkForecast.mutateAsync).toHaveBeenCalledExactlyOnceWith({ slugs: ["fg-2"], is_others: false });
        expect(screen.getByText("2 terpilih")).toBeTruthy();
    });

    test("defaults mixed values to keep and discards changes on cancel", () => {
        queryState.mixedOthers = true;
        renderAsWriter();
        fireEvent.click(screen.getByRole("button", { name: "Select mixed rows" }));
        const dialog = openOthersDialog();
        expect(within(dialog).getByRole("combobox", { name: "Nilai Others" }).textContent).toBe("Pertahankan Nilai");
        expect(within(dialog).getByRole("button", { name: "Simpan" })).toHaveProperty("disabled", true);
        chooseOthers(dialog, "Aktif");
        fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));

        expect(bulkForecast.mutateAsync).not.toHaveBeenCalled();
        expect(within(openOthersDialog()).getByRole("combobox", { name: "Nilai Others" }).textContent).toBe("Pertahankan Nilai");
    });

    test("keeps Others available while the visible list refreshes in the background", () => {
        const { refresh } = renderAsWriter();
        selectRow();

        queryState.isFetching = true;
        refresh();

        const dialog = openOthersDialog();
        chooseOthers(dialog, "Aktif");
        expect(within(dialog).getByRole("button", { name: "Simpan" })).toHaveProperty("disabled", false);
    });

    test("keeps the dialog open after a failed save and maps the field error", async () => {
        bulkForecast.mutateAsync.mockRejectedValueOnce(new ApiClientError(422, "Invalid value", {
            details: [{ path: "is_others", message: "Nilai Others tidak dapat disimpan" }],
        }));
        renderAsWriter();
        selectRow();
        const dialog = openOthersDialog();
        chooseOthers(dialog, "Aktif");
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        expect(await within(dialog).findByText("Nilai Others tidak dapat disimpan")).toBeTruthy();
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(bulkForecast.mutateAsync).toHaveBeenCalledTimes(2);
    });

    test("discards the open dialog when its current-page selection changes", () => {
        const { refresh } = renderAsWriter();
        selectRow();
        chooseOthers(openOthersDialog(), "Aktif");
        tableState.page = 2;
        refresh();
        expect(screen.queryByRole("dialog", { name: "Ubah Others" })).toBeNull();

        tableState.page = 1;
        refresh();
        expect(screen.queryByRole("dialog", { name: "Ubah Others" })).toBeNull();
        expect(bulkForecast.mutateAsync).not.toHaveBeenCalled();
    });

    test("shows the status action only after checking an FG outside Trash", () => {
        const { refresh } = renderAsWriter();
        expect(multiSelectState.enabled).toBe(true);
        expect(screen.queryByRole("button", { name: "Ubah Status" })).toBeNull();

        selectRow();
        expect(statusButton()).toBeTruthy();

        tableState.trash = true;
        refresh();
        expect(multiSelectState.enabled).toBe(false);
        expect(screen.queryByRole("button", { name: "Ubah Status" })).toBeNull();
    });

    test("requires a status and allows cancellation without submitting or clearing the selection", async () => {
        renderAsWriter();
        selectRow();
        const dialog = openStatusDialog();

        expect(within(dialog).getByRole("button", { name: "Ubah Status" })).toHaveProperty("disabled", true);
        fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.getByText("1 terpilih")).toBeTruthy();
        expect(bulkStatus.mutateAsync).not.toHaveBeenCalled();
    });

    test("submits only checked slugs across pages and guards a second submission", async () => {
        const { refresh } = renderAsWriter();
        selectRow();
        tableState.page = 2;
        refresh();
        selectRow();

        let complete!: (value: { changed_count: number }) => void;
        bulkStatus.mutateAsync.mockReturnValueOnce(new Promise((resolve) => { complete = resolve; }));
        const dialog = openStatusDialog();
        expect(within(dialog).getByText(/2 produk terpilih/)).toBeTruthy();
        chooseNewLaunching(dialog);
        const submit = within(dialog).getByRole("button", { name: "Ubah Status" });
        fireEvent.click(submit);
        fireEvent.click(submit);

        await waitFor(() => expect(bulkStatus.mutateAsync.mock.calls).toEqual([[
            { slugs: ["fg-1", "fg-2"], status: "NEW_LAUNCHING" },
        ]]));
        await act(async () => { complete({ changed_count: 2 }); });
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(screen.queryByText("2 terpilih")).toBeNull();
        expect(bulkStatus.mutateAsync).toHaveBeenCalledTimes(1);
    });

    test("closes an unsubmitted dialog when the selection context changes", async () => {
        const { refresh } = renderAsWriter();
        selectRow();
        openStatusDialog();

        tableState.search = "different";
        refresh();

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(bulkStatus.mutateAsync).not.toHaveBeenCalled();
    });

    test("disables the status action when more than 500 products are checked", () => {
        renderAsWriter();
        fireEvent.click(screen.getByRole("button", { name: "Select 501 rows" }));
        expect(statusButton()).toHaveProperty("disabled", true);
        expect(screen.getByText("Maksimal 500 produk per perubahan")).toBeTruthy();
    });

    test("lists blockers and removes only their slugs after an explicit click", async () => {
        const { refresh } = renderAsWriter();
        selectRow();
        tableState.page = 2;
        refresh();
        selectRow();
        bulkStatus.mutateAsync.mockRejectedValueOnce(new ApiClientError(409, "Status produk terpilih tidak dapat diubah", {
            code: FG_BULK_STATUS_BLOCKED,
            details: { blocked: [{ slug: "fg-2", sku: "FG-02", reason: "PRODEV_OPEN_MEMBER" }] },
        }));

        const dialog = openStatusDialog();
        chooseNewLaunching(dialog);
        confirm(dialog);

        expect(await within(dialog).findByText("FG-02")).toBeTruthy();
        expect(within(dialog).getByText("Status produk terkunci")).toBeTruthy();
        fireEvent.click(within(dialog).getByRole("button", { name: "Keluarkan dari pilihan" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.getByText("1 terpilih")).toBeTruthy();
        expect(bulkStatus.mutateAsync).toHaveBeenCalledTimes(1);

        bulkStatus.mutateAsync.mockResolvedValueOnce({ changed_count: 1 });
        const retry = openStatusDialog();
        chooseNewLaunching(retry);
        confirm(retry);
        await waitFor(() => expect(bulkStatus.mutateAsync).toHaveBeenLastCalledWith({
            slugs: ["fg-1"], status: "NEW_LAUNCHING",
        }));
    });

    test("shows server validation on the status field", async () => {
        renderAsWriter();
        selectRow();
        bulkStatus.mutateAsync.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", {
            details: [{ path: ["status"], message: "Status tidak valid" }],
        }));
        const dialog = openStatusDialog();
        chooseNewLaunching(dialog);
        confirm(dialog);

        expect(await within(dialog).findByText("Status tidak valid")).toBeTruthy();
    });

    test("reports a server failure and preserves the checked selection", async () => {
        const { store } = renderAsWriter();
        selectRow();
        bulkStatus.mutateAsync.mockRejectedValueOnce(new ApiClientError(500, "Internal Server Error"));
        const dialog = openStatusDialog();
        chooseNewLaunching(dialog);
        confirm(dialog);

        await waitFor(() => expect(store.get(errorAtom)).toMatchObject({
            message: "Gagal mengubah status produk. Coba lagi.",
        }));
        expect(screen.getByText("1 terpilih")).toBeTruthy();
        expect(screen.getByRole("dialog", { name: "Ubah Status Produk" })).toBeTruthy();
    });
});

describe("FG list loading state", () => {
    beforeEach(() => {
        permissionState.permissions = new Set(["inventory:fg:read"]);
        queryState.isLoading = false;
        queryState.isFetching = false;
        queryState.isError = false;
        queryState.isEmpty = false;
        queryState.mixedOthers = false;
        queryState.total = undefined;
        listRefetch.mockReset();
    });

    test("keeps the table on a background refetch after a mutation invalidates the list", () => {
        queryState.isFetching = true;
        render(<FGList />);

        expect(screen.getByTestId("datatable")).toBeTruthy();
        expect(screen.queryByTestId("table-skeleton")).toBeNull();
        expect(screen.getByRole("button", { name: "Muat Ulang Produk" })).toHaveProperty("disabled", false);
    });

    test("shows loading feedback while the user manually refreshes the list", async () => {
        let finish = () => {};
        listRefetch.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
        render(<FGList />);

        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang Produk" }));

        expect(listRefetch).toHaveBeenCalledExactlyOnceWith();
        expect(screen.getByRole("button", { name: "Memuat Produk" })).toHaveProperty("disabled", true);
        expect(screen.getByTestId("datatable")).toBeTruthy();
        await act(async () => finish());
        expect(screen.getByRole("button", { name: "Muat Ulang Produk" })).toHaveProperty("disabled", false);
    });

    test("shows the skeleton on the first load", () => {
        queryState.isLoading = true;
        queryState.isFetching = true;
        render(<FGList />);

        expect(screen.getByTestId("table-skeleton")).toBeTruthy();
        expect(screen.queryByTestId("datatable")).toBeNull();
    });

    test("keeps the table mounted if a status change removes its last visible row", () => {
        const { refresh } = renderAsWriter();
        const table = screen.getByTestId("datatable");

        queryState.isEmpty = true;
        queryState.isFetching = true;
        queryState.total = 26;
        refresh();

        expect(screen.getByTestId("datatable")).toBe(table);
        expect(screen.queryByTestId("table-skeleton")).toBeNull();
    });

    test("distinguishes an empty catalog from an unmatched search", () => {
        queryState.isEmpty = true;
        const { refresh } = renderAsWriter();
        expect(screen.getByRole("heading", { name: "Belum Ada Produk" })).toBeTruthy();

        tableState.search = "missing";
        refresh();
        expect(screen.getByRole("heading", { name: "Produk Tidak Ditemukan" })).toBeTruthy();
    });

    test("offers a retry when loading the catalog fails", () => {
        queryState.isEmpty = true;
        queryState.isError = true;
        render(<FGList />);

        expect(screen.getByRole("alert").textContent).toContain("Daftar Produk Gagal Dimuat");
        expect(screen.getByRole("button", { name: "Muat Ulang Daftar" })).toBeTruthy();
        expect(screen.queryByRole("heading", { name: "Belum Ada Produk" })).toBeNull();
    });
});

describe("FG list role and row action permission gate (ui.md Screens)", () => {
    beforeEach(() => {
        permissionState.permissions = new Set();
        columnProps.last = {};
        tableState.trash = false;
        queryState.isLoading = false;
        queryState.isError = false;
        queryState.isEmpty = false;
    });

    const actions = () => ({
        edit: typeof columnProps.last.onEdit,
        status: typeof columnProps.last.onStatus,
        addRole: typeof columnProps.last.onAddRmRole,
        removeRole: typeof columnProps.last.onRemoveRmRole,
        trash: typeof columnProps.last.onDelete,
        restore: typeof columnProps.last.onRestore,
    });

    test("a read-only user gets no row action", () => {
        permissionState.permissions = new Set(["inventory:fg:read"]);
        render(<FGList />);
        expect(actions()).toEqual({ edit: "undefined", status: "undefined", addRole: "undefined", removeRole: "undefined", trash: "undefined", restore: "undefined" });
    });

    test("fg:write alone edits but cannot add or remove the RM role", () => {
        permissionState.permissions = new Set(["inventory:fg:read", "inventory:fg:write"]);
        render(<FGList />);
        expect(actions()).toMatchObject({ edit: "function", status: "function", addRole: "undefined", removeRole: "undefined" });
    });

    test("rm:write adds the RM role; rm:delete removes it; each key is separate", () => {
        permissionState.permissions = new Set(["inventory:fg:read", "inventory:rm:write"]);
        const first = render(<FGList />);
        expect(actions()).toMatchObject({ addRole: "function", removeRole: "undefined" });
        first.unmount();

        permissionState.permissions = new Set(["inventory:fg:read", "inventory:rm:delete"]);
        render(<FGList />);
        expect(actions()).toMatchObject({ addRole: "undefined", removeRole: "function" });
    });

    test("Trash and restore need fg:delete (api.md: restore moved from write to delete)", () => {
        permissionState.permissions = new Set(["inventory:fg:read", "inventory:fg:write"]);
        const first = render(<FGList />);
        expect(actions()).toMatchObject({ trash: "undefined", restore: "undefined" });
        first.unmount();

        permissionState.permissions = new Set(["inventory:fg:read", "inventory:fg:delete"]);
        render(<FGList />);
        expect(actions()).toMatchObject({ trash: "function", restore: "function" });
    });
});
