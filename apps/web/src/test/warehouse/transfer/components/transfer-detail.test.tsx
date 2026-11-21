/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import { createStore } from "jotai";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TransferDetail } from "@/features/warehouse/transfer/components/transfer-detail";

const state = vi.hoisted(() => ({ status: "DRAFT" as string, receiptStatus: "ACCEPTED" as string, permissions: new Set<string>() }));
const mutation = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", async (importOriginal) => ({ ...(await importOriginal<typeof import("@tanstack/react-router")>()), useNavigate: () => vi.fn(), Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a> }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => state.permissions.has(key) }) }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
  useTransferDetail: () => ({ data: { slug: "trf-001", document_number: "TRF-001", entity_type: "FG", status: state.status, version: 1, source_warehouse: { slug: "gudang-a", name: "Gudang A" }, destination_warehouse: { slug: "gudang-b", name: "Gudang B" }, notes: null, send_approval_required: null, sent_by: null, sent_at: null, send_posting_group_id: null, cancel_reason: null, cancelled_by: null, cancelled_at: null, created_by: "admin", created_at: new Date("2026-01-01"), updated_at: new Date("2026-01-01"), summary: { line_count: 0, total_requested: 0, total_prepared: 0, total_sent: 0, total_open: 0 }, items: [], receipts: [{ id: "receipt-001", sequence: 1, status: state.receiptStatus, approval_required: true, checked_by: { id: "user-1", email: "a@example.test", name: "Petugas" }, decided_by: null, decided_at: null, reject_reason: null, posting_group_id: null, created_at: new Date("2026-01-02"), items: [] }], resolutions: [], timeline: [] } }),
  useTransferSubmit: () => ({ mutateAsync: mutation, isPending: false }), useTransferRequestSend: () => ({ mutateAsync: mutation, isPending: false }), useTransferApproveSend: () => ({ mutateAsync: mutation, isPending: false }), useTransferRejectSend: () => ({ mutateAsync: mutation, isPending: false }), useTransferSend: () => ({ mutateAsync: mutation, isPending: false }), useTransferCancel: () => ({ mutateAsync: mutation, isPending: false }),
  useTransferResolveDifference: () => ({ mutateAsync: mutation, isPending: false }), useTransferApproveReceipt: () => ({ mutateAsync: mutation, isPending: false }), useTransferRejectReceipt: () => ({ mutateAsync: mutation, isPending: false }), useTransferApproveLoss: () => ({ mutateAsync: mutation, isPending: false }), useTransferRejectLoss: () => ({ mutateAsync: mutation, isPending: false }), useTransferConfirmReturn: () => ({ mutateAsync: mutation, isPending: false }), useTransferCancelResolution: () => ({ mutateAsync: mutation, isPending: false }),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}><Provider store={createStore()}>{children}</Provider></QueryClientProvider>;
  return render(<TransferDetail slug="trf-001" />, { wrapper: Wrapper });
}
afterEach(() => { cleanup(); vi.clearAllMocks(); });
beforeEach(() => { state.status = "DRAFT"; state.receiptStatus = "ACCEPTED"; state.permissions.clear(); });

describe("TransferDetail", () => {
  it("shows actions for current status and permission", () => {
    state.permissions.add("warehouse:transfer:write");
    renderPage();
    expect(screen.getByRole("button", { name: "Ajukan" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Kirim" })).toBeNull();
  });

  it("hides status action when user lacks its permission", () => {
    state.status = "READY_TO_SEND";
    renderPage();
    expect(screen.queryByRole("button", { name: "Kirim" })).toBeNull();
  });

  it("shows approval action only with approval permission", () => {
    state.status = "PENDING_SEND_APPROVAL";
    state.permissions.add("warehouse:transfer:approve-send");
    renderPage();
    expect(screen.getByRole("button", { name: "Setujui" })).toBeDefined();
  });

  it("offers receipt proof print only for accepted receipts", async () => {
    state.status = "COMPLETED";
    state.permissions.add("warehouse:transfer:read");
    renderPage();
    const firstTrigger = screen.getByRole("button", { name: "Cetak" });
    fireEvent.pointerDown(firstTrigger, { button: 0, pointerType: "mouse" });
    expect(await screen.findByRole("menuitem", { name: "Cetak Bukti Penerimaan #1" })).toBeDefined();
    state.receiptStatus = "PENDING_APPROVAL";
    cleanup();
    renderPage();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Cetak" }), { button: 0, pointerType: "mouse" });
    expect(screen.queryByRole("menuitem", { name: "Cetak Bukti Penerimaan #1" })).toBeNull();
  });

  it("hides print menu without transfer read permission", () => {
    state.status = "COMPLETED";
    renderPage();
    expect(screen.queryByRole("button", { name: "Cetak" })).toBeNull();
  });

  it("gates Ajukan Persetujuan by prepare permission", () => {
    state.status = "PREPARED";
    renderPage();
    expect(screen.queryByRole("button", { name: "Ajukan Persetujuan" })).toBeNull();
    cleanup();
    state.permissions.add("warehouse:transfer:prepare");
    renderPage();
    expect(screen.getByRole("button", { name: "Ajukan Persetujuan" })).toBeDefined();
  });
});
