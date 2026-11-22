/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Provider } from "jotai";
import { createStore } from "jotai/vanilla";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError } from "@/lib/api";
import { TransferForm } from "@/features/warehouse/transfer/components/transfer-form";

const mocks = vi.hoisted(() => ({
  create: vi.fn(), edit: vi.fn(), submit: vi.fn(), submitCreated: vi.fn(),
  pending: false,
  warehouses: [
    { slug: "wh-a", name: "Gudang A", type: ["RAW_MATERIAL"] },
    { slug: "wh-b", name: "Gudang B", type: ["RAW_MATERIAL"] },
  ],
  itemOptions: [{ slug: "item-a", code: "RM-1", name: "Barang A", good_qty: 5, reject_qty: 0 }],
}));
const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
  useFormTransferCreate: () => ({ mutateAsync: mocks.create, isPending: mocks.pending }),
  useFormTransferEdit: () => ({ mutateAsync: mocks.edit, isPending: mocks.pending }),
  useTransferItemOptions: () => ({ data: mocks.itemOptions }),
  useTransferWarehouses: () => ({ data: mocks.warehouses }),
  useActionTransferSubmit: () => ({ mutateAsync: mocks.submit, isPending: mocks.pending }),
  useActionTransferSubmitCreated: () => ({ mutateAsync: mocks.submitCreated, isPending: mocks.pending }),
}));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); mocks.pending = false; });

function renderForm(allowed: boolean) {
  const store = createStore();
  store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: allowed ? [PERMISSIONS.warehouse.transferWrite] : [], profile: { first_name: "Staff", last_name: null, photo: null } });
  return render(<Provider store={store}><TransferForm sourceWarehouse="wh-a" /></Provider>);
}

async function fillValidTransfer(qty = "1") {
  fireEvent.click(screen.getByRole("combobox", { name: "Gudang tujuan" }));
  fireEvent.click(await screen.findByRole("option", { name: "Gudang B" }));
  fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Barang" }));
  fireEvent.click(await screen.findByRole("option", { name: /RM-1 Barang A/ }));
  fireEvent.change(screen.getByRole("spinbutton", { name: /Jumlah \(stok 5\)/ }), { target: { value: qty } });
}

describe("TransferForm", () => {
  it("hides write actions without transfer permission", () => {
    renderForm(false);
    expect(screen.queryByRole("button", { name: "Simpan Draft" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Simpan dan Ajukan" })).toBeNull();
  });

  it("saves draft and allows draft quantity above available stock as information only", async () => {
    mocks.create.mockResolvedValue({ slug: "trf-a", version: 1 });
    renderForm(true);
    await fillValidTransfer("6");
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draft" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ source_warehouse_slug: "wh-a", destination_warehouse_slug: "wh-b", items: [{ item_slug: "item-a", stock_condition: "GOOD", qty: 6 }] })));
  });

  it("creates once and retries create-then-submit against saved draft", async () => {
    mocks.create.mockResolvedValue({ slug: "trf-a", version: 3 });
    mocks.submitCreated.mockRejectedValueOnce(new ApiClientError(500, "Gagal sementara")).mockResolvedValueOnce({ slug: "trf-a" });
    renderForm(true);
    await fillValidTransfer();
    fireEvent.click(screen.getByRole("button", { name: "Simpan dan Ajukan" }));
    await waitFor(() => expect(screen.getByText("Gagal sementara")).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "Simpan dan Ajukan" }));
    await waitFor(() => expect(mocks.submitCreated).toHaveBeenCalledTimes(2));
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.submitCreated).toHaveBeenNthCalledWith(1, { slug: "trf-a", expected_version: 3 });
    expect(mocks.submitCreated).toHaveBeenNthCalledWith(2, { slug: "trf-a", expected_version: 3 });
  });

  it("maps API validation details onto quantity field", async () => {
    mocks.create.mockRejectedValueOnce(new ApiClientError(422, "Invalid", { details: [{ path: ["items", 0, "qty"], message: "Jumlah tidak valid dari server" }] }));
    renderForm(true);
    await fillValidTransfer();
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draft" }));
    await waitFor(() => expect(screen.getByText("Jumlah tidak valid dari server")).toBeDefined());
  });

  it("shows duplicate line validation beside affected item row", async () => {
    renderForm(true);
    await fillValidTransfer();
    fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
    fireEvent.click(screen.getAllByRole("combobox", { name: "Barang" })[1]!);
    fireEvent.click(await screen.findByRole("option", { name: /RM-1 Barang A/ }));
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draft" }));
    await waitFor(() => expect(screen.getByText("Baris tidak boleh duplikat")).toBeDefined());
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("disables both submit actions while create is pending", () => {
    mocks.pending = true;
    renderForm(true);
    expect((screen.getByRole("button", { name: "Menyimpan..." }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Simpan dan Ajukan" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
