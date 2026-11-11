/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DataTable } from "@/components/ui/table/data";
import { FGColumns } from "@/features/inventory/fg/components/table/columns";
import type { ResponseFGDTO } from "@/features/inventory/fg/fg.schema";

const product: ResponseFGDTO = {
    slug: "fg-1",
    code: "FG-001",
    name: "Produk Uji",
    status: "ACTIVE",
    gender: "MEN",
    size: 50,
    category: null,
    unit: "PCS",
    description: null,
    is_others: false,
    forecast_group: null,
    forecast_param: null,
    paired_rm: null,
    updated_by: null,
    created_at: new Date("2026-11-01T00:00:00.000Z"),
    updated_at: new Date("2026-11-01T00:00:00.000Z"),
    deleted_at: null,
};

function renderActions(actions: Omit<Parameters<typeof FGColumns>[0], "onSort">) {
    const columns = FGColumns({ ...actions, onSort: vi.fn() }).filter(({ id }) => id === "actions");
    return render(
        <DataTable
            columns={columns}
            data={[product]}
            page={1}
            pageSize={25}
            total={1}
            onPageChange={vi.fn()}
            onPageSizeChange={vi.fn()}
            renderToolbar={() => null}
            virtualize={false}
        />,
    );
}

async function openMenu(trigger: HTMLElement) {
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    return screen.findByRole("menu");
}

describe("FG row actions", () => {
    beforeEach(() => {
        vi.stubGlobal("ResizeObserver", class {
            observe() {}
            unobserve() {}
            disconnect() {}
        });
    });
    afterEach(() => vi.unstubAllGlobals());

    test("puts Edit first in the only row action menu", async () => {
        const onEdit = vi.fn(() => expect(screen.queryByRole("menu")).toBeNull());
        renderActions({ onEdit, onStatus: vi.fn(), onResync: vi.fn(), onDelete: vi.fn() });

        const row = within(screen.getAllByRole("row")[1]);
        const trigger = row.getByRole("button", { name: "Pilih Aksi untuk FG-001" });
        expect(row.getAllByRole("button")).toEqual([trigger]);

        const menu = within(await openMenu(trigger));
        expect(menu.getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual([
            "Edit Produk", "Ubah Status", "Sinkronkan Sheet", "Hapus Produk",
        ]);
        const remove = menu.getByRole("menuitem", { name: "Hapus Produk" });
        expect(menu.getByRole("separator").nextElementSibling).toBe(remove);
        fireEvent.click(menu.getByRole("menuitem", { name: "Edit Produk" }));
        await waitFor(() => expect(onEdit).toHaveBeenCalledExactlyOnceWith("fg-1", trigger.id));
    });

    test("confirms the row selected in the menu and restores focus after cancel", async () => {
        const onDelete = vi.fn().mockResolvedValue(undefined);
        renderActions({ onEdit: vi.fn(), onStatus: vi.fn(), onDelete });
        const trigger = screen.getByRole("button", { name: "Pilih Aksi untuk FG-001" });

        fireEvent.click(within(await openMenu(trigger)).getByRole("menuitem", { name: "Hapus Produk" }));
        const dialog = await screen.findByRole("dialog", { name: "Hapus Produk FG-001?" });
        expect(screen.queryByRole("menu")).toBeNull();
        expect(onDelete).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(document.activeElement).toBe(trigger));
        expect(onDelete).not.toHaveBeenCalled();

        fireEvent.click(within(await openMenu(trigger)).getByRole("menuitem", { name: "Hapus Produk" }));
        const reopened = await screen.findByRole("dialog", { name: "Hapus Produk FG-001?" });
        fireEvent.click(within(reopened).getByRole("button", { name: "Hapus" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(onDelete).toHaveBeenCalledExactlyOnceWith("fg-1");
    });

    test("offers only permitted actions in the menu", async () => {
        const onDelete = vi.fn();
        renderActions({ onDelete });

        const row = within(screen.getAllByRole("row")[1]);
        const trigger = row.getByRole("button", { name: "Pilih Aksi untuk FG-001" });
        expect(row.getAllByRole("button")).toEqual([trigger]);
        const menu = within(await openMenu(trigger));
        const remove = menu.getByRole("menuitem", { name: "Hapus Produk" });
        expect(menu.getAllByRole("menuitem")).toEqual([remove]);
        expect(menu.queryByRole("separator")).toBeNull();

        fireEvent.click(remove);
        expect(await screen.findByRole("dialog", { name: "Hapus Produk FG-001?" })).toBeTruthy();
        expect(onDelete).not.toHaveBeenCalled();
    });
});
