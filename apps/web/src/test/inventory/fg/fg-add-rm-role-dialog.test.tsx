/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { ApiClientError } from "@/lib/api";

const addRmRole = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));

vi.mock("@/features/inventory/fg/use.fg", () => ({
    useActionFGRole: () => ({ addRmRole, removeRmRole: { mutateAsync: vi.fn(), isPending: false } }),
}));

import { AddRmRoleDialog } from "@/features/inventory/fg/components/fg-add-rm-role-dialog";

const item = { slug: "fg-1", sku: "FG-001", name: "Produk Uji" };

function renderDialog(onOpenChange = vi.fn()) {
    const store = createStore();
    render(<Provider store={store}><AddRmRoleDialog item={item} onOpenChange={onOpenChange} /></Provider>);
    return { onOpenChange, store };
}

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("AddRmRoleDialog (ui.md: Tambah peran RM)", () => {
    it("shows the item name in the title and asks only the minimum stock", () => {
        renderDialog();
        expect(screen.getByRole("dialog", { name: "Tambah peran RM — Produk Uji" })).toBeTruthy();
        expect(screen.getByLabelText("Stok minimum")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Batal" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Tambah" })).toBeTruthy();
        expect(screen.queryByLabelText(/Barcode/i)).toBeNull();
    });

    it("adds the role with the entered minimum stock and closes on success", async () => {
        addRmRole.mutateAsync.mockResolvedValueOnce({ slug: "fg-1", sku: "FG-001", name: "Produk Uji", status: "ACTIVE", roles: ["FG", "RM"] });
        const { onOpenChange } = renderDialog();

        fireEvent.change(screen.getByLabelText("Stok minimum"), { target: { value: "5" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

        await waitFor(() => expect(addRmRole.mutateAsync).toHaveBeenCalledExactlyOnceWith({ slug: "fg-1", body: { min_stock: 5 } }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false));
    });

    it("rejects a negative minimum stock before it sends a request", async () => {
        const { onOpenChange } = renderDialog();

        fireEvent.change(screen.getByLabelText("Stok minimum"), { target: { value: "-1" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

        expect(await screen.findByText("Stok minimum tidak boleh negatif")).toBeTruthy();
        expect(addRmRole.mutateAsync).not.toHaveBeenCalled();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("keeps the dialog open and shows a 422 detail at the field", async () => {
        addRmRole.mutateAsync.mockRejectedValueOnce(
            new ApiClientError(422, "Validasi gagal", { details: [{ path: "min_stock", message: "Stok minimum maksimal 2 angka desimal" }] }),
        );
        const { onOpenChange } = renderDialog();

        fireEvent.change(screen.getByLabelText("Stok minimum"), { target: { value: "5" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

        expect(await screen.findByText("Stok minimum maksimal 2 angka desimal")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("keeps the dialog open on a 409; the hook shows the toast", async () => {
        addRmRole.mutateAsync.mockRejectedValueOnce(new ApiClientError(409, "Peran RM sudah aktif.", { code: "ITEM_ROLE_ACTIVE" }));
        const { onOpenChange } = renderDialog();

        fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

        await waitFor(() => expect(addRmRole.mutateAsync).toHaveBeenCalledTimes(1));
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("renders nothing when no item is chosen", () => {
        render(<Provider store={createStore()}><AddRmRoleDialog item={null} onOpenChange={vi.fn()} /></Provider>);
        expect(screen.queryByRole("dialog")).toBeNull();
    });
});
