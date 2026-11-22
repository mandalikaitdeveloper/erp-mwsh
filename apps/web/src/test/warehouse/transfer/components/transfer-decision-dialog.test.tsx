/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TransferDecisionDialog } from "@/features/warehouse/transfer/components/transfer-decision-dialog";
import { TransferResolutionDialog } from "@/features/warehouse/transfer/components/transfer-resolution-dialog";
import { ApiClientError } from "@/lib/api";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("transfer decision dialogs", () => {
  it("shows non-reason API details in root alert when dialog has no reason field", async () => {
    const confirm = vi.fn().mockRejectedValue(new ApiClientError(422, "Invalid", { details: [{ path: ["items", 0], message: "Jumlah ditolak server" }, { path: ["expected_version"], message: "Versi sudah berubah" }] }));
    render(<TransferDecisionDialog open title="Kirim TRF-1?" confirmLabel="Kirim" onOpenChange={vi.fn()} onConfirm={confirm} />);
    fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Jumlah ditolak server · Versi sudah berubah"));
  });

  it("requires reason before confirming reject or cancel", async () => {
    const confirm = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();
    render(<TransferDecisionDialog open title="Batalkan Transfer Stok" requiresReason summary="TRF-001 · 5 barang disiapkan" onOpenChange={onOpenChange} onConfirm={confirm} />);
    expect(screen.getByText("TRF-001 · 5 barang disiapkan")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(screen.getByText("Alasan wajib diisi")).toBeDefined());
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox", { name: "Alasan*" }), { target: { value: "Salah gudang" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith({ reason: "Salah gudang" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("enforces difference quantity and reason before resolution", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();
    render(<TransferResolutionDialog open lineId="00000000-0000-4000-8000-000000000001" itemName="Barang A" entityType="RM" maximum={2} onOpenChange={onOpenChange} onSave={save} />);
    const qty = screen.getByRole("spinbutton", { name: "Jumlah*" });
    expect(qty.getAttribute("max")).toBe("2");
    expect(screen.getByRole("button", { name: "Retur" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Kehilangan" }));
    expect(screen.getByRole("button", { name: "Kehilangan" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Kehilangan" }).className).toContain("border-primary");
    fireEvent.click(screen.getByRole("button", { name: "Retur" }));
    fireEvent.change(qty, { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(screen.getByText("Jumlah tidak boleh melebihi 2")).toBeDefined());
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(qty, { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(screen.getByText("Alasan wajib diisi")).toBeDefined());
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox", { name: "Alasan*" }), { target: { value: "Dikembalikan" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ line_id: "00000000-0000-4000-8000-000000000001", kind: "RETURN", qty: 2, reason: "Dikembalikan" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
