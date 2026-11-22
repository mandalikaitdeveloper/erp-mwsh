/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TransferPolicyCard } from "@/features/warehouse/transfer/policy/components/policy-card";
import { Provider } from "jotai";
import { createStore } from "jotai/vanilla";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError } from "@/lib/api";

const update = vi.hoisted(() => vi.fn());
const reload = vi.hoisted(() => vi.fn());
const policy = vi.hoisted(() => ({ send_approval_enabled: true, receive_approval_enabled: true, revision: 2, updated_at: new Date("2026-01-02"), history: [{ revision: 2, before_send_enabled: false, after_send_enabled: true, before_receive_enabled: true, after_receive_enabled: true, reason: "SOP audit", actor: { id: "user-1", email: "admin@example.test" }, created_at: new Date("2026-01-02") }] }));
vi.mock("@/features/warehouse/transfer/policy/use.policy", () => ({ useTransferPolicy: () => ({ data: policy, isPending: false, isError: false, refetch: reload }), useActionUpdateTransferPolicy: () => ({ mutateAsync: update, isPending: false }) }));

function renderPolicy(allowed: boolean) {
  const store = createStore();
  store.set(currentUserAtom, { id: "user-1", email: "admin@example.test", status: "ACTIVE", role: "admin", permissions: allowed ? [PERMISSIONS.system.settingsManage] : [], profile: { first_name: "Admin", last_name: null, photo: null } });
  return render(<Provider store={store}><TransferPolicyCard /></Provider>);
}

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

describe("TransferPolicyCard", () => {
  it("requires reason, explains stale revision, and shows history", async () => {
    const conflict = new ApiClientError(409, "conflict", { code: "STOCK_TRANSFER_POLICY_STALE" });
    update.mockRejectedValue(conflict);
    renderPolicy(true);
    expect(screen.getByText("SOP audit")).toBeDefined();
    fireEvent.click(screen.getByRole("switch", { name: "Persetujuan sebelum kirim" }));
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
    await waitFor(() => expect(screen.getByText("Alasan wajib diisi")).toBeDefined());
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Perubahan SOP" } });
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
    await waitFor(() => expect(screen.getByText("Pengaturan sudah berubah. Muat ulang halaman.")).toBeDefined());
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
    expect(reload).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledWith({ send_approval_enabled: false, receive_approval_enabled: true, reason: "Perubahan SOP", expected_revision: 2 });
  });

  it("shows unmapped 422 API errors in a root alert", async () => {
    update.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal"));
    renderPolicy(true);
    fireEvent.click(screen.getByRole("switch", { name: "Persetujuan sebelum kirim" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Alasan perubahan/ }), { target: { value: "Perubahan SOP" } });
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Validasi gagal"));
  });

  it("maps 422 policy errors to reason and checks exact settings permission", async () => {
    update.mockRejectedValueOnce(new ApiClientError(422, "Invalid", { details: [{ path: ["reason"], message: "Alasan belum memenuhi kebijakan" }] }));
    renderPolicy(true);
    fireEvent.click(screen.getByRole("switch", { name: "Persetujuan sebelum kirim" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Alasan perubahan/ }), { target: { value: "Perubahan SOP" } });
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
    await waitFor(() => expect(screen.getByText("Alasan belum memenuhi kebijakan")).toBeDefined());
    expect(update).toHaveBeenCalledWith({ send_approval_enabled: false, receive_approval_enabled: true, reason: "Perubahan SOP", expected_revision: 2 });
    cleanup();
    renderPolicy(false);
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("shows policy read-only without settings permission", () => {
    renderPolicy(false);
    expect(screen.getByText("Persetujuan sebelum kirim: Aktif")).toBeDefined();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button", { name: "Terapkan" })).toBeNull();
  });
});
