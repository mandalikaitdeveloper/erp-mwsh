/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { TransferPrepare } from "@/features/warehouse/transfer/components/transfer-prepare";
import { ApiClientError } from "@/lib/api";
import { formatWib } from "@/lib/utils";

const requestSend = vi.fn();
const prepare = vi.fn();
const navigate = vi.fn();
const state = vi.hoisted(() => ({ preparePending: false, requestPending: false, rejected: false, approvedAfterReject: false, detailError: false, status: "PACKING_LIST", itemDomain: false }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate, Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a> }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: (title: string) => { document.title = title; } }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
  useTransferDetail: () => state.detailError ? ({ isPending: false, isError: true, refetch: vi.fn() }) : ({ data: { slug: "trf-a", document_number: "TRF-001", version: 4, entity_type: "FG", stock_domain: state.itemDomain ? "ITEM" : "LEGACY", status: state.status, source_warehouse: { name: "Gudang A" }, destination_warehouse: { name: "Gudang B" }, items: [{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang A" }, stock_condition: "GOOD", requested_qty: 5, reserved_qty: 4, prepared_qty: 3 }], timeline: state.rejected ? [{ action: "REJECT_SEND", reason: "Jumlah perlu diperbaiki", actor: { name: "Supervisor" }, created_at: "2026-01-01T00:00:00Z" }, ...(state.approvedAfterReject ? [{ action: "APPROVE_SEND", reason: null, actor: { name: "Manager" }, created_at: "2026-01-02T00:00:00Z" }] : [])] : [] }, isPending: false, isError: false }),
  useActionTransferPrepare: () => ({ mutateAsync: prepare, isPending: state.preparePending }),
  useActionTransferRequestSend: () => ({ mutateAsync: requestSend, isPending: state.requestPending }),
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); state.preparePending = false; state.requestPending = false; state.rejected = false; state.approvedAfterReject = false; state.detailError = false; state.status = "PACKING_LIST"; state.itemDomain = false; });

function renderPrepare(allowed: boolean) {
  const store = createStore();
  store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: allowed ? [PERMISSIONS.warehouse.transferPrepare] : [], profile: { first_name: "Staff", last_name: null, photo: null } });
  return render(<Provider store={store}><TransferPrepare slug="trf-a" /></Provider>);
}

describe("TransferPrepare", () => {
  it("caps item preparation at Dipesan", async () => { state.itemDomain = true; renderPrepare(true); expect(screen.getByRole("columnheader", { name: "Dipesan" })).toBeDefined(); expect(screen.getByRole("row", { name: /Barang A/ }).querySelectorAll("td")[3]?.textContent).toBe("4"); fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah disiapkan Barang A" }), { target: { value: "5" } }); fireEvent.click(screen.getByRole("button", { name: "Simpan Persiapan" })); await waitFor(() => expect(screen.getByText("Melebihi jumlah dipesan (4)")).toBeDefined()); expect(prepare).not.toHaveBeenCalled(); });
  it("sets prepare title and shows standard retry error on load failure", () => {
    state.detailError = true;
    renderPrepare(true);
    expect(document.title).toBe("Siapkan Barang");
    expect(screen.getByRole("alert").textContent).toContain("Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.");
    expect(screen.getByRole("alert").getAttribute("data-slot")).toBe("alert");
    expect(screen.getByRole("button", { name: "Coba Lagi" })).toBeDefined();
    expect(screen.queryByText("Failed to fetch")).toBeNull();
  });
  it("Simpan dan Ajukan sends prepared quantities in one request-send action", async () => {
    requestSend.mockResolvedValue({ slug: "trf-a" });
    renderPrepare(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah disiapkan Barang A" }), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan dan Ajukan" }));
    await waitFor(() => expect(requestSend).toHaveBeenCalledWith({ items: [{ line_id: "00000000-0000-4000-8000-000000000001", prepared_qty: 4 }], expected_version: 4 }));
    expect(requestSend).toHaveBeenCalledTimes(1);
    expect(prepare).not.toHaveBeenCalled();
  });

  it("shows Good with the success text color", () => {
    renderPrepare(true);
    expect(screen.getByText("Good").className).toContain("text-success");
  });

  it("hides preparation actions without prepare permission", () => {
    renderPrepare(false);
    expect(document.title).toBe("Siapkan Barang: TRF-001");
    expect(screen.queryByRole("button", { name: "Simpan Persiapan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Simpan dan Ajukan" })).toBeNull();
  });

  it("saves preparation quantities and shows rejected reason alert", async () => {
    prepare.mockResolvedValue({ slug: "trf-a" });
    state.rejected = true;
    state.status = "PREPARED";
    renderPrepare(true);
    expect(screen.getByText(/Persetujuan ditolak: Jumlah perlu diperbaiki/)).toBeDefined();
    expect(screen.getByText(/Supervisor/)).toBeDefined();
    expect(screen.getByRole("alert").textContent).toContain(formatWib("2026-01-01T00:00:00Z"));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah disiapkan Barang A" }), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Persiapan" }));
    await waitFor(() => expect(prepare).toHaveBeenCalledWith({ expected_version: 4, items: [{ line_id: "00000000-0000-4000-8000-000000000001", prepared_qty: 4 }] }));
  });

  it("hides stale rejection when a later approval exists", () => {
    state.rejected = true;
    state.approvedAfterReject = true;
    state.status = "PREPARED";
    renderPrepare(true);
    expect(screen.queryByText(/Persetujuan ditolak/)).toBeNull();
  });

  it("hides rejection alert when no rejection exists", () => {
    state.status = "PREPARED";
    renderPrepare(true);
    expect(screen.queryByText(/Persetujuan ditolak/)).toBeNull();
  });

  it("maps server field errors and prevents zero and over-request quantities", async () => {
    prepare.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", { details: [{ path: ["items", 0, "prepared_qty"], message: "Jumlah ditolak server" }] }));
    renderPrepare(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah disiapkan Barang A" }), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Persiapan" }));
    await waitFor(() => expect(screen.getByText("Jumlah ditolak server")).toBeDefined());
  });

  it("rejects quantities above requested amount", async () => {
    renderPrepare(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah disiapkan Barang A" }), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Persiapan" }));
    await waitFor(() => expect(screen.getByText("Jumlah tidak boleh melebihi 5")).toBeDefined());
    expect(prepare).not.toHaveBeenCalled();
  });

  it("accepts the legacy requested amount and caps any larger quantity", async () => {
    prepare.mockResolvedValue({ slug: "trf-a" }); renderPrepare(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah disiapkan Barang A" }), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Persiapan" }));
    expect(await screen.findByText("Jumlah tidak boleh melebihi 5")).toBeDefined();
    expect(prepare.mock.calls).toEqual([]);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah disiapkan Barang A" }), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Persiapan" }));
    await waitFor(() => expect(prepare.mock.calls).toEqual([[{ expected_version: 4, items: [{ line_id: "00000000-0000-4000-8000-000000000001", prepared_qty: 5 }] }]]));
  });

  it("rejects a zero-total preparation", async () => {
    renderPrepare(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah disiapkan Barang A" }), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Persiapan" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeDefined());
    expect(prepare).not.toHaveBeenCalled();
  });

  it("disables prepare actions while either mutation is pending", () => {
    state.preparePending = true;
    renderPrepare(true);
    expect((screen.getByRole("button", { name: "Menyimpan..." }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Simpan dan Ajukan" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    state.preparePending = false;
    state.requestPending = true;
    renderPrepare(true);
    expect((screen.getByRole("button", { name: "Simpan Persiapan" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Mengajukan..." }) as HTMLButtonElement).disabled).toBe(true);
  });
});
