/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DataTable } from "@/components/ui/table/data";
import { RMColumns } from "@/features/inventory/rm/components/table/columns";
import { ResponseRMSchema, type ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";

const base = {
    slug: "rm-1",
    sku: "RM001",
    name: "Bahan Uji",
    status: "ACTIVE",
    roles: ["RM"],
    min_stock: null,
    unit: "PCS",
    raw_mat_category: null,
    updated_by: null,
    created_at: new Date("2026-11-01"),
    updated_at: null,
    deleted_at: null,
    is_others: false,
    z_value: null,
};
const material = ResponseRMSchema.parse(base);
const dualRole = ResponseRMSchema.parse({ ...base, roles: ["FG", "RM"] });

function renderActions(actions: Omit<Parameters<typeof RMColumns>[0], "onSort">, row: ResponseRMDTO = material, canEdit = true) {
    render(<DataTable columns={RMColumns({ ...actions, onSort: vi.fn() }).filter(({ id }) => id === "actions")}
        data={[{ ...row, can_edit: canEdit }]} page={1} pageSize={25} total={1}
        onPageChange={vi.fn()} onPageSizeChange={vi.fn()} renderToolbar={() => null} virtualize={false} />);
}

async function openMenu() {
    const row = within(screen.getAllByRole("row")[1]);
    const trigger = row.getByRole("button", { name: "Pilih Aksi untuk Bahan Uji" });
    expect(row.getAllByRole("button")).toEqual([trigger]);
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    return { trigger, menu: within(await screen.findByRole("menu")) };
}

const labels = (menu: ReturnType<typeof within>) => menu.getAllByRole("menuitem").map((item: HTMLElement) => item.textContent?.trim());

describe("RM row actions", () => {
    beforeEach(() => {
        vi.stubGlobal("ResizeObserver", class {
            observe() {}
            unobserve() {}
            disconnect() {}
        });
    });
    afterEach(() => vi.unstubAllGlobals());

    test("follows the ui.md order and separates Sampah in one menu", async () => {
        const onEdit = vi.fn();
        renderActions({ onEdit, onStatus: vi.fn(), onAddFgRole: vi.fn(), onResync: vi.fn(), onDelete: vi.fn() });
        const { menu, trigger } = await openMenu();
        expect(labels(menu)).toEqual(["Ubah", "Ubah status", "Tambah peran FG", "Sinkronkan Sheet", "Pindahkan ke Sampah"]);
        expect(menu.getByRole("separator").nextElementSibling).toBe(menu.getByRole("menuitem", { name: "Pindahkan ke Sampah" }));
        fireEvent.click(menu.getByRole("menuitem", { name: "Ubah" }));
        await waitFor(() => expect(onEdit).toHaveBeenCalledExactlyOnceWith("rm-1", trigger.id));
    });

    test("omits Ubah for a row that does not allow it", async () => {
        renderActions({ onEdit: vi.fn(), onDelete: vi.fn() }, material, false);
        const { menu } = await openMenu();
        expect(labels(menu)).toEqual(["Pindahkan ke Sampah"]);
        expect(menu.queryByRole("separator")).toBeNull();
    });

    test("lists the status choices without the current one and without Pending or Favorit", async () => {
        const onStatus = vi.fn();
        renderActions({ onStatus });
        const { menu } = await openMenu();
        fireEvent.click(menu.getByRole("menuitem", { name: "Ubah status" }));
        const names = (await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim());
        expect(names).toContain("New Launching");
        expect(names).toContain("Discontinue");
        expect(names).not.toContain("Aktif");
        expect(names).not.toContain("Pending");
        fireEvent.click(screen.getByRole("menuitem", { name: "Discontinue" }));
        expect(onStatus).toHaveBeenCalledExactlyOnceWith("rm-1", "DISCONTINUE");
    });

    test("hides Tambah peran FG when the FG role is active, and Hapus peran FG for an RM-only item", async () => {
        renderActions({ onEdit: vi.fn(), onAddFgRole: vi.fn(), onRemoveFgRole: vi.fn() }, dualRole);
        expect(labels((await openMenu()).menu)).toEqual(["Ubah", "Hapus peran FG"]);
    });

    test("hides Hapus peran FG for an RM-only item", async () => {
        renderActions({ onEdit: vi.fn(), onRemoveFgRole: vi.fn() });
        expect(labels((await openMenu()).menu)).toEqual(["Ubah"]);
    });

    test("hides the role actions without their callbacks (no fg:write or fg:delete key)", async () => {
        renderActions({ onEdit: vi.fn(), onDelete: vi.fn() }, dualRole);
        expect(labels((await openMenu()).menu)).toEqual(["Ubah", "Pindahkan ke Sampah"]);
    });

    test("Tambah peran FG hands the row to the caller", async () => {
        const onAddFgRole = vi.fn();
        renderActions({ onAddFgRole });
        const { menu, trigger } = await openMenu();
        fireEvent.click(menu.getByRole("menuitem", { name: "Tambah peran FG" }));
        await waitFor(() => expect(onAddFgRole).toHaveBeenCalledOnce());
        expect(onAddFgRole.mock.calls[0]).toEqual([expect.objectContaining({ slug: "rm-1", sku: "RM001", name: "Bahan Uji" }), trigger.id]);
    });

    test("Hapus peran FG confirms with the ui.md text, then removes the role", async () => {
        const onRemoveFgRole = vi.fn().mockResolvedValue(undefined);
        renderActions({ onRemoveFgRole }, dualRole);
        const { menu } = await openMenu();
        fireEvent.click(menu.getByRole("menuitem", { name: "Hapus peran FG" }));
        const dialog = await screen.findByRole("dialog", { name: "Hapus peran FG?" });
        expect(dialog.textContent).toContain("Hapus peran FG dari Bahan Uji? Barang tetap ada di Daftar RM.");
        expect(onRemoveFgRole).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(onRemoveFgRole).toHaveBeenCalledExactlyOnceWith("rm-1");
    });

    test("confirms the Sampah move of an RM-only item with the item name", async () => {
        const onDelete = vi.fn().mockResolvedValue(undefined);
        renderActions({ onDelete });
        const { menu, trigger } = await openMenu();
        fireEvent.click(menu.getByRole("menuitem", { name: "Pindahkan ke Sampah" }));
        const dialog = await screen.findByRole("dialog", { name: "Pindahkan RM001 ke Sampah?" });
        expect(dialog.textContent).not.toContain("Daftar Produk");
        fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(document.activeElement).toBe(trigger));
        expect(onDelete).not.toHaveBeenCalled();

        const reopened = await openMenu();
        fireEvent.click(reopened.menu.getByRole("menuitem", { name: "Pindahkan ke Sampah" }));
        const confirm = await screen.findByRole("dialog", { name: "Pindahkan RM001 ke Sampah?" });
        fireEvent.click(within(confirm).getByRole("button", { name: "Pindahkan ke Sampah" }));
        await waitFor(() => expect(onDelete).toHaveBeenCalledExactlyOnceWith("rm-1"));
    });

    test("asks about both menus when a dual-role item goes to Sampah", async () => {
        renderActions({ onDelete: vi.fn() }, dualRole);
        const { menu } = await openMenu();
        fireEvent.click(menu.getByRole("menuitem", { name: "Pindahkan ke Sampah" }));
        const dialog = await screen.findByRole("dialog", { name: "Pindahkan RM001 ke Sampah?" });
        expect(dialog.textContent).toContain("Barang ini juga ada di Daftar Produk. Pindahkan ke Sampah dari kedua menu?");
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

    test("shows no role or status action in Trash mode", async () => {
        renderActions({ isTrashMode: true, onRestore: vi.fn(), onStatus: vi.fn(), onAddFgRole: vi.fn(), onRemoveFgRole: vi.fn() }, dualRole);
        expect(labels((await openMenu()).menu)).toEqual(["Pulihkan"]);
    });
});
