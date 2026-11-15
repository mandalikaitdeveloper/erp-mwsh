/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DataTable } from "@/components/ui/table/data";
import { FGColumns } from "@/features/inventory/fg/components/table/columns";
import type { ResponseFGDTO } from "@/features/inventory/fg/fg.schema";

const product: ResponseFGDTO = {
    slug: "fg-1",
    sku: "FG-001",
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
    roles: ["FG"],
    updated_by: null,
    created_at: new Date("2026-11-01T00:00:00.000Z"),
    updated_at: new Date("2026-11-01T00:00:00.000Z"),
    deleted_at: null,
};
const dualRole: ResponseFGDTO = { ...product, roles: ["FG", "RM"] };

function renderActions(actions: Omit<Parameters<typeof FGColumns>[0], "onSort">, row: ResponseFGDTO = product) {
    const columns = FGColumns({ ...actions, onSort: vi.fn() }).filter(({ id }) => id === "actions");
    return render(
        <DataTable
            columns={columns}
            data={[row]}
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

const labels = (menu: ReturnType<typeof within>) => menu.getAllByRole("menuitem").map((item: HTMLElement) => item.textContent?.trim());

describe("FG row actions", () => {
    beforeEach(() => {
        vi.stubGlobal("ResizeObserver", class {
            observe() {}
            unobserve() {}
            disconnect() {}
        });
    });
    afterEach(() => vi.unstubAllGlobals());

    test("puts Ubah first in the only row action menu (ui.md order)", async () => {
        const onEdit = vi.fn(() => expect(screen.queryByRole("menu")).toBeNull());
        renderActions({ onEdit, onStatus: vi.fn(), onAddRmRole: vi.fn(), onResync: vi.fn(), onDelete: vi.fn() });

        const row = within(screen.getAllByRole("row")[1]);
        const trigger = row.getByRole("button", { name: "Pilih Aksi untuk FG-001" });
        expect(row.getAllByRole("button")).toEqual([trigger]);

        const menu = within(await openMenu(trigger));
        expect(labels(menu)).toEqual(["Ubah", "Ubah status", "Tambah peran RM", "Sinkronkan Sheet", "Pindahkan ke Sampah"]);
        const remove = menu.getByRole("menuitem", { name: "Pindahkan ke Sampah" });
        expect(menu.getByRole("separator").nextElementSibling).toBe(remove);
        fireEvent.click(menu.getByRole("menuitem", { name: "Ubah" }));
        await waitFor(() => expect(onEdit).toHaveBeenCalledExactlyOnceWith("fg-1", trigger.id));
    });

    test("lists the status choices as Aktif, New Launching, Discontinue without the current one", async () => {
        const onStatus = vi.fn();
        renderActions({ onStatus });
        const trigger = screen.getByRole("button", { name: "Pilih Aksi untuk FG-001" });

        fireEvent.click(within(await openMenu(trigger)).getByRole("menuitem", { name: "Ubah status" }));
        const submenu = await screen.findAllByRole("menuitem");
        const names = submenu.map((item) => item.textContent?.trim());
        expect(names).toContain("New Launching");
        expect(names).toContain("Discontinue");
        expect(names).not.toContain("Pending");
        expect(names).not.toContain("Favorit");
        fireEvent.click(screen.getByRole("menuitem", { name: "New Launching" }));
        expect(onStatus).toHaveBeenCalledExactlyOnceWith("fg-1", "NEW_LAUNCHING");
    });

    test("hides Tambah peran RM when the RM role is active or the key is missing", async () => {
        renderActions({ onEdit: vi.fn(), onAddRmRole: vi.fn(), onRemoveRmRole: vi.fn() }, dualRole);
        const trigger = screen.getByRole("button", { name: "Pilih Aksi untuk FG-001" });
        expect(labels(within(await openMenu(trigger)))).toEqual(["Ubah", "Hapus peran RM"]);
    });

    test("hides Hapus peran RM for a FG-only item and without the rm:delete callback", async () => {
        renderActions({ onEdit: vi.fn(), onRemoveRmRole: vi.fn() });
        const trigger = screen.getByRole("button", { name: "Pilih Aksi untuk FG-001" });
        expect(labels(within(await openMenu(trigger)))).toEqual(["Ubah"]);
    });

    test("hides role actions without their keys", async () => {
        renderActions({ onEdit: vi.fn(), onDelete: vi.fn() });
        const trigger = screen.getByRole("button", { name: "Pilih Aksi untuk FG-001" });
        expect(labels(within(await openMenu(trigger)))).toEqual(["Ubah", "Pindahkan ke Sampah"]);
    });

    test("Tambah peran RM hands the row to the caller", async () => {
        const onAddRmRole = vi.fn();
        renderActions({ onAddRmRole });
        const trigger = screen.getByRole("button", { name: "Pilih Aksi untuk FG-001" });

        fireEvent.click(within(await openMenu(trigger)).getByRole("menuitem", { name: "Tambah peran RM" }));

        await waitFor(() => expect(onAddRmRole).toHaveBeenCalledExactlyOnceWith(product, trigger.id));
    });

    test("Hapus peran RM confirms with the ui.md text and then removes the role", async () => {
        const onRemoveRmRole = vi.fn().mockResolvedValue(undefined);
        renderActions({ onRemoveRmRole }, dualRole);
        const trigger = screen.getByRole("button", { name: "Pilih Aksi untuk FG-001" });

        fireEvent.click(within(await openMenu(trigger)).getByRole("menuitem", { name: "Hapus peran RM" }));
        const dialog = await screen.findByRole("dialog", { name: "Hapus peran RM?" });
        expect(dialog.textContent).toContain("Hapus peran RM dari Produk Uji? Barang tetap ada di Daftar Produk.");
        expect(onRemoveRmRole).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(onRemoveRmRole).toHaveBeenCalledExactlyOnceWith("fg-1");
    });

    test("confirms the Sampah move of a FG-only item and restores focus after cancel", async () => {
        const onDelete = vi.fn().mockResolvedValue(undefined);
        renderActions({ onEdit: vi.fn(), onStatus: vi.fn(), onDelete });
        const trigger = screen.getByRole("button", { name: "Pilih Aksi untuk FG-001" });

        fireEvent.click(within(await openMenu(trigger)).getByRole("menuitem", { name: "Pindahkan ke Sampah" }));
        const dialog = await screen.findByRole("dialog", { name: "Pindahkan FG-001 ke Sampah?" });
        expect(dialog.textContent).not.toContain("Daftar RM");
        expect(onDelete).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(document.activeElement).toBe(trigger));
        expect(onDelete).not.toHaveBeenCalled();

        fireEvent.click(within(await openMenu(trigger)).getByRole("menuitem", { name: "Pindahkan ke Sampah" }));
        const reopened = await screen.findByRole("dialog", { name: "Pindahkan FG-001 ke Sampah?" });
        fireEvent.click(within(reopened).getByRole("button", { name: "Pindahkan ke Sampah" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(onDelete).toHaveBeenCalledExactlyOnceWith("fg-1");
    });

    test("asks about both menus when a dual-role item goes to Sampah", async () => {
        renderActions({ onDelete: vi.fn() }, dualRole);
        const trigger = screen.getByRole("button", { name: "Pilih Aksi untuk FG-001" });

        fireEvent.click(within(await openMenu(trigger)).getByRole("menuitem", { name: "Pindahkan ke Sampah" }));
        const dialog = await screen.findByRole("dialog", { name: "Pindahkan FG-001 ke Sampah?" });
        expect(dialog.textContent).toContain("Barang ini juga ada di Daftar RM. Pindahkan ke Sampah dari kedua menu?");
    });

    test("offers only permitted actions in the menu", async () => {
        const onDelete = vi.fn();
        renderActions({ onDelete });

        const row = within(screen.getAllByRole("row")[1]);
        const trigger = row.getByRole("button", { name: "Pilih Aksi untuk FG-001" });
        expect(row.getAllByRole("button")).toEqual([trigger]);
        const menu = within(await openMenu(trigger));
        const remove = menu.getByRole("menuitem", { name: "Pindahkan ke Sampah" });
        expect(menu.getAllByRole("menuitem")).toEqual([remove]);
        expect(menu.queryByRole("separator")).toBeNull();

        fireEvent.click(remove);
        expect(await screen.findByRole("dialog", { name: "Pindahkan FG-001 ke Sampah?" })).toBeTruthy();
        expect(onDelete).not.toHaveBeenCalled();
    });
});
