/** @vitest-environment jsdom */
import type { ComponentProps, ReactNode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAll: () => true, hasAny: () => true }),
}));
vi.mock("@/features/inventory/fg/components/fg-sheet-link-button", () => ({ FGSheetLinkButton: () => null }));

import { FGToolbar } from "@/features/inventory/fg/components/fg-toolbar";
import { FG_EXPORT_COLUMN_KEYS } from "@/features/inventory/fg/fg.schema";

describe("FG secondary actions", () => {
    test("nested column picker stays usable and export keeps selected columns and filters", async () => {
        const mutate = vi.fn();
        const idle = {
            context: undefined, data: undefined, error: null, failureCount: 0,
            failureReason: null, isError: false, isIdle: true, isPaused: false,
            isPending: false, isSuccess: false, reset: vi.fn(), status: "idle",
            submittedAt: 0, variables: undefined,
        } as const;
        const exportCsv: ComponentProps<typeof FGToolbar>["exportCsv"] = {
            ...idle, mutate, mutateAsync: vi.fn(async () => new Blob()),
        };
        const printAll: ComponentProps<typeof FGToolbar>["printAll"] = {
            ...idle, mutate: vi.fn(), mutateAsync: vi.fn(async () => ({ columns: [], rows: [] })),
        };
        const onSelectedCsv = vi.fn();
        render(<FGToolbar title="Produk" total={374} selectedCount={2} onClearSelection={vi.fn()}
            columnSettings={<button>Kolom</button>} selectedReports={<button onClick={onSelectedCsv}>CSV Terpilih</button>} isFetching={false} onRefresh={vi.fn()} onSync={vi.fn()}
            exportCsv={exportCsv} printAll={printAll} queryParams={{ search: "bottle" }} onPopupBlocked={vi.fn()} />);

        expect(screen.queryByRole("button", { name: "Ekspor CSV" })).toBeNull();
        const toolbar = screen.getByRole("group", { name: "Toolbar Daftar Produk" });
        expect(within(toolbar).getByText("2 terpilih")).toBeTruthy();
        expect(within(toolbar).getByRole("button", { name: "Kolom" })).toBeTruthy();
        fireEvent.click(within(toolbar).getByRole("button", { name: /^Ekspor$/ }));
        const all = screen.getByRole("group", { name: "Semua Hasil Filter" });
        const selected = screen.getByRole("group", { name: "Baris Terpilih" });
        fireEvent.click(within(selected).getByRole("button", { name: "CSV Terpilih" }));
        expect(onSelectedCsv).toHaveBeenCalledTimes(1);
        expect(mutate).not.toHaveBeenCalled();
        expect(within(all).getByRole("button", { name: "Ekspor CSV" })).toBeTruthy();
        expect(await screen.findByRole("button", { name: "Cetak PDF" })).toBeDefined();
        fireEvent.keyDown(screen.getByRole("button", { name: "Pilih kolom ekspor" }), { key: "ArrowDown" });
        const choices = await screen.findAllByRole("menuitemcheckbox");
        fireEvent.click(choices[0]);
        fireEvent.keyDown(choices[0], { key: "Escape" });
        expect(await screen.findByRole("button", { name: "Cetak PDF" })).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Ekspor CSV" }));
        expect(mutate).toHaveBeenCalledWith({ search: "bottle", visibleColumns: FG_EXPORT_COLUMN_KEYS.slice(1).join(",") });
    });
});
