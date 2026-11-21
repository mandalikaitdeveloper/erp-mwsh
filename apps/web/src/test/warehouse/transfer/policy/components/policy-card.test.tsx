/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TransferPolicyCard } from "@/features/warehouse/transfer/policy/components/policy-card";

const permission = vi.hoisted(() => ({ allowed: true }));
const update = vi.hoisted(() => vi.fn());
const policy = vi.hoisted(() => ({ send_approval_enabled: true, receive_approval_enabled: true, revision: 2, updated_at: new Date("2026-01-02"), history: [{ revision: 2, before_send_enabled: false, after_send_enabled: true, before_receive_enabled: true, after_receive_enabled: true, reason: "SOP audit", actor: { id: "user-1", email: "admin@example.test" }, created_at: new Date("2026-01-02") }] }));
vi.mock("@/features/warehouse/transfer/policy/use.policy", () => ({ useTransferPolicy: () => ({ data: policy, isPending: false, isError: false }), useUpdateTransferPolicy: () => ({ mutateAsync: update, isPending: false }) }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => permission.allowed }) }));

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });
beforeEach(() => {
  permission.allowed = true;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

describe("TransferPolicyCard", () => {
  it("requires reason, explains stale revision, and shows history", async () => {
    const conflict = Object.assign(new Error("conflict"), { status: 409 });
    update.mockRejectedValue(conflict);
    render(<TransferPolicyCard />);
    expect(screen.getByText("SOP audit")).toBeDefined();
    fireEvent.click(screen.getByRole("switch", { name: "Persetujuan sebelum kirim" }));
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
    expect(update).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Perubahan SOP" } });
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
    await waitFor(() => expect(screen.getByText(/sudah diubah pengguna lain/i)).toBeDefined());
  });

  it("shows policy read-only without settings permission", () => {
    permission.allowed = false;
    render(<TransferPolicyCard />);
    expect(screen.getByText("Persetujuan sebelum kirim: Aktif")).toBeDefined();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button", { name: "Terapkan" })).toBeNull();
  });
});
