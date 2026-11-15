/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";

const hooks = vi.hoisted(() => ({
    create: { mutateAsync: vi.fn(), isPending: false },
    update: { mutateAsync: vi.fn(), isPending: false },
}));
vi.mock("@/features/purchase/general-item/use.general-item", () => ({
    useFormGeneralItem: () => ({ create: hooks.create, update: hooks.update }),
}));

import { GeneralItemFormDialog } from "@/features/purchase/general-item/components/general-item-form-dialog";

const row = {
    slug: "kertas-a4", sku: "GEN-1", name: "Kertas A4", status: "ACTIVE" as const, unit: "RIM",
    category: { slug: "atk", name: "ATK" }, updated_by: null,
    created_at: new Date("2026-11-01T00:00:00Z"), updated_at: new Date("2026-11-01T00:00:00Z"), deleted_at: null,
};

function fill(label: RegExp, value: string) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
});

describe("GeneralItemFormDialog (DS-F04, FF06)", () => {
    it("creates with the converted body and closes after success", async () => {
        hooks.create.mutateAsync.mockResolvedValueOnce(row);
        const onOpenChange = vi.fn();
        render(<GeneralItemFormDialog open onOpenChange={onOpenChange} item={null} />);

        fill(/^SKU/, "GEN-1");
        fill(/^Nama/, "Kertas A4");
        fill(/^Satuan/, "RIM");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(hooks.create.mutateAsync.mock.calls).toEqual([[{ sku: "GEN-1", name: "Kertas A4", unit: "RIM", category: null, status: "ACTIVE" }]]);
    });

    it("shows the Indonesian text of a taken SKU at the sku field and stays open (409)", async () => {
        hooks.create.mutateAsync.mockRejectedValueOnce(new ApiClientError(409, "dup", { code: "ITEM_SKU_TAKEN" }));
        const onOpenChange = vi.fn();
        render(<GeneralItemFormDialog open onOpenChange={onOpenChange} item={null} />);

        fill(/^SKU/, "GEN-1");
        fill(/^Nama/, "Kertas A4");
        fill(/^Satuan/, "RIM");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText("SKU sudah dipakai barang lain.")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("maps a 422 detail onto its field", async () => {
        hooks.create.mutateAsync.mockRejectedValueOnce(new ApiClientError(422, "invalid", { details: [{ path: ["unit"], message: "Satuan tidak dikenal" }] }));
        render(<GeneralItemFormDialog open onOpenChange={vi.fn()} item={null} />);

        fill(/^SKU/, "GEN-2");
        fill(/^Nama/, "Pulpen");
        fill(/^Satuan/, "XX");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText("Satuan tidak dikenal")).toBeTruthy();
    });

    it("blocks submit with an Indonesian message when required fields are empty", async () => {
        render(<GeneralItemFormDialog open onOpenChange={vi.fn()} item={null} />);

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText("SKU wajib diisi")).toBeTruthy();
        expect(screen.getByText("Nama wajib diisi")).toBeTruthy();
        expect(hooks.create.mutateAsync).not.toHaveBeenCalled();
    });

    it("opens the edit form from the row and sends PATCH data through update", async () => {
        hooks.update.mutateAsync.mockResolvedValueOnce(row);
        render(<GeneralItemFormDialog open onOpenChange={vi.fn()} item={row} />);

        expect((screen.getByLabelText(/^SKU/) as HTMLInputElement).value).toBe("GEN-1");
        expect((screen.getByLabelText(/^Kategori/) as HTMLInputElement).value).toBe("ATK");
        fill(/^Nama/, "Kertas A3");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(hooks.update.mutateAsync).toHaveBeenCalledTimes(1));
        expect(hooks.update.mutateAsync.mock.calls[0]).toEqual([{ slug: "kertas-a4", body: { sku: "GEN-1", name: "Kertas A3", unit: "RIM", category: "ATK", status: "ACTIVE" } }]);
    });
});
