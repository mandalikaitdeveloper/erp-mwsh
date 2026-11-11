/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DataTable } from "@/components/ui/table/data";
import { RMColumns } from "@/features/inventory/rm/components/table/columns";
import { ResponseRMSchema } from "@erp/shared/inventory/rm/rm.schema";

const material = ResponseRMSchema.parse({
    slug: "rm-1",
    barcode: "RM001",
    name: "Bahan Uji",
    min_stock: null,
    unit: "PCS",
    raw_mat_category: null,
    updated_by: null,
    created_at: new Date("2026-11-01"),
    updated_at: null,
    deleted_at: null,
    is_others: false,
    z_value: null,
});

function renderActions(actions: Omit<Parameters<typeof RMColumns>[0], "onSort">, canEdit = true) {
    render(<DataTable columns={RMColumns({ ...actions, onSort: vi.fn() }).filter(({ id }) => id === "actions")}
        data={[{ ...material, can_edit: canEdit }]} page={1} pageSize={25} total={1}
        onPageChange={vi.fn()} onPageSizeChange={vi.fn()} renderToolbar={() => null} virtualize={false} />);
}

async function openMenu() {
    const row = within(screen.getAllByRole("row")[1]);
    const trigger = row.getByRole("button", { name: "Pilih Aksi untuk Bahan Uji" });
    expect(row.getAllByRole("button")).toEqual([trigger]);
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    return { trigger, menu: within(await screen.findByRole("menu")) };
}

describe("RM row actions", () => {
    beforeEach(() => {
        vi.stubGlobal("ResizeObserver", class {
            observe() {}
            unobserve() {}
            disconnect() {}
        });
    });
    afterEach(() => vi.unstubAllGlobals());

    test("shows edit first and separates delete in one menu", async () => {
        const onEdit = vi.fn();
        renderActions({ onEdit, onResync: vi.fn(), onDelete: vi.fn() });
        const { menu, trigger } = await openMenu();
        expect(menu.getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual([
            "Edit Bahan Baku", "Sinkronkan Sheet", "Hapus Bahan Baku",
        ]);
        expect(menu.getByRole("separator").nextElementSibling).toBe(menu.getByRole("menuitem", { name: "Hapus Bahan Baku" }));
        fireEvent.click(menu.getByRole("menuitem", { name: "Edit Bahan Baku" }));
        await waitFor(() => expect(onEdit).toHaveBeenCalledExactlyOnceWith("rm-1", trigger.id));
    });

    test("omits edit for a row that does not allow it", async () => {
        renderActions({ onEdit: vi.fn(), onDelete: vi.fn() }, false);
        const { menu } = await openMenu();
        expect(menu.getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual(["Hapus Bahan Baku"]);
        expect(menu.queryByRole("separator")).toBeNull();
    });

    test("keeps Trash restore and permanent delete separate and confirms the selected row", async () => {
        const onHardDelete = vi.fn().mockResolvedValue(undefined);
        renderActions({ isTrashMode: true, onRestore: vi.fn(), onHardDelete });
        const { menu, trigger } = await openMenu();
        const remove = menu.getByRole("menuitem", { name: "Hapus Permanen" });
        expect(menu.getByRole("separator").nextElementSibling).toBe(remove);
        fireEvent.click(remove);
        const dialog = await screen.findByRole("dialog", { name: "Hapus Permanen Bahan Uji?" });
        expect(onHardDelete).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(document.activeElement).toBe(trigger));

        const reopened = await openMenu();
        fireEvent.click(reopened.menu.getByRole("menuitem", { name: "Hapus Permanen" }));
        const confirm = await screen.findByRole("dialog", { name: "Hapus Permanen Bahan Uji?" });
        fireEvent.click(within(confirm).getByRole("button", { name: "Hapus Permanen" }));
        await waitFor(() => expect(onHardDelete).toHaveBeenCalledExactlyOnceWith("rm-1"));
    });
});
