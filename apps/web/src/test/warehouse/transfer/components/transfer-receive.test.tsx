/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import { createStore } from "jotai/vanilla";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TransferReceive } from "@/features/warehouse/transfer/components/transfer-receive";
import { ApiClientError } from "@/lib/api";

const mutation = vi.hoisted(() => vi.fn());
const navigate = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ pending: false, detailError: false, refreshError: false, version: 1, free: 2, blocker: undefined as undefined | { shouldBlockFn: () => boolean }, blockerStatus: "idle" as "idle" | "blocked", proceed: vi.fn(), reset: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate, useBlocker: (options: typeof state.blocker) => { state.blocker = options; return { status: state.blockerStatus, proceed: state.proceed, reset: state.reset }; }, Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a> }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: (title: string) => { document.title = title; } }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
  useTransferDetail: () => state.detailError ? ({ isPending: false, isError: true, refetch: vi.fn() }) : ({ data: { slug: "trf-a", document_number: "TRF-001", version: state.version, entity_type: "FG", source_warehouse: { name: "Gudang A" }, destination_warehouse: { name: "Gudang B" }, items: [{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang A" }, stock_condition: "GOOD", sent_qty: 5, received_qty: 1, free_qty: state.free }] }, isPending: false, isError: state.refreshError, refetch: vi.fn() }),
  useActionTransferReceive: () => ({ mutateAsync: mutation, isPending: state.pending }),
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); state.pending = false; state.detailError = false; state.refreshError = false; state.blockerStatus = "idle"; state.version = 1; state.free = 2; });

function renderReceive(allowed: boolean) {
  const store = createStore();
  store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: allowed ? [PERMISSIONS.warehouse.transferReceive] : [], profile: { first_name: "Staff", last_name: null, photo: null } });
  const view = render(<Provider store={store}><TransferReceive slug="trf-a" /></Provider>);
  return { ...view, refresh: () => view.rerender(<Provider store={store}><TransferReceive slug="trf-a" /></Provider>) };
}

describe("TransferReceive permissions", () => {
  it("sets receive fallback title and shows standard retry error on load failure", () => {
    state.detailError = true;
    renderReceive(true);
    expect(document.title).toBe("Catat Penerimaan");
    expect(screen.getByRole("alert").textContent).toContain("Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.");
    expect(screen.getByRole("alert").getAttribute("data-slot")).toBe("alert");
    expect(screen.getByRole("button", { name: "Coba Lagi" })).toBeDefined();
    expect(screen.queryByText("Failed to fetch")).toBeNull();
  });
  it("hides receipt action without receive permission", () => {
    renderReceive(false);
    expect(document.title).toBe("Catat Penerimaan: TRF-001");
    expect(screen.queryByRole("button", { name: "Simpan Penerimaan" })).toBeNull();
  });

  it("keeps edited input and the leave dialog when a refresh fails", () => {
    const view = renderReceive(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah diterima Barang A" }), { target: { value: "1" } });
    expect(state.blocker?.shouldBlockFn()).toBe(true);
    state.refreshError = true;
    state.blockerStatus = "blocked";
    view.refresh();
    expect((screen.getByRole("spinbutton", { name: "Jumlah diterima Barang A", hidden: true }) as HTMLInputElement).value).toBe("1");
    expect(screen.getByRole("dialog", { name: "Buang perubahan?" })).toBeTruthy();
  });

  it("suggests the remaining quantity and calculates the difference", () => {
    renderReceive(true);
    const quantity = screen.getByRole("spinbutton", { name: "Jumlah diterima Barang A" }) as HTMLInputElement;
    expect(quantity.value).toBe("2");
    fireEvent.change(quantity, { target: { value: "1" } });
    expect(screen.getByText("Selisih: 1")).toBeTruthy();
  });

  it("keeps edited values when a newer version arrives and blocks saving", () => {
    const view = renderReceive(true);
    const quantity = screen.getByRole("spinbutton", { name: "Jumlah diterima Barang A" }) as HTMLInputElement;
    fireEvent.change(quantity, { target: { value: "1" } });
    state.version = 2;
    view.refresh();
    expect(quantity.value).toBe("1");
    expect(screen.getByText(/Data transfer berubah/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Simpan Penerimaan" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("accepts a quantity up to free difference and submits receipt payload", async () => {
    mutation.mockResolvedValue({ slug: "trf-a" });
    renderReceive(true);
    const quantity = screen.getByRole("spinbutton", { name: "Jumlah diterima Barang A" });
    expect(quantity.getAttribute("max")).toBe("2");
    fireEvent.change(quantity, { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Penerimaan" }));
    await waitFor(() => expect(mutation).toHaveBeenCalledWith({ expected_version: 1, items: [{ line_id: "00000000-0000-4000-8000-000000000001", qty: 2 }] }));
  });

  it("blocks quantities above the free difference", async () => {
    renderReceive(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah diterima Barang A" }), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Penerimaan" }));
    await waitFor(() => expect(screen.getByText("Jumlah tidak boleh melebihi 2")).toBeDefined());
    expect(mutation).not.toHaveBeenCalled();
  });

  it("maps a server field error to receive quantity", async () => {
    mutation.mockRejectedValueOnce(new ApiClientError(400, "Invalid", { details: [{ path: ["items", 0, "qty"], message: "Jumlah ditolak server" }] }));
    renderReceive(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah diterima Barang A" }), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Penerimaan" }));
    await waitFor(() => expect(screen.getByText("Jumlah ditolak server")).toBeDefined());
  });

  it("disables receipt submission while mutation is pending", () => {
    state.pending = true;
    renderReceive(true);
    expect((screen.getByRole("button", { name: "Menyimpan..." }) as HTMLButtonElement).disabled).toBe(true);
  });
});
