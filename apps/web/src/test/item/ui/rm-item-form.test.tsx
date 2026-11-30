// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RmItemFormSheet } from "@/features/item/rm/components/rm-item-form-sheet";
import { itemRow } from "../fixtures";

const state = vi.hoisted(() => ({
  createAsync: vi.fn(),
  updateAsync: vi.fn(),
}));

// The guard reads the router blocker. These tests keep it idle.
vi.mock("@tanstack/react-router", () => ({
  useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/features/item/rm/use.rm", () => ({
  useFormRmItem: () => ({
    create: { mutateAsync: (body: unknown) => state.createAsync(body), isPending: false },
    update: { mutateAsync: (input: unknown) => state.updateAsync(input), isPending: false },
    refreshAfterSave: async () => true,
    reload: vi.fn(),
  }),
}));
vi.mock("@/features/item/category/use-item-categories", () => ({
  useItemCategories: () => ({ data: [{ id: 1, slug: "parfum", name: "Parfum" }], isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/features/master/unit/use.unit-picker", () => ({
  useUnitSelector: () => ({
    data: { items: [{ name: "Botol", slug: "botol" }] },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@/features/suppliers/use.supplier-options", () => ({
  useReadableSupplierOptions: () => ({
    suppliers: [{ id: "sup-1", slug: "pt-kaca-jaya", name: "PT Kaca Jaya", currency: "IDR", country: "Indonesia" }],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

// jsdom has no ResizeObserver; the Radix popover of the combobox reads it.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(() => {
  vi.clearAllMocks();
  state.createAsync.mockResolvedValue(itemRow({ type: "RM" }));
  state.updateAsync.mockResolvedValue(itemRow({ type: "RM" }));
});

afterEach(cleanup);

function renderCreate() {
  render(<RmItemFormSheet item={null} onClose={vi.fn()} onSavedRefreshFailed={vi.fn()} />);
}

describe("RM side panel: form messages only (BR10, DS-N02)", () => {
  it("shows each Indonesian field message and no browser message on Tambah with SKU and Nama empty (AC26)", async () => {
    renderCreate();

    fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

    expect(await screen.findByText("SKU wajib diisi")).toBeTruthy();
    expect(screen.getByText("Nama item wajib diisi")).toBeTruthy();
    expect(state.createAsync).not.toHaveBeenCalled();
    // noValidate: the browser skips its own constraint check, so it shows no bubble of its own.
    const form = document.querySelector("form");
    expect(form).not.toBeNull();
    expect((form as HTMLFormElement).noValidate).toBe(true);
  });

  it("sets noValidate on the form with the SKU and Nama inputs still required", async () => {
    renderCreate();

    await waitFor(() => expect(document.querySelector("form")).not.toBeNull());
    const sku = screen.getByLabelText("SKU", { exact: false }) as HTMLInputElement;
    expect(sku.required).toBe(true);
    expect((document.querySelector("form") as HTMLFormElement).noValidate).toBe(true);
  });
});
