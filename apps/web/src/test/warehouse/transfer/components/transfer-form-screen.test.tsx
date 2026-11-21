/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Provider } from "jotai";
import { createStore } from "jotai/vanilla";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { TransferForm } from "@/features/warehouse/transfer/components/transfer-form";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
  useFormTransferCreate: () => ({ mutateAsync: vi.fn(), isPending: false }), useFormTransferEdit: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useTransferItemOptions: () => ({ data: [] }), useTransferWarehouses: () => ({ data: [] }),
  useActionTransferSubmit: () => ({ mutateAsync: vi.fn(), isPending: false }), useActionTransferSubmitCreated: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
afterEach(() => { cleanup(); });

function renderForm(allowed: boolean) {
  const store = createStore();
  store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: allowed ? [PERMISSIONS.warehouse.transferWrite] : [], profile: { first_name: "Staff", last_name: null, photo: null } });
  return render(<Provider store={store}><TransferForm /></Provider>);
}

describe("TransferForm permissions", () => {
  it("hides form actions without transfer write permission", () => {
    renderForm(false);
    expect(screen.queryByRole("button", { name: "Simpan Draft" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Simpan dan Ajukan" })).toBeNull();
  });

  it("shows form actions to a user with transfer write permission", () => {
    renderForm(true);
    expect(screen.getByRole("button", { name: "Simpan Draft" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Simpan dan Ajukan" })).toBeDefined();
  });
});
