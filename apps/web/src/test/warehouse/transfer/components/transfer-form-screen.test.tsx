/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TransferForm } from "@/features/warehouse/transfer/components/transfer-form";

const permissions = vi.hoisted(() => new Set<string>());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => permissions.has(key), hasAny: () => false, hasAll: () => false }) }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
  useTransferCreate: () => ({ mutateAsync: vi.fn(), isPending: false }), useTransferEdit: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useTransferItemOptions: () => ({ data: [] }), useTransferWarehouses: () => ({ data: [] }),
  useTransferSubmit: () => ({ mutateAsync: vi.fn(), isPending: false }), useTransferSubmitCreated: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
afterEach(() => { cleanup(); permissions.clear(); });

describe("TransferForm permissions", () => {
  it("hides form actions without transfer write permission", () => {
    render(<TransferForm />);
    expect(screen.queryByRole("button", { name: "Simpan Draft" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Simpan dan Ajukan" })).toBeNull();
  });
});
