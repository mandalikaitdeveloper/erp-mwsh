/** @vitest-environment jsdom */
import type { ComponentProps, ReactNode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAll: () => true, hasAny: () => true }),
}));
vi.mock("@/features/inventory/fg/components/fg-sheet-link-button", () => ({ FGSheetLinkButton: () => null }));

import { FGToolbar } from "@/features/inventory/fg/components/fg-toolbar";
import { FG_EXPORT_COLUMN_KEYS } from "@/features/inventory/fg/fg.schema";

function toolbarProps(): ComponentProps<typeof FGToolbar> {
    const idle = {
        context: undefined, data: undefined, error: null, failureCount: 0,
        failureReason: null, isError: false, isIdle: true, isPaused: false,
        isPending: false, isSuccess: false, reset: vi.fn(), status: "idle",
        submittedAt: 0, variables: undefined,
    } as const;
    return {
        title: "Produk",
        total: 374,
        selectedCount: 2,
        onClearSelection: vi.fn(),
        isFetching: false,
        onRefresh: vi.fn(),
        onSync: vi.fn(),
        exportCsv: { ...idle, mutate: vi.fn(), mutateAsync: vi.fn(async () => new Blob()) },
        printAll: { ...idle, mutate: vi.fn(), mutateAsync: vi.fn(async () => ({ columns: [], rows: [] })) },
        queryParams: { search: "bottle" },
        onPopupBlocked: vi.fn(),
    };
}

describe("FG toolbar", () => {
    beforeEach(() => {
        vi.stubGlobal("ResizeObserver", class {
            observe() {}
            unobserve() {}
            disconnect() {}
        });
    });
    afterEach(() => vi.unstubAllGlobals());
    test("shows CSV and Print PDF as buttons with no Ekspor popover, in table order (AC7, AC9)", () => {
        render(<FGToolbar {...toolbarProps()} selectedCount={0} canManageData columnSettings={<button>Kolom</button>} />);

        expect(screen.queryByRole("button", { name: /Ekspor/ })).toBeNull();
        const tableTools = within(screen.getByRole("group", { name: "Alat Tabel" }));
        expect(tableTools.getByRole("button", { name: "CSV" })).toBeTruthy();
        expect(tableTools.getByRole("button", { name: "Print PDF" })).toBeTruthy();
        expect(tableTools.getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent?.trim())).toEqual([
            "Muat Ulang Produk", "Kolom", "CSV", "Pilih kolom ekspor", "Print PDF", "Pilih kolom cetak", "Lainnya",
        ]);
    });

    test("holds Import and no CSV or print action in Lainnya (AC8)", () => {
        render(<FGToolbar {...toolbarProps()} selectedCount={0} canManageData />);

        fireEvent.click(screen.getByRole("button", { name: "Lainnya" }));
        const menu = within(screen.getByRole("dialog", { name: "Aksi Lainnya" }));

        expect(menu.getByRole("link", { name: /Impor Produk/ })).toBeTruthy();
        expect(menu.queryByRole("button", { name: "CSV" })).toBeNull();
        expect(menu.queryByRole("button", { name: "Print PDF" })).toBeNull();
    });

    test("export keeps the selected columns and the filters of the CSV button", async () => {
        const props = toolbarProps();
        render(<FGToolbar {...props} selectedCount={0} columnSettings={<button>Kolom</button>} />);

        const toolbar = within(screen.getByRole("group", { name: "Toolbar Daftar Produk" }));
        fireEvent.keyDown(toolbar.getByRole("button", { name: "Pilih kolom ekspor" }), { key: "ArrowDown" });
        const choices = await screen.findAllByRole("menuitemcheckbox");
        fireEvent.click(choices[0]);
        fireEvent.keyDown(choices[0], { key: "Escape" });
        fireEvent.click(toolbar.getByRole("button", { name: "CSV" }));

        expect(props.exportCsv.mutate).toHaveBeenCalledWith({ search: "bottle", visibleColumns: FG_EXPORT_COLUMN_KEYS.slice(1).join(",") });
    });

    test("keeps Ubah Status and Ubah Others after Batalkan Pilihan with selected rows (legacy slot)", () => {
        render(<FGToolbar {...toolbarProps()} canManageData
            statusAction={<button>Ubah Status</button>} othersAction={<button>Ubah Others</button>}
            columnSettings={<button>Kolom</button>} />);

        const selection = within(screen.getByRole("group", { name: "Aksi Baris Terpilih" }));
        expect(selection.getByText("2 terpilih")).toBeTruthy();
        expect(selection.getAllByRole("button")).toEqual([
            selection.getByRole("button", { name: "Batalkan Pilihan" }),
            selection.getByRole("button", { name: "Ubah Status" }),
            selection.getByRole("button", { name: "Ubah Others" }),
        ]);

        const tableTools = within(screen.getByRole("group", { name: "Alat Tabel" }));
        expect(tableTools.getByRole("button", { name: "CSV" })).toBeTruthy();
        expect(tableTools.getByRole("button", { name: "Print PDF" })).toBeTruthy();
    });

    test.each([0, 3])("shows only cleanup in the Trash toolbar with %i results", (total) => {
        const props = toolbarProps();
        render(
            <FGToolbar {...props} title="Produk di Sampah" total={total} canManageData
                queryParams={{ ...props.queryParams, trash: true }}
                columnSettings={total > 0 ? <button>Kolom</button> : undefined}
                trashAction={<button>Kosongkan Sampah</button>} />,
        );

        const toolbar = within(screen.getByRole("group", { name: "Toolbar Daftar Produk" }));
        const cleanup = within(toolbar.getByRole("group", { name: "Aksi Sampah" }));
        expect(toolbar.getAllByRole("button")).toEqual([
            cleanup.getByRole("button", { name: "Kosongkan Sampah" }),
        ]);
        expect(toolbar.queryByRole("group", { name: "Aksi Baris Terpilih" })).toBeNull();
    });
});
