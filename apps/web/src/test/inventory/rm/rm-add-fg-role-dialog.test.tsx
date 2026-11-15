/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { ApiClientError } from "@/lib/api";

const addFgRole = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));

vi.mock("@/features/inventory/rm/use.rm", () => ({
    useActionRMRole: () => ({ addFgRole, removeFgRole: { mutateAsync: vi.fn(), isPending: false } }),
}));

import { AddFgRoleDialog } from "@/features/inventory/rm/components/rm-add-fg-role-dialog";

const item = { slug: "rm-1", sku: "RM-001", name: "Bahan Uji" };

function renderDialog(onOpenChange = vi.fn()) {
    render(<Provider store={createStore()}><AddFgRoleDialog item={item} onOpenChange={onOpenChange} /></Provider>);
    return { onOpenChange };
}

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("AddFgRoleDialog (ui.md: Tambah peran FG)", () => {
    it("shows the item name in the title and asks Ukuran and Gender only", () => {
        renderDialog();
        expect(screen.getByRole("dialog", { name: "Tambah peran FG — Bahan Uji" })).toBeTruthy();
        expect(screen.getByLabelText("Ukuran")).toBeTruthy();
        expect(screen.getByRole("combobox", { name: "Gender" })).toBeTruthy();
        expect(screen.queryByLabelText(/Stok minimum/i)).toBeNull();
        expect(screen.getByRole("button", { name: "Batal" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Tambah" })).toBeTruthy();
    });

    it("adds the role with the entered size and the default gender, then closes", async () => {
        addFgRole.mutateAsync.mockResolvedValueOnce({ slug: "rm-1", sku: "RM-001", name: "Bahan Uji", status: "ACTIVE", roles: ["FG", "RM"] });
        const { onOpenChange } = renderDialog();

        fireEvent.change(screen.getByLabelText("Ukuran"), { target: { value: "50" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

        await waitFor(() => expect(addFgRole.mutateAsync).toHaveBeenCalledExactlyOnceWith({ slug: "rm-1", body: { size: 50, gender: "UNISEX" } }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false));
    });

    it("rejects an empty size before it sends a request", async () => {
        const { onOpenChange } = renderDialog();

        fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

        expect(await screen.findByText(/Ukuran/, { selector: "p, span, [role='alert']" })).toBeTruthy();
        expect(addFgRole.mutateAsync).not.toHaveBeenCalled();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("keeps the dialog open and shows a 422 detail at the field", async () => {
        addFgRole.mutateAsync.mockRejectedValueOnce(
            new ApiClientError(422, "Validasi gagal", { details: [{ path: "size", message: "Ukuran tidak tersedia" }] }),
        );
        const { onOpenChange } = renderDialog();

        fireEvent.change(screen.getByLabelText("Ukuran"), { target: { value: "50" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

        expect(await screen.findByText("Ukuran tidak tersedia")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("keeps the dialog open on a 409; the hook shows the toast", async () => {
        addFgRole.mutateAsync.mockRejectedValueOnce(new ApiClientError(409, "Peran FG sudah aktif.", { code: "ITEM_ROLE_ACTIVE" }));
        const { onOpenChange } = renderDialog();

        fireEvent.change(screen.getByLabelText("Ukuran"), { target: { value: "30" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

        await waitFor(() => expect(addFgRole.mutateAsync).toHaveBeenCalledTimes(1));
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("renders nothing when no item is chosen", () => {
        render(<Provider store={createStore()}><AddFgRoleDialog item={null} onOpenChange={vi.fn()} /></Provider>);
        expect(screen.queryByRole("dialog")).toBeNull();
    });
});
