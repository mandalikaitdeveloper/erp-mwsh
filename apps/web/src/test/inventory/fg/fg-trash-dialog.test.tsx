/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { FGColumns } from "@/features/inventory/fg/components/table/columns";
import type { ResponseFGDTO } from "@/features/inventory/fg/fg.schema";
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

type PairedRm = ResponseFGDTO["paired_rm"];

// Render the actions column with the paired RM state for each case.
function ActionsCell({ pairedRm, isTrashMode, onDelete = vi.fn() }: { pairedRm: PairedRm; isTrashMode: boolean; onDelete?: (slug: string, trashPairedRm?: boolean) => Promise<void> }) {
    const columns = FGColumns({ onSort: vi.fn(), onDelete, onRestore: vi.fn(), isTrashMode })
        .filter((column) => column.id === "actions");
    const table = useReactTable({ data: [{ ...fgGroupingFixture(), paired_rm: pairedRm }], columns, getCoreRowModel: getCoreRowModel() });
    return (
        <div>
            {table.getRowModel().rows.map((row) => row.getVisibleCells().map((cell) => (
                <div key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</div>
            )))}
        </div>
    );
}

function openDialog(triggerName: RegExp): string {
    fireEvent.click(screen.getByRole("button", { name: triggerName }));
    return screen.getByRole("dialog").textContent ?? "";
}

async function openDeleteDialog(): Promise<string> {
    fireEvent.keyDown(screen.getByRole("button", { name: /^Pilih Aksi untuk / }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus Produk" }));
    return (await screen.findByRole("dialog")).textContent ?? "";
}

const liveRm = { slug: "rm-a", barcode: "RM-001", name: "Bibit Mawar", is_deleted: false };

describe("FG delete dialog", () => {
    it("names the live paired RM with its barcode", async () => {
        render(<ActionsCell pairedRm={liveRm} isTrashMode={false} />);
        expect(await openDeleteDialog()).toContain('RM pasangan "Bibit Mawar" (RM-001) juga dipindah ke trash.');
    });

    it("omits the barcode part when the barcode is null", async () => {
        render(<ActionsCell pairedRm={{ ...liveRm, barcode: null }} isTrashMode={false} />);
        const text = await openDeleteDialog();
        expect(text).toContain('RM pasangan "Bibit Mawar" juga dipindah ke trash.');
        expect(text).not.toContain("()");
    });

    it("adds no RM line when the FG has no paired RM", async () => {
        render(<ActionsCell pairedRm={null} isTrashMode={false} />);
        expect(await openDeleteDialog()).not.toContain("RM pasangan");
    });

    it("adds no RM line when the paired RM is already in trash", async () => {
        render(<ActionsCell pairedRm={{ ...liveRm, is_deleted: true }} isTrashMode={false} />);
        expect(await openDeleteDialog()).not.toContain("RM pasangan");
    });
});

describe("FG restore dialog", () => {
    it("names the trashed paired RM", () => {
        render(<ActionsCell pairedRm={{ ...liveRm, is_deleted: true }} isTrashMode />);
        expect(openDialog(/pulihkan/i)).toContain('RM pasangan "Bibit Mawar" juga dipulihkan.');
    });

    it("adds no RM line when the paired RM is live", () => {
        render(<ActionsCell pairedRm={liveRm} isTrashMode />);
        expect(openDialog(/pulihkan/i)).not.toContain("RM pasangan");
    });

    it("adds no RM line when the FG has no paired RM", () => {
        render(<ActionsCell pairedRm={null} isTrashMode />);
        expect(openDialog(/pulihkan/i)).not.toContain("RM pasangan");
    });
});

describe("FG delete dialog option Hapus RM pasangan juga (README TD1, AC19, AC20)", () => {
    it("shows the option on by default for a live paired RM and sends true", async () => {
        const onDelete = vi.fn(async () => {});
        render(<ActionsCell pairedRm={liveRm} isTrashMode={false} onDelete={onDelete} />);
        await openDeleteDialog();

        const option = screen.getByRole("checkbox", { name: "Hapus RM pasangan juga" });
        expect(option.getAttribute("data-state")).toBe("checked");
        fireEvent.click(screen.getByRole("button", { name: "Hapus" }));

        await vi.waitFor(() => expect(onDelete).toHaveBeenCalledWith(fgGroupingFixture().slug, true));
    });

    it("off: the text says the RM stays live and is released, and the request sends false", async () => {
        const onDelete = vi.fn(async () => {});
        render(<ActionsCell pairedRm={liveRm} isTrashMode={false} onDelete={onDelete} />);
        await openDeleteDialog();

        fireEvent.click(screen.getByRole("checkbox", { name: "Hapus RM pasangan juga" }));

        expect(screen.getByRole("dialog").textContent).toContain('RM pasangan "Bibit Mawar" tetap aktif dan dilepas dari produk ini.');
        expect(screen.getByRole("dialog").textContent).not.toContain("juga dipindah ke trash");
        fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
        await vi.waitFor(() => expect(onDelete).toHaveBeenCalledWith(fgGroupingFixture().slug, false));
    });

    it.each([["no paired RM", null], ["a paired RM in trash", { ...liveRm, is_deleted: true }]] as const)("shows no option for %s and sends no choice", async (_case, pairedRm) => {
        const onDelete = vi.fn(async () => {});
        render(<ActionsCell pairedRm={pairedRm} isTrashMode={false} onDelete={onDelete} />);
        await openDeleteDialog();

        expect(screen.queryByRole("checkbox", { name: "Hapus RM pasangan juga" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
        await vi.waitFor(() => expect(onDelete).toHaveBeenCalledExactlyOnceWith(fgGroupingFixture().slug));
    });

    it("turns the option on again when the dialog opens again", async () => {
        render(<ActionsCell pairedRm={liveRm} isTrashMode={false} />);
        await openDeleteDialog();
        fireEvent.click(screen.getByRole("checkbox", { name: "Hapus RM pasangan juga" }));
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));

        await openDeleteDialog();

        expect(screen.getByRole("checkbox", { name: "Hapus RM pasangan juga" }).getAttribute("data-state")).toBe("checked");
    });
});
