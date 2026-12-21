/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import { createStore } from "jotai";
import type { ReactNode } from "react";
import type { WarehouseNextStepDTO } from "@erp/shared/warehouse/next-step.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TransferDetail } from "@/features/warehouse/transfer/components/transfer-detail";
import { ApiClientError } from "@/lib/api";
import { transferHeldClasses } from "@/features/warehouse/transfer/transfer.labels";

const state = vi.hoisted(() => ({ held: false, frozen: false, frozenDestination: false, scenario: "" as string, reservable: false, reduced: false, legacy: false, status: "DRAFT" as string, receiptStatus: "ACCEPTED" as string, receiptDecided: false, sentAt: false, resolutionKind: "LOSS" as "LOSS" | "RETURN", hasDifference: false, coveredDifference: false, fractionalDifference: false, submitted: false, preparedBy: null as string | null, loadError: false, permissions: new Set<string>(), scoped: [] as string[], nextSteps: [] as WarehouseNextStepDTO[], sendApprovalRequired: null as boolean | null, cancelFrom: null as string | null }));
const mutation = vi.hoisted(() => vi.fn());
const actions = vi.hoisted(() => ({ submit: vi.fn(async () => undefined), requestSend: vi.fn(async () => undefined), approve: vi.fn(async () => undefined), send: vi.fn(async () => undefined) }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({ ...(await importOriginal<typeof import("@tanstack/react-router")>()), useNavigate: () => vi.fn(), Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a> }));
vi.mock("@/features/warehouse/transfer/components/transfer-reduce-dialog", () => ({ TransferReduceDialog: ({ onRefreshResult, onOpenChange }: { onRefreshResult: (fresh: boolean) => void; onOpenChange: (open: boolean) => void }) => <button onClick={() => { onOpenChange(false); onRefreshResult(false); }}>Simulasi penyimpanan</button> }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: (title: string) => { document.title = title; } }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
  useTransferDetail: () => state.loadError ? ({ isPending: false, isError: true, refetch: mutation }) : ({ data: { slug: "trf-001", document_number: "TRF-001", held: state.held, frozen_sides: [...(state.frozen ? [{ side: "SOURCE", warehouse_name: "Gudang A", opname_slug: "so-1", document_number: "SO-001" }] : []), ...(state.frozenDestination ? [{ side: "DESTINATION", warehouse_name: "Gudang B", opname_slug: "so-2", document_number: "SO-002" }] : [])], stock_domain: state.legacy ? "LEGACY" : "ITEM", entity_type: "FG", status: state.status, version: 1, source_warehouse: { slug: "gudang-a", name: "Gudang A" }, destination_warehouse: { slug: "gudang-b", name: "Gudang B" }, notes: null, send_approval_required: state.sendApprovalRequired, sent_by: null, sent_at: state.sentAt ? new Date("2026-01-02") : null, send_posting_group_id: null, cancel_reason: null, cancelled_by: null, cancelled_at: null, created_by: "admin", created_at: new Date("2026-01-01"), updated_at: new Date("2026-01-01"), summary: { line_count: 1, total_requested: 5, total_prepared: state.status === "DRAFT" ? 0 : 5, total_sent: 5, total_open: state.hasDifference || state.coveredDifference ? 2 : 0 }, items: state.hasDifference || state.coveredDifference || state.fractionalDifference || state.scenario || state.reservable ? [{ id: "line-001", item: { slug: "item-a", code: "A-1", name: "Barang A" }, shortage_qty: state.held ? 2 : 0, stock_condition: "GOOD", requested_qty: 5, reserved_qty: state.reservable ? 6 : 0, prepared_qty: 5, pending_qty: state.coveredDifference ? 2 : 0, sent_qty: state.scenario ? 6 : state.fractionalDifference ? 0.3 : 5, received_qty: state.scenario === "received" ? 6 : state.scenario ? 0 : state.fractionalDifference ? 0.1 : 3, returned_qty: state.fractionalDifference ? 0.2 : 0, lost_qty: 0, free_qty: state.coveredDifference ? 0 : 2 }].flatMap((item) => state.scenario === "cancelled" ? [item, { ...item, id: "line-002", item: { ...item.item, name: "Barang B" } }] : [item]) : [], receipts: [{ id: "receipt-001", sequence: 1, status: state.receiptStatus, approval_required: true, checked_by: { id: "user-1", email: "a@example.test", name: "Petugas" }, decided_by: state.receiptDecided ? { id: "user-2", email: "b@example.test", name: "Penyetuju" } : null, decided_at: state.receiptDecided ? new Date("2026-01-03") : null, reject_reason: null, posting_group_id: null, created_at: new Date("2026-01-02"), items: [] }], resolutions: state.hasDifference ? [{ id: "resolution-001", line_id: "line-001", kind: state.resolutionKind, qty: 2, reason: "Rusak", status: "PENDING", created_at: new Date("2026-01-03") }] : [], next_steps: state.nextSteps, timeline: [...(state.reduced ? [{ action: "RESERVATION_REDUCED", reason: "Rusak", actor: { name: "Staff" }, created_at: new Date("2026-01-02"), details: [{ line_id: "line-001", item_id: "item-a", reserved_before: 8, reserved_after: 6 }] }] : []), ...(state.submitted ? [{ action: "SUBMIT", actor: { name: "Staff" }, created_at: new Date("2026-01-02") }] : []), ...(state.preparedBy ? [{ action: "PREPARE", actor: { id: state.preparedBy, email: "p@example.test", name: "Penyiap" }, created_at: new Date("2026-01-02") }] : []), ...(state.status === "CANCELLED" ? [{ action: "CANCEL", status_before: state.cancelFrom, status_after: "CANCELLED", reason: null, actor: { name: "Staff" }, created_at: new Date("2026-01-04") }] : [])] }, isPending: false, isError: false, refetch: mutation }),
  useActionTransferSubmit: () => ({ mutateAsync: actions.submit, isPending: false }), useActionTransferRequestSend: () => ({ mutateAsync: actions.requestSend, isPending: false }), useActionTransferApproveSend: () => ({ mutateAsync: actions.approve, isPending: false }), useActionTransferRejectSend: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferSend: () => ({ mutateAsync: actions.send, isPending: false }), useActionTransferCancel: () => ({ mutateAsync: mutation, isPending: false }),
  useActionTransferResolveDifference: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferApproveReceipt: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferRejectReceipt: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferApproveLoss: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferRejectLoss: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferConfirmReturn: () => ({ mutateAsync: mutation, isPending: false }), useActionTransferCancelResolution: () => ({ mutateAsync: mutation, isPending: false }),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const store = createStore();
  store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: [...state.permissions, ...state.scoped], profile: { first_name: "Staff", last_name: null, photo: null } });
  const Wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}><Provider store={store}>{children}</Provider></QueryClientProvider>;
  return render(<TransferDetail slug="trf-001" />, { wrapper: Wrapper });
}

// One open step as the server sends it in `next_steps`. The UI shows or hides it by `can_act` only.
function nextStep(code: WarehouseNextStepDTO["code"], options: { role?: WarehouseNextStepDTO["role"]; canAct?: boolean; reason?: WarehouseNextStepDTO["reason"]; warehouse?: string } = {}): WarehouseNextStepDTO {
  const canAct = options.canAct ?? true;
  return { code, label: code, role: options.role ?? "staff", warehouse: { slug: "gfg-sby", name: options.warehouse ?? "Pusat SBY" }, can_act: canAct, reason: canAct ? null : (options.reason ?? "NO_PERMISSION") };
}
const stepperOf = () => screen.getByRole("list", { name: "Langkah transfer" });

afterEach(() => { cleanup(); vi.clearAllMocks(); });
beforeEach(() => { state.held = false; state.frozen = false; state.frozenDestination = false; state.scenario = ""; state.reservable = false; state.reduced = false; state.legacy = false; state.status = "DRAFT"; state.receiptStatus = "ACCEPTED"; state.receiptDecided = false; state.sentAt = false; state.resolutionKind = "LOSS"; state.hasDifference = false; state.coveredDifference = false; state.fractionalDifference = false; state.submitted = false; state.preparedBy = null; state.loadError = false; state.permissions.clear(); state.scoped = ["warehouse:read:gudang-a", "warehouse:read:gudang-b"]; state.nextSteps = []; state.sendApprovalRequired = null; state.cancelFrom = null; });

describe("TransferDetail", () => {
  it("shows a reload notice after reduction refresh fails", async () => {
    mutation.mockResolvedValueOnce({ isError: false });
    state.permissions.add(PERMISSIONS.warehouse.transferWrite); state.reservable = true;
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Kurangi reservasi" }));
    fireEvent.click(screen.getByRole("button", { name: "Simulasi penyimpanan" }));
    expect(screen.getByText("Transfer tersimpan. Data terbaru gagal dimuat.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(mutation).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText("Transfer tersimpan. Data terbaru gagal dimuat.")).toBeNull());
  });
  it("offers reduction only when a reservation exceeds prepared quantity", () => {
    state.permissions.add(PERMISSIONS.warehouse.transferWrite); state.scenario = "draft";
    renderPage();
    expect(screen.queryByRole("button", { name: "Kurangi reservasi" })).toBeNull();
    cleanup(); state.reservable = true; renderPage();
    expect(screen.getByRole("button", { name: "Kurangi reservasi" })).toBeDefined();
  });
  it("shows reservation history with old and new quantities", () => { state.reduced = true; state.scenario = "draft"; renderPage(); expect(screen.getByText(/Barang A.*8.*6/)).toBeDefined(); expect(screen.getByText(/Staff.*Rusak/)).toBeDefined(); });
  it("AC12 shows sent six and reserved zero, then received six", () => {
    state.scenario = "sent"; state.status = "IN_TRANSIT"; renderPage();
    let cells = within(screen.getByRole("row", { name: /Barang A/ })).getAllByRole("cell");
    expect(cells[3]?.textContent).toBe("0"); expect(cells[6]?.textContent).toBe("6");
    cleanup(); state.scenario = "received"; state.status = "COMPLETED"; renderPage();
    cells = within(screen.getByRole("row", { name: /Barang A/ })).getAllByRole("cell");
    expect(cells[7]?.textContent).toBe("6");
  });
  it("AC106 shows cancelled and zero reserved on every line", () => {
    state.scenario = "cancelled"; state.status = "CANCELLED"; renderPage();
    expect(screen.getAllByText("Dibatalkan").length).toBeGreaterThan(0);
    const rows = screen.getAllByRole("row").filter((row) => /Barang [AB]/.test(row.textContent ?? ""));
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(within(row).getAllByRole("cell")[3]?.textContent).toBe("0");
  });
  it("AC109 hides submit on an unreserved item draft but keeps edit and cancel", () => {
    state.scenario = "draft"; state.permissions.add(PERMISSIONS.warehouse.transferWrite); state.nextSteps = [nextStep("SUBMIT")]; renderPage();
    expect(screen.queryByRole("button", { name: "Ajukan" })).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Tidak ada barang yang dipesan. Ubah draf atau batalkan.");
    expect(screen.getByRole("link", { name: "Ubah" })).toBeDefined(); expect(screen.getByRole("button", { name: "Batalkan" })).toBeDefined();
  });
  it("shows no Stok lama pill and no legacy edit guard, whatever the stock_domain (AC59)", () => {
    state.legacy = true; state.permissions.add(PERMISSIONS.warehouse.transferWrite); renderPage();
    expect(screen.queryByText("Stok lama")).toBeNull();
    expect(screen.getByRole("link", { name: "Ubah" })).toBeDefined();
  });
  it("hides reduction without write permission and after send", () => {
    renderPage(); expect(screen.queryByRole("button", { name: "Kurangi reservasi" })).toBeNull();
    cleanup(); state.permissions.add(PERMISSIONS.warehouse.transferWrite); state.status = "IN_TRANSIT"; renderPage();
    expect(screen.queryByRole("button", { name: "Kurangi reservasi" })).toBeNull();
  });
  it("offers reduction for item drafts with a reservation", () => { state.permissions.add(PERMISSIONS.warehouse.transferWrite); renderPage(); expect(screen.queryByRole("button", { name: "Kurangi reservasi" })).toBeNull(); cleanup(); state.reservable = true; renderPage(); expect(screen.getByRole("button", { name: "Kurangi reservasi" })).toBeDefined(); });
  it("shows Dipesan on transfer lines", () => { state.hasDifference = true; renderPage(); expect(screen.getByText("Dipesan")).toBeDefined(); });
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
    expect(screen.getByRole("heading", { level: 1, name: "TRF-001" }).parentElement?.textContent).toContain("Draf");
    expect(screen.getByText("Kembali ke Daftar Transfer")).toBeDefined();
    for (const label of ["Dibuat Oleh", "Tanggal", "Dikirim Oleh", "Catatan"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    const nav = screen.getByRole("navigation", { name: "Bagian Transfer Stok" });
    expect(within(nav).getAllByRole("link").map((link) => link.textContent)).toEqual(["Barang", "Penerimaan", "Riwayat"]);
  });
  it("identifies the receiving warehouse and the receipt checker", () => {
    renderPage();
    expect(screen.getByText(/Penerimaan dicatat oleh: Petugas/)).toBeDefined();
    expect(screen.getByText(/Gudang tujuan: Gudang B/)).toBeDefined();
  });
  it.each([["ACCEPTED", "Disetujui oleh"], ["REJECTED", "Ditolak oleh"]])("shows the receipt decision actor for %s", (status, label) => {
    state.receiptStatus = status;
    state.receiptDecided = true;
    renderPage();
    expect(screen.getByText(new RegExp(`${label}: Penyetuju`))).toBeDefined();
    expect(screen.getByText(/Penerimaan dicatat oleh: Petugas/)).toBeDefined();
  });
  it("makes the card step Ajukan the one primary action of a Draf transfer (DS-B01, N8)", () => {
    state.scoped = ["warehouse:read:gudang-a"];
    state.nextSteps = [nextStep("SUBMIT")];
    state.permissions.add(PERMISSIONS.warehouse.transferWrite);
    renderPage();
    expect(screen.getAllByRole("button", { name: "Ajukan" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Ajukan" }).className).toContain("bg-primary");
    expect(screen.getByRole("link", { name: "Ubah" }).className).not.toContain("bg-primary");
    expect(screen.getByRole("button", { name: "Batalkan" }).className).not.toContain("bg-primary");
  });
  it("shows a card step only when the server sets can_act (FS01)", () => {
    state.status = "IN_TRANSIT";
    state.permissions.add(PERMISSIONS.warehouse.transferReceive);
    state.hasDifference = true;
    state.scoped = [];
    state.nextSteps = [nextStep("RECEIVE", { canAct: false, reason: "OUT_OF_SCOPE", warehouse: "Bandung" })];
    renderPage();
    expect(screen.queryByRole("link", { name: "Catat Penerimaan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Selesaikan Selisih" })).toBeNull();
    expect(screen.getByText("Gudang Bandung di luar akses Anda.")).toBeDefined();
    cleanup();
    state.scoped = ["warehouse:read:gudang-b"];
    state.nextSteps = [nextStep("RECEIVE")];
    renderPage();
    expect(screen.getByRole("link", { name: "Catat Penerimaan" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Selesaikan Selisih" })).toBeDefined();
    cleanup();
    state.status = "DRAFT";
    state.hasDifference = false;
    state.permissions.clear();
    state.permissions.add(PERMISSIONS.warehouse.transferWrite);
    state.scoped = ["warehouse:read:gudang-b"];
    state.nextSteps = [nextStep("SUBMIT", { canAct: false, reason: "OUT_OF_SCOPE", warehouse: "Pusat SBY" })];
    renderPage();
    expect(screen.queryByRole("button", { name: "Ajukan" })).toBeNull();
    expect(screen.getByText("Gudang Pusat SBY di luar akses Anda.")).toBeDefined();
    cleanup();
    state.scoped = ["warehouse:read:gudang-a"];
    state.nextSteps = [nextStep("SUBMIT")];
    renderPage();
    expect(screen.getByRole("button", { name: "Ajukan" })).toBeDefined();
  });
  it.each([
    ["DRAFT", "SUBMIT", "Ajukan", "button"],
    ["PACKING_LIST", "PREPARE", "Siapkan", "link"],
    ["PREPARED", "REQUEST_SEND", "Ajukan Persetujuan", "button"],
    ["PENDING_SEND_APPROVAL", "APPROVE_SEND", "Setujui", "button"],
    ["READY_TO_SEND", "SEND", "Kirim", "button"],
    ["IN_TRANSIT", "RECEIVE", "Catat Penerimaan", "link"],
  ] as const)("AC24 shows the card step of %s (%s) when the server sets can_act", (status, code, action, role) => {
    state.status = status;
    state.nextSteps = [nextStep(code)];
    renderPage();
    expect(screen.getByRole(role, { name: action })).toBeDefined();
  });

  it.each([
    ["DRAFT", "SUBMIT", "Ajukan", "button", "pengajuan draf"],
    ["PACKING_LIST", "PREPARE", "Siapkan", "link", "penyiapan barang"],
    ["PREPARED", "REQUEST_SEND", "Ajukan Persetujuan", "button", "pengajuan persetujuan kirim"],
    ["PENDING_SEND_APPROVAL", "APPROVE_SEND", "Setujui", "button", "persetujuan kirim"],
    ["READY_TO_SEND", "SEND", "Kirim", "button", "pengiriman barang"],
    ["IN_TRANSIT", "RECEIVE", "Catat Penerimaan", "link", "pencatatan penerimaan"],
  ] as const)("AC23 hides the card step of %s and names the missing permission", (status, code, action, role, phrase) => {
    state.status = status;
    state.nextSteps = [nextStep(code, { canAct: false, reason: "NO_PERMISSION" })];
    renderPage();
    expect(screen.queryByRole(role, { name: action })).toBeNull();
    expect(screen.getByText(`Anda tidak punya izin ${phrase}.`)).toBeDefined();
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
    state.nextSteps = [nextStep("SUBMIT")];
    state.permissions.add(PERMISSIONS.warehouse.transferWrite);
    renderPage();
    expect(screen.getByRole("button", { name: "Ajukan" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Kirim" })).toBeNull();
  });

  it("confirms send and cancellation with document and quantity in the question", () => {
    state.status = "READY_TO_SEND";
    state.permissions.add(PERMISSIONS.warehouse.transferSend);
    state.nextSteps = [nextStep("SEND")];
    const { unmount } = renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
    expect(screen.getByRole("heading", { name: "Kirim TRF-001 (5 barang)?" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Kirim" })).toBeDefined();
    unmount();

    state.status = "DRAFT";
    state.permissions.clear();
    state.permissions.add(PERMISSIONS.warehouse.transferWrite);
    state.nextSteps = [];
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
    state.nextSteps = [nextStep("SEND")];
    actions.send.mockRejectedValueOnce(new ApiClientError(400, "Stok tidak mencukupi", { code: "STOCK_INSUFFICIENT", details: [{ item_name: "Barang A", available_qty: 30, required_qty: 35 }] }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
    const confirmButtons = screen.getAllByRole("button", { name: "Kirim" });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]!);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Stok tidak mencukupi"));
    expect(screen.getByRole("alert").textContent).toContain("Barang A: tersedia 30, perlu 35");
    expect(screen.queryByRole("heading", { name: "Kirim TRF-001 (5 barang)?" })).toBeNull();
  });

  it("hides status action when user lacks its permission and names the reason (AC23)", () => {
    state.status = "READY_TO_SEND";
    state.nextSteps = [nextStep("SEND", { canAct: false, reason: "NO_PERMISSION" })];
    renderPage();
    expect(screen.queryByRole("button", { name: "Kirim" })).toBeNull();
    expect(screen.getByText("Anda tidak punya izin pengiriman barang.")).toBeDefined();
  });

  it("shows approval action only when the server sets can_act for APPROVE_SEND", () => {
    state.status = "PENDING_SEND_APPROVAL";
    state.permissions.add(PERMISSIONS.warehouse.transferApproveSend);
    state.nextSteps = [nextStep("APPROVE_SEND", { role: "head" })];
    renderPage();
    expect(screen.getByRole("button", { name: "Setujui" })).toBeDefined();
  });

  it("AC23 marks Persetujuan Kirim as the current step and names Kepala Gudang of Pusat SBY with a reason", () => {
    state.status = "PENDING_SEND_APPROVAL";
    state.sendApprovalRequired = true;
    state.nextSteps = [nextStep("APPROVE_SEND", { role: "head", canAct: false, reason: "NO_PERMISSION" })];
    renderPage();
    expect(within(stepperOf()).getByText("Persetujuan Kirim").closest("li")?.getAttribute("aria-current")).toBe("step");
    expect(screen.getByText("Menunggu: Persetujuan kirim oleh Kepala Gudang · Pusat SBY")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Setujui" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tolak" })).toBeNull();
    expect(screen.getByText("Anda tidak punya izin persetujuan kirim.")).toBeDefined();
  });

  it("AC24 shows Setujui and Tolak in the card, once each, for the approver", () => {
    state.status = "PENDING_SEND_APPROVAL";
    state.sendApprovalRequired = true;
    state.permissions.add(PERMISSIONS.warehouse.transferApproveSend);
    state.nextSteps = [nextStep("APPROVE_SEND", { role: "head" })];
    renderPage();
    const line = screen.getByText("Menunggu: Persetujuan kirim oleh Kepala Gudang · Pusat SBY").closest("li");
    expect(line).not.toBeNull();
    expect(within(line as HTMLElement).getByRole("group", { name: "Aksi persetujuan kirim" })).toBeDefined();
    expect(within(line as HTMLElement).getByRole("button", { name: "Setujui" })).toBeDefined();
    expect(within(line as HTMLElement).getByRole("button", { name: "Tolak" })).toBeDefined();
    expect(screen.getAllByRole("button", { name: "Setujui" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Tolak" })).toHaveLength(1);
  });

  it("A4 shows Persetujuan Kirim as dilewati when the transfer stored the send switch off", () => {
    state.status = "READY_TO_SEND";
    state.sendApprovalRequired = false;
    state.permissions.add(PERMISSIONS.warehouse.transferSend);
    state.nextSteps = [nextStep("SEND")];
    renderPage();
    const skipped = within(stepperOf()).getByText("Persetujuan Kirim").closest("li");
    expect(skipped?.getAttribute("data-state")).toBe("skipped");
    expect(within(stepperOf()).getByText("dilewati")).toBeDefined();
  });

  it("A4 shows the step where a cancelled transfer stopped with the label Dibatalkan", () => {
    state.status = "CANCELLED";
    state.cancelFrom = "PREPARED";
    renderPage();
    expect(within(stepperOf()).getByText("Dibatalkan").closest("li")?.getAttribute("aria-current")).toBe("step");
    expect(screen.getByText("Transfer dibatalkan.")).toBeDefined();
  });

  it("shows the nothing reserved message after a 409 submit response", async () => {
    state.permissions.add(PERMISSIONS.warehouse.transferWrite); state.nextSteps = [nextStep("SUBMIT")];
    actions.submit.mockRejectedValueOnce(new ApiClientError(409, "Conflict", { code: "STOCK_TRANSFER_NOTHING_RESERVED" }));
    renderPage(); fireEvent.click(screen.getByRole("button", { name: "Ajukan" }));
    expect(await screen.findByText("Tidak ada barang yang dipesan. Ubah draf atau batalkan.")).toBeDefined();
  });
  it("N8 sends the card Ajukan through the submit action with the current version", async () => {
    state.nextSteps = [nextStep("SUBMIT")];
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Ajukan" }));
    await waitFor(() => expect(actions.submit).toHaveBeenCalledWith({ expected_version: 1 }));
  });

  it("N8 sends the card Setujui through the approve-send action with the current version", async () => {
    state.status = "PENDING_SEND_APPROVAL";
    state.permissions.add(PERMISSIONS.warehouse.transferApproveSend);
    state.nextSteps = [nextStep("APPROVE_SEND")];
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
    await waitFor(() => expect(actions.approve).toHaveBeenCalledWith({ expected_version: 1 }));
  });

  it("hides Setujui and Tolak from the user who prepared the transfer (BR6, UX only)", () => {
    state.status = "PENDING_SEND_APPROVAL";
    state.preparedBy = "u1";
    state.permissions.add(PERMISSIONS.warehouse.transferApproveSend);
    state.nextSteps = [nextStep("APPROVE_SEND", { canAct: false, reason: "ACTOR_RULE", role: "head" })];
    renderPage();
    expect(screen.queryByRole("button", { name: "Setujui" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tolak" })).toBeNull();
    expect(screen.getByText("Anda ikut menyiapkan transfer ini. Persetujuan kirim dilakukan oleh pengguna lain.")).toBeDefined();
  });

  it("keeps Setujui and Tolak for an approver who did not prepare the transfer", () => {
    state.status = "PENDING_SEND_APPROVAL";
    state.preparedBy = "someone-else";
    state.permissions.add(PERMISSIONS.warehouse.transferApproveSend);
    state.nextSteps = [nextStep("APPROVE_SEND")];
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

    state.receiptStatus = "ACCEPTED"; state.receiptDecided = false;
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
    state.receiptStatus = "ACCEPTED"; state.receiptDecided = false;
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

  it("gates Ajukan Persetujuan by prepare permission (AC23)", () => {
    state.status = "PREPARED";
    state.nextSteps = [nextStep("REQUEST_SEND", { canAct: false, reason: "NO_PERMISSION" })];
    renderPage();
    expect(screen.queryByRole("button", { name: "Ajukan Persetujuan" })).toBeNull();
    expect(screen.getByText("Anda tidak punya izin pengajuan persetujuan kirim.")).toBeDefined();
    cleanup();
    state.permissions.add(PERMISSIONS.warehouse.transferPrepare);
    state.nextSteps = [nextStep("REQUEST_SEND")];
    renderPage();
    expect(screen.getByRole("button", { name: "Ajukan Persetujuan" })).toBeDefined();
  });
});

it("shows hold and freeze details while hiding blocked steps", () => { state.held = true; state.frozen = true; state.reservable = true; state.permissions.add(PERMISSIONS.warehouse.transferWrite); state.nextSteps = [nextStep("SUBMIT", { canAct: false, reason: "BOOKING_SHORTAGE" }), nextStep("PREPARE", { canAct: false, reason: "WAREHOUSE_FROZEN" })]; renderPage(); expect(screen.getByText("Stok kurang setelah stock opname")).toBeTruthy(); expect(screen.getByText(/A-1.*Kurang.*2/)).toBeTruthy(); expect(screen.getByText("Kurangi reservasi atau batalkan transfer ini.")).toBeTruthy(); expect(screen.getByText(/Gudang A sedang stock opname/)).toBeTruthy(); expect(screen.getByRole("link", { name: "SO-001" }).getAttribute("href")).toBe("/warehouse/stock-opname/$slug"); expect(screen.getByRole("button", { name: "Kurangi reservasi" })).toBeTruthy(); expect(screen.getByRole("button", { name: "Batalkan" })).toBeTruthy(); expect(screen.queryByText(/^Menunggu:/)).toBeNull(); expect(screen.queryByText("Gudang Pusat SBY sedang stock opname.")).toBeNull(); expect(screen.queryByText("Stok kurang setelah stock opname.")).toBeNull(); });

it("shows the held badge only for a held transfer", () => { state.held = true; renderPage(); expect(screen.getByText("Ditahan").className).toContain(transferHeldClasses); cleanup(); state.held = false; renderPage(); expect(screen.queryByText("Ditahan")).toBeNull(); });

describe("TransferDetail frozen and held actions (BR57, BR61, AC112)", () => {
  it("hides Ubah of a draft whose source is frozen and keeps it when only the destination is frozen", () => {
    state.permissions.add(PERMISSIONS.warehouse.transferWrite);
    state.frozenDestination = true;
    renderPage();
    expect(screen.getByRole("link", { name: "Ubah" })).toBeDefined();
    cleanup();
    state.frozenDestination = false; state.frozen = true;
    renderPage();
    expect(screen.queryByRole("link", { name: "Ubah" })).toBeNull();
    expect(screen.getByRole("button", { name: "Batalkan" })).toBeDefined();
  });
  it("hides Ubah Persiapan while the source is frozen or the transfer is held", () => {
    state.status = "PREPARED";
    state.permissions.add(PERMISSIONS.warehouse.transferPrepare);
    renderPage();
    expect(screen.getByRole("button", { name: "Ubah Persiapan" })).toBeDefined();
    cleanup();
    state.frozen = true;
    renderPage();
    expect(screen.queryByRole("button", { name: "Ubah Persiapan" })).toBeNull();
    cleanup();
    state.frozen = false; state.held = true;
    renderPage();
    expect(screen.queryByRole("button", { name: "Ubah Persiapan" })).toBeNull();
    cleanup();
    state.held = false; state.frozenDestination = true;
    renderPage();
    expect(screen.getByRole("button", { name: "Ubah Persiapan" })).toBeDefined();
  });
  it("hides Setujui of a receipt on a frozen destination and keeps Tolak", () => {
    state.status = "IN_TRANSIT"; state.receiptStatus = "PENDING_APPROVAL";
    state.permissions.add(PERMISSIONS.warehouse.transferApproveReceive);
    renderPage();
    expect(screen.getByRole("button", { name: "Setujui" })).toBeDefined();
    cleanup();
    state.frozen = true;
    renderPage();
    expect(screen.getByRole("button", { name: "Setujui" })).toBeDefined();
    cleanup();
    state.frozen = false; state.frozenDestination = true;
    renderPage();
    expect(screen.queryByRole("button", { name: "Setujui" })).toBeNull();
    expect(screen.getByRole("button", { name: "Tolak" })).toBeDefined();
  });
  it("hides Konfirmasi Kembali on a frozen source and keeps Batalkan of the resolution", () => {
    state.status = "IN_TRANSIT"; state.hasDifference = true; state.resolutionKind = "RETURN";
    state.permissions.add(PERMISSIONS.warehouse.transferSend);
    state.permissions.add(PERMISSIONS.warehouse.transferReceive);
    renderPage();
    expect(screen.getByRole("button", { name: "Konfirmasi Kembali" })).toBeDefined();
    cleanup();
    state.frozenDestination = true;
    renderPage();
    expect(screen.getByRole("button", { name: "Konfirmasi Kembali" })).toBeDefined();
    cleanup();
    state.frozenDestination = false; state.frozen = true;
    renderPage();
    expect(screen.queryByRole("button", { name: "Konfirmasi Kembali" })).toBeNull();
    expect(screen.getByRole("button", { name: "Batalkan" })).toBeDefined();
  });
  it("hides only the frozen step of the card and keeps a step the actor can take and one with another reason", () => {
    state.frozenDestination = true;
    state.nextSteps = [nextStep("SEND"), nextStep("REQUEST_SEND", { canAct: false, reason: "NO_PERMISSION" }), nextStep("RECEIVE", { canAct: false, reason: "WAREHOUSE_FROZEN" })];
    renderPage();
    expect(screen.getByRole("button", { name: "Kirim" })).toBeDefined();
    expect(screen.getByText("Anda tidak punya izin pengajuan persetujuan kirim.")).toBeDefined();
    expect(screen.queryByText("Gudang Pusat SBY sedang stock opname.")).toBeNull();
    expect(screen.getAllByText(/^Menunggu:/)).toHaveLength(2);
  });
});
