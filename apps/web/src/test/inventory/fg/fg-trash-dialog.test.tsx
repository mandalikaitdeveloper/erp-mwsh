/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { FGColumns } from "@/features/inventory/fg/components/table/columns";
import { deleteDescription, restoreDescription } from "@/features/inventory/fg/fg-trash-text";
import { fgGroupingFixture } from "./fg-grouping-fixture";

beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class {
        observe() {}
        unobserve() {}
        disconnect() {}
    });
});

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
});

function ActionsCell({ onRestore = vi.fn() }: { onRestore?: (slug: string) => Promise<unknown> }) {
    const columns = FGColumns({ onSort: vi.fn(), onRestore, isTrashMode: true })
        .filter((column) => column.id === "actions");
    const table = useReactTable({ data: [fgGroupingFixture()], columns, getCoreRowModel: getCoreRowModel() });
    return (
        <div>
            {table.getRowModel().rows.map((row) => row.getVisibleCells().map((cell) => (
                <div key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</div>
            )))}
        </div>
    );
}

describe("FG Sampah texts (IM5, ui.md Wording)", () => {
    it("a FG-only item asks one question about Sampah", () => {
        expect(deleteDescription(fgGroupingFixture())).toBe('Pindahkan produk "Product" ke Sampah? Data masih bisa dipulihkan dari Sampah.');
    });

    it("a dual-role item asks about both menus", () => {
        expect(deleteDescription({ ...fgGroupingFixture(), roles: ["FG", "RM"] })).toContain(
            "Barang ini juga ada di Daftar RM. Pindahkan ke Sampah dari kedua menu?",
        );
    });

    it("names no paired RM in the restore text", () => {
        expect(restoreDescription(fgGroupingFixture())).toBe('Pulihkan produk "Product" dari Sampah kembali ke daftar aktif?');
    });
});

describe("FG restore dialog", () => {
    it("shows the restore text and restores the row", async () => {
        const onRestore = vi.fn(async () => {});
        render(<ActionsCell onRestore={onRestore} />);

        fireEvent.click(screen.getByRole("button", { name: /pulihkan/i }));
        const dialog = screen.getByRole("dialog", { name: "Pulihkan Produk?" });
        expect(dialog.textContent).toContain('Pulihkan produk "Product" dari Sampah kembali ke daftar aktif?');
        fireEvent.click(screen.getByRole("button", { name: "Pulihkan" }));

        await vi.waitFor(() => expect(onRestore).toHaveBeenCalledExactlyOnceWith("fg-a"));
    });
});
