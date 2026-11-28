/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import { createStore } from "jotai";
import type { ReactNode } from "react";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TransferDetail } from "@/features/warehouse/transfer/components/transfer-detail";
import { ApiClientError } from "@/lib/api";

const state = vi.hoisted(() => ({ status: "DRAFT" as string, receiptStatus: "ACCEPTED" as string, sentAt: false, resolutionKind: "LOSS" as "LOSS" | "RETURN", hasDifference: false, coveredDifference: false, fractionalDifference: false, submitted: false, preparedBy: null as string | null, loadError: false, permissions: new Set<string>(), scoped: [] as string[] }));
const mutation = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", async (importOriginal) => ({ ...(await importOriginal<typeof import("@tanstack/react-router")>()), useNavigate: () => vi.fn(), Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a> }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: (title: string) => { document.title = title; } }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
  useTransferDetail: () => state.loadError ? ({ isPending: false, isError: true, refetch: mutation }) : ({ data: { slug: "trf-001", document_number: "TRF-001", entity_type: "FG", status: state.status, version: 1, source_warehouse: { slug: "gudang-a", name: "Gudang A" }, destination_warehouse: { slug: "gudang-b", name: "Gudang B" }, notes: null, send_approval_required: null, sent_by: null, sent_at: state.sentAt ? new Date("2026-01-02") : null, send_posting_group_id: null, cancel_reason: null, cancelled_by: null, cancelled_at: null, created_by: "admin", created_at: new Date("2026-01-01"), updated_at: new Date("2026-01-01"), summary: { line_count: 1, total_requested: 5, total_prepared: state.status === "DRAFT" ? 0 : 5, total_sent: 5, total_open: state.hasDifference || state.coveredDifference ? 2 : 0 }, items: state.hasDifference || state.coveredDifference || state.fractionalDifference ? [{ id: "line-001", item: { slug: "item-a", code: "A-1", name: "Barang A" }, stock_condition: "GOOD", requested_qty: 5, prepared_qty: 5, pending_qty: state.coveredDifference ? 2 : 0, sent_qty: state.fractionalDifference ? 0.3 : 5, received_qty: state.fractionalDifference ? 0.1 : 3, returned_qty: state.fractionalDifference ? 0.2 : 0, lost_qty: 0, free_qty: state.coveredDifference ? 0 : 2 }] : [], receipts: [{ id: "receipt-001", sequence: 1, status: state.receiptStatus, approval_required: true, checked_by: { id: "user-1", email: "a@example.test", name: "Petugas" }, decided_by: null, decided_at: null, reject_reason: null, posting_group_id: null, created_at: new Date("2026-01-02"), items: [] }], resolutions: state.hasDifference ? [{ id: "resolution-001", line_id: "line-001", kind: state.resolutionKind, qty: 2, reason: "Rusak", status: "PENDING", created_at: new Date("2026-01-03") }] : [], timeline: [...(state.submitted ? [{ action: "SUBMIT", actor: { name: "Staff" }, created_at: new Date("2026-01-02") }] : []), ...(state.preparedBy ? [{ action: "PREPARE", actor: { id: state.preparedBy, email: "p@example.test", name: "Penyiap" }, created_at: new Date("2026-01-02") }] : [])] }, isPending: false, isError: false }),
  useActionTransferSubmit: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferRequestSend: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferApproveSend: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferRejectSend: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferSend: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferCancel: () => ({ mutateAsync: mutation, isPending: false }),
  useActionTransferResolveDifference: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferApproveReceipt: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferRejectReceipt: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferApproveLoss: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferRejectLoss: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferConfirmReturn: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferCancelResolution: () => ({ mutateAsync: mutation, isPending: false }),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const store = createStore();
  store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: [...state.permissions, ...state.scoped], profile: { first_name: "Staff", last_name: null, photo: null } });
  const Wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}><Provider store={store}>{children}</Provider></QueryClientProvider>;
  return render(<TransferDetail slug="trf-001" />, { wrapper: Wrapper });
}
afterEach(() => { cleanup(); vi.clearAllMocks(); });
beforeEach(() => { state.status = "DRAFT"; state.receiptStatus = "ACCEPTED"; state.sentAt = false; state.resolutionKind = "LOSS"; state.hasDifference = false; state.coveredDifference = false; state.fractionalDifference = false; state.submitted = false; state.preparedBy = null; state.loadError = false; state.permissions.clear(); state.scoped = ["warehouse:read:gudang-a", "warehouse:read:gudang-b"]; });

describe("TransferDetail", () => {
  it("sets document title and shows standard retry alert on load error", () => {
    state.loadError = true;
    renderPage();
    expect(document.title).toBe("Transfer Stok");
    expect(screen.getByRole("alert").textContent).toContain("Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.");
    expect(screen.getByRole("button", { name: "Coba Lagi" })).toBeDefined();
    expect(screen.queryByText("Failed to fetch")).toBeNull();
  });
  it("sets document title from the loaded transfer number", () => {
    renderPage();
    expect(document.title).toBe("Transfer Stok: TRF-001");
  });
  it("renders an object page header with the number, status pill, route and key facts", () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "TRF-001" })).toBeDefined();
    expect(screen.getByText("Draf")).toBeDefined();
    expect(screen.getByText("Kembali ke Daftar Transfer")).toBeDefined();
    for (const label of ["Dibuat Oleh", "Tanggal", "Dikirim Oleh", "Catatan"]) expect(screen.getByText(label)).toBeDefined();
    const nav = screen.getByRole("navigation", { name: "Bagian Transfer Stok" });
    expect(within(nav).getAllByRole("link").map((link) => link.textContent)).toEqual(["Barang", "Penerimaan", "Riwayat"]);
  });
  it("makes the forward action the one primary action of a Draf transfer", () => {
    state.scoped = ["warehouse:read:gudang-a"];
    state.permissions.add(PERMISSIONS.warehouse.transferWrite);
    renderPage();
    expect(screen.getByRole("button", { name: "Ajukan" }).className).toContain("bg-primary");
    expect(screen.getByRole("link", { name: "Ubah" }).className).not.toContain("bg-primary");
    expect(screen.getByRole("button", { name: "Batalkan" }).className).not.toContain("bg-primary");
  });
  it("shows source action only for source scope and destination action only for destination scope", () => {
    state.status = "IN_TRANSIT";
    state.permissions.add(PERMISSIONS.warehouse.transferReceive);
    state.hasDifference = true;
    state.scoped = [];
    renderPage();
    expect(screen.queryByRole("link", { name: "Catat Penerimaan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Selesaikan Selisih" })).toBeNull();
    cleanup();
    state.scoped = ["warehouse:read:gudang-b"];
    renderPage();
    expect(screen.getByRole("link", { name: "Catat Penerimaan" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Selesaikan Selisih" })).toBeDefined();
    cleanup();
    state.status = "DRAFT";
    state.hasDifference = false;
    state.permissions.clear();
    state.permissions.add(PERMISSIONS.warehouse.transferWrite);
    renderPage();
    expect(screen.queryByRole("button", { name: "Ajukan" })).toBeNull();
    cleanup();
    state.scoped = ["warehouse:read:gudang-a"];
    renderPage();
    expect(screen.getByRole("button", { name: "Ajukan" })).toBeDefined();
  });
  it.each([
    ["DRAFT", PERMISSIONS.warehouse.transferWrite, "Ajukan", "Kirim"],
    ["PACKING_LIST", PERMISSIONS.warehouse.transferPrepare, "Siapkan", "Kirim"],
    ["PREPARED", PERMISSIONS.warehouse.transferPrepare, "Ajukan Persetujuan", "Kirim"],
    ["PENDING_SEND_APPROVAL", PERMISSIONS.warehouse.transferApproveSend, "Setujui", "Kirim"],
    ["READY_TO_SEND", PERMISSIONS.warehouse.transferSend, "Kirim", "Catat Penerimaan"],
    ["IN_TRANSIT", PERMISSIONS.warehouse.transferReceive, "Catat Penerimaan", "Batalkan"],
    ["COMPLETED", PERMISSIONS.warehouse.transferWrite, null, "Batalkan"],
    ["CANCELLED", PERMISSIONS.warehouse.transferWrite, null, "Batalkan"],
  ] as const)("gates %s actions by permission", (status, permission, allowedAction, forbiddenAction) => {
    state.status = status;
    state.permissions.add(permission);
    renderPage();
    if (allowedAction) {
      const role = status === "PACKING_LIST" || status === "IN_TRANSIT" ? "link" : "button";
      expect(screen.getByRole(role, { name: allowedAction })).toBeDefined();
    }
    expect(screen.queryByRole("button", { name: forbiddenAction })).toBeNull();
  });

  it.each([
    ["DRAFT", "Ajukan", "button"], ["PACKING_LIST", "Siapkan", "link"], ["PREPARED", "Ajukan Persetujuan", "button"],
    ["PENDING_SEND_APPROVAL", "Setujui", "button"], ["READY_TO_SEND", "Kirim", "button"], ["IN_TRANSIT", "Catat Penerimaan", "link"],
  ] as const)("hides %s action without its permission", (status, action, role) => {
    state.status = status;
    renderPage();
    expect(screen.queryByRole(role, { name: action })).toBeNull();
  });

  it.each(["DRAFT", "PACKING_LIST", "PREPARED", "PENDING_SEND_APPROVAL", "READY_TO_SEND"] as const)("allows cancellation before send in %s", (status) => {
    state.status = status;
    state.permissions.add(PERMISSIONS.warehouse.transferWrite);
    renderPage();
    expect(screen.getByRole("button", { name: "Batalkan" })).toBeDefined();
  });

  it.each(["IN_TRANSIT", "COMPLETED", "CANCELLED"] as const)("hides cancellation after send or terminal status %s", (status) => {
    state.status = status;
    state.permissions.add(PERMISSIONS.warehouse.transferWrite);
    renderPage();
    expect(screen.queryByRole("button", { name: "Batalkan" })).toBeNull();
  });

  it("shows actions for current status and permission", () => {
    state.permissions.add(PERMISSIONS.warehouse.transferWrite);
    renderPage();
    expect(screen.getByRole("button", { name: "Ajukan" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Kirim" })).toBeNull();
  });

  it("confirms send and cancellation with document and quantity in the question", () => {
    state.status = "READY_TO_SEND";
    state.permissions.add(PERMISSIONS.warehouse.transferSend);
    const { unmount } = renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
    expect(screen.getByRole("heading", { name: "Kirim TRF-001 (5 barang)?" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Kirim" })).toBeDefined();
    unmount();

    state.status = "DRAFT";
    state.permissions.clear();
    state.permissions.add(PERMISSIONS.warehouse.transferWrite);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Batalkan" }));
    expect(screen.getByRole("heading", { name: "Batalkan Transfer Stok TRF-001?" })).toBeDefined();
    expect(screen.getByText("TRF-001 · 5 barang")).toBeDefined();
    expect(screen.getByRole("button", { name: "Batalkan Transfer Stok" })).toBeDefined();
    expect(screen.getByRole("textbox", { name: "Alasan*" })).toBeDefined();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Kembali" })).toBeDefined();
  });

  it("closes send confirmation and lists insufficient stock lines on detail page", async () => {
    state.status = "READY_TO_SEND";
    state.permissions.add(PERMISSIONS.warehouse.transferSend);
    mutation.mockRejectedValueOnce(new ApiClientError(400, "Stok tidak mencukupi", { code: "STOCK_INSUFFICIENT", details: [{ item_name: "Barang A", available_qty: 30, required_qty: 35 }] }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
    const confirmButtons = screen.getAllByRole("button", { name: "Kirim" });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]!);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Stok tidak mencukupi"));
    expect(screen.getByRole("alert").textContent).toContain("Barang A: tersedia 30, perlu 35");
    expect(screen.queryByRole("heading", { name: "Kirim TRF-001 (5 barang)?" })).toBeNull();
  });

  it("hides status action when user lacks its permission", () => {
    state.status = "READY_TO_SEND";
    renderPage();
    expect(screen.queryByRole("button", { name: "Kirim" })).toBeNull();
  });

  it("shows approval action only with approval permission", () => {
    state.status = "PENDING_SEND_APPROVAL";
    state.permissions.add(PERMISSIONS.warehouse.transferApproveSend);
    renderPage();
    expect(screen.getByRole("button", { name: "Setujui" })).toBeDefined();
  });

  it("hides Setujui and Tolak from the user who prepared the transfer (BR6, UX only)", () => {
    state.status = "PENDING_SEND_APPROVAL";
    state.preparedBy = "u1";
    state.permissions.add(PERMISSIONS.warehouse.transferApproveSend);
    renderPage();
    expect(screen.queryByRole("button", { name: "Setujui" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tolak" })).toBeNull();
    expect(screen.getByText("Anda ikut menyiapkan transfer ini. Persetujuan kirim dilakukan oleh pengguna lain.")).toBeDefined();
  });

  it("keeps Setujui and Tolak for an approver who did not prepare the transfer", () => {
    state.status = "PENDING_SEND_APPROVAL";
    state.preparedBy = "someone-else";
    state.permissions.add(PERMISSIONS.warehouse.transferApproveSend);
    renderPage();
    expect(screen.getByRole("button", { name: "Setujui" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Tolak" })).toBeDefined();
  });

  it("offers receipt proof print only for accepted receipts", async () => {
    state.status = "COMPLETED";
    state.permissions.add(PERMISSIONS.warehouse.transferRead);
    renderPage();
    expect(screen.getByRole("button", { name: "Cetak Bukti Penerimaan #1" })).toBeDefined();
    const firstTrigger = screen.getByRole("button", { name: "Cetak" });
    fireEvent.pointerDown(firstTrigger, { button: 0, pointerType: "mouse" });
    expect(await screen.findByRole("menuitem", { name: "Cetak Bukti Penerimaan #1" })).toBeDefined();
    state.receiptStatus = "PENDING_APPROVAL";
    cleanup();
    renderPage();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Cetak" }), { button: 0, pointerType: "mouse" });
    expect(screen.queryByRole("menuitem", { name: "Cetak Bukti Penerimaan #1" })).toBeNull();
  });

  it("shows print menu items only after their transfer step", async () => {
    state.permissions.add(PERMISSIONS.warehouse.transferRead);
    state.status = "DRAFT";
    state.receiptStatus = "PENDING_APPROVAL";
    const draft = renderPage();
    expect(screen.queryByRole("button", { name: "Cetak" })).toBeNull();
    draft.unmount();

    state.receiptStatus = "ACCEPTED";
    state.status = "PACKING_LIST";
    renderPage();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Cetak" }), { button: 0, pointerType: "mouse" });
    expect(await screen.findByRole("menuitem", { name: "Packing List" })).toBeDefined();
    expect(screen.queryByRole("menuitem", { name: "Surat Jalan Transfer" })).toBeNull();
    cleanup();
    state.status = "IN_TRANSIT";
    renderPage();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Cetak" }), { button: 0, pointerType: "mouse" });
    expect(await screen.findByRole("menuitem", { name: "Surat Jalan Transfer" })).toBeDefined();
    expect(screen.queryByRole("menuitem", { name: "Berita Acara Selisih" })).toBeNull();
    cleanup();
    state.coveredDifference = true;
    state.receiptStatus = "PENDING_APPROVAL";
    state.sentAt = true;
    renderPage();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Cetak" }), { button: 0, pointerType: "mouse" });
    expect(screen.queryByRole("menuitem", { name: "Berita Acara Selisih" })).toBeNull();
    cleanup();
    state.coveredDifference = false;
    state.receiptStatus = "ACCEPTED";
    state.hasDifference = true;
    renderPage();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Cetak" }), { button: 0, pointerType: "mouse" });
    expect(await screen.findByRole("menuitem", { name: "Berita Acara Selisih" })).toBeDefined();
    cleanup();
    state.hasDifference = false; state.status = "CANCELLED"; state.submitted = true;
    renderPage();
    expect(screen.getByText("Transfer diajukan")).toBeDefined();
    expect(screen.queryByText("SUBMIT")).toBeNull();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Cetak" }), { button: 0, pointerType: "mouse" });
    expect(await screen.findByRole("menuitem", { name: "Packing List" })).toBeDefined();
  });

  it.each([
    ["IN_TRANSIT without accepted receipt or resolution", "IN_TRANSIT", "PENDING_APPROVAL", false, true, false],
    ["pending receipt only", "IN_TRANSIT", "PENDING_APPROVAL", true, false, false],
  ] as const)("hides difference report for %s", async (_case, status, receiptStatus, sentAt, difference, resolution) => {
    state.status = status; state.receiptStatus = receiptStatus; state.sentAt = sentAt; state.coveredDifference = difference; state.hasDifference = resolution;
    state.permissions.add(PERMISSIONS.warehouse.transferRead);
    renderPage();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Cetak" }), { button: 0, pointerType: "mouse" });
    expect(screen.queryByRole("menuitem", { name: "Berita Acara Selisih" })).toBeNull();
  });

  it.each([
    ["accepted partial receipt", true, true, false],
    ["resolution", true, false, true],
  ] as const)("shows difference report for %s", async (_case, sentAt, accepted, resolution) => {
    state.status = "IN_TRANSIT"; state.sentAt = sentAt; state.receiptStatus = accepted ? "ACCEPTED" : "PENDING_APPROVAL"; state.coveredDifference = accepted; state.hasDifference = resolution;
    state.permissions.add(PERMISSIONS.warehouse.transferRead);
    renderPage();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Cetak" }), { button: 0, pointerType: "mouse" });
    expect(await screen.findByRole("menuitem", { name: "Berita Acara Selisih" })).toBeDefined();
  });

  it("tests row-action permission keys one at a time and hides terminal actions", () => {
    state.status = "IN_TRANSIT";
    state.receiptStatus = "PENDING_APPROVAL";
    state.hasDifference = true;
    renderPage();
    expect(screen.queryByRole("button", { name: "Setujui" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Selesaikan Selisih" })).toBeNull();
    cleanup();
    state.permissions.add(PERMISSIONS.warehouse.transferApproveReceive);
    renderPage();
    expect(screen.getByRole("button", { name: "Setujui" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Tolak" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Selesaikan Selisih" })).toBeNull();
    cleanup();
    state.permissions.clear(); state.permissions.add(PERMISSIONS.warehouse.transferReceive);
    renderPage();
    expect(screen.getByRole("button", { name: "Selesaikan Selisih" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Batalkan" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Setujui" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Batalkan" }));
    expect(screen.getByRole("heading", { name: "Batalkan Penyelesaian TRF-001 (2 unit)?" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Batalkan Penyelesaian" })).toBeDefined();
    cleanup();
    state.permissions.clear(); state.permissions.add(PERMISSIONS.warehouse.transferApproveLoss);
    renderPage();
    expect(screen.getByRole("button", { name: "Setujui" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Tolak" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
    expect(screen.getByRole("heading", { name: "Setujui Kehilangan TRF-001 (2 unit)?" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Batal" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Kembali" })).toBeNull();
    cleanup();
    state.resolutionKind = "RETURN"; state.permissions.clear(); state.permissions.add(PERMISSIONS.warehouse.transferSend);
    renderPage();
    expect(screen.getByRole("button", { name: "Konfirmasi Kembali" })).toBeDefined();
    cleanup();
    state.permissions = new Set(Object.values(PERMISSIONS.warehouse));
    state.hasDifference = true;
    for (const status of ["COMPLETED", "CANCELLED"] as const) {
      state.status = status;
      renderPage();
      for (const action of ["Ajukan", "Ajukan Persetujuan", "Setujui", "Tolak", "Kirim", "Batalkan", "Ubah Persiapan", "Selesaikan Selisih", "Konfirmasi Kembali"]) {
        expect(screen.queryByRole("button", { name: action })).toBeNull();
      }
      for (const action of ["Ubah", "Siapkan", "Catat Penerimaan"]) {
        expect(screen.queryByRole("link", { name: action })).toBeNull();
      }
      cleanup();
    }
  });

  it("hides print menu without transfer read permission", () => {
    state.status = "COMPLETED";
    renderPage();
    expect(screen.queryByRole("button", { name: "Cetak" })).toBeNull();
  });

  it("shows full open difference including quantity pending approval", () => {
    state.status = "IN_TRANSIT";
    state.coveredDifference = true;
    renderPage();
    const row = screen.getByRole("row", { name: /Barang A/ });
    const cells = within(row).getAllByRole("cell");
    expect(cells.at(-1)?.textContent).toBe("2");
    expect(within(row).queryByRole("button", { name: "Selesaikan Selisih" })).toBeNull();
  });

  it("formats fractional open difference without floating-point noise", () => {
    state.status = "IN_TRANSIT";
    state.fractionalDifference = true;
    renderPage();
    const row = screen.getByRole("row", { name: /Barang A/ });
    expect(within(row).getAllByRole("cell").at(-1)?.textContent).toBe("0");
  });

  it("gates Ajukan Persetujuan by prepare permission", () => {
    state.status = "PREPARED";
    renderPage();
    expect(screen.queryByRole("button", { name: "Ajukan Persetujuan" })).toBeNull();
    cleanup();
    state.permissions.add(PERMISSIONS.warehouse.transferPrepare);
    renderPage();
    expect(screen.getByRole("button", { name: "Ajukan Persetujuan" })).toBeDefined();
  });
});
