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
    test("nested column picker stays usable and export keeps selected columns and filters", async () => {
        const props = toolbarProps();
        const onSelectedCsv = vi.fn();
        render(<FGToolbar {...props} columnSettings={<button>Kolom</button>}
            selectedReports={<button onClick={onSelectedCsv}>CSV Terpilih</button>} />);

        expect(screen.queryByRole("button", { name: "Ekspor CSV" })).toBeNull();
        const toolbar = screen.getByRole("group", { name: "Toolbar Daftar Produk" });
        expect(within(toolbar).getByText("2 terpilih")).toBeTruthy();
        expect(within(toolbar).getByRole("button", { name: "Kolom" })).toBeTruthy();
        fireEvent.click(within(toolbar).getByRole("button", { name: /^Ekspor$/ }));
        const all = screen.getByRole("group", { name: "Semua Hasil Filter" });
        const selected = screen.getByRole("group", { name: "Baris Terpilih" });
        fireEvent.click(within(selected).getByRole("button", { name: "CSV Terpilih" }));
        expect(onSelectedCsv).toHaveBeenCalledTimes(1);
        expect(props.exportCsv.mutate).not.toHaveBeenCalled();
        expect(within(all).getByRole("button", { name: "Ekspor CSV" })).toBeTruthy();
        expect(await screen.findByRole("button", { name: "Cetak PDF" })).toBeDefined();
        fireEvent.keyDown(screen.getByRole("button", { name: "Pilih kolom ekspor" }), { key: "ArrowDown" });
        const choices = await screen.findAllByRole("menuitemcheckbox");
        fireEvent.click(choices[0]);
        fireEvent.keyDown(choices[0], { key: "Escape" });
        expect(await screen.findByRole("button", { name: "Cetak PDF" })).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Ekspor CSV" }));
        expect(props.exportCsv.mutate).toHaveBeenCalledWith({ search: "bottle", visibleColumns: FG_EXPORT_COLUMN_KEYS.slice(1).join(",") });
    });

    test("groups selection actions before table tools", () => {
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
        expect(tableTools.getAllByRole("button")).toEqual([
            tableTools.getByRole("button", { name: "Muat Ulang Produk" }),
            tableTools.getByRole("button", { name: "Kolom" }),
            tableTools.getByRole("button", { name: /^Ekspor$/ }),
            tableTools.getByRole("button", { name: "Lainnya" }),
        ]);
    });

    test.each([0, 3])("places trash cleanup after table tools with %i results", (total) => {
        render(
            <FGToolbar {...toolbarProps()} title="Produk di Sampah" total={total} selectedCount={0}
                columnSettings={total > 0 ? <button>Kolom</button> : undefined}
                trashAction={<button>Kosongkan Sampah</button>} />,
        );

        const toolbar = within(screen.getByRole("group", { name: "Toolbar Daftar Produk" }));
        const cleanup = within(toolbar.getByRole("group", { name: "Aksi Sampah" }));
        const columns = toolbar.queryByRole("button", { name: "Kolom" });
        expect(toolbar.getAllByRole("button")).toEqual([
            toolbar.getByRole("button", { name: "Muat Ulang Produk" }),
            ...(columns ? [columns] : []),
            toolbar.getByRole("button", { name: /^Ekspor$/ }),
            toolbar.getByRole("button", { name: "Lainnya" }),
            cleanup.getByRole("button", { name: "Kosongkan Sampah" }),
        ]);
    });
});
