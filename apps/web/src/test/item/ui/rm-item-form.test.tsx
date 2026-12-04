// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getDefaultStore } from "jotai";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RmItemFormSheet } from "@/features/item/rm/components/rm-item-form-sheet";
import { seedRmIssuance } from "../../inventory/issuance/rm/rm-issuance-flag";
import { itemRow } from "../fixtures";

const state = vi.hoisted(() => ({
  createAsync: vi.fn(),
  updateAsync: vi.fn(),
}));

// The guard reads the router blocker. These tests keep it idle.
vi.mock("@/features/item/components/item-unit-conversion-field", async () => (await import("../fixtures")).itemUnitConversionFieldStub);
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
  // FG Forecast is inactive unless a test says so (BR5).
  setRmIssuanceFlag(true);
  state.createAsync.mockResolvedValue(itemRow({ type: "RM" }));
  state.updateAsync.mockResolvedValue(itemRow({ type: "RM" }));
});

afterEach(cleanup);

/** Sets `account.features.rm_issuance_enabled` in the default jotai store. False means FG Forecast is active (BR5). */
const setRmIssuanceFlag = (enabled: boolean) => seedRmIssuance(getDefaultStore(), enabled);

const OTH_TAPE = itemRow({ id: "7d3f1c2e-4b5a-4c6d-8e7f-9a0b1c2d3e4f", sku: "OTH-TAPE", type: "RM", name: "LAKBAN", is_others: true, size: null, gender: null });

function renderEdit() {
  render(<RmItemFormSheet item={OTH_TAPE} onClose={vi.fn()} onSavedRefreshFailed={vi.fn()} />);
}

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

describe("Others checkbox follows the RM Issuance flag (BR5, AC13, AC15)", () => {
  it("AC15 shows the Others checkbox while the flag is true", () => {
    renderCreate();

    expect(screen.getByRole("checkbox", { name: "Others" })).toBeTruthy();
  });

  it("AC13 shows no Others checkbox on edit while the flag is false, and the save keeps is_others true", async () => {
    setRmIssuanceFlag(false);
    renderEdit();

    expect(screen.queryByRole("checkbox", { name: "Others" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Nama", { exact: false }), { target: { value: "LAKBAN BENING" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(state.updateAsync).toHaveBeenCalledTimes(1));
    expect(state.updateAsync).toHaveBeenCalledWith({
      id: OTH_TAPE.id,
      body: expect.objectContaining({ name: "LAKBAN BENING", is_others: true, version: 1 }),
    });
  });

  it("sends the loaded is_others when the flag turns false after the user ticked Others (security F1)", async () => {
    const plainTape = itemRow({ id: "8e4a2d3f-5c6b-4d7e-9f80-0b1c2d3e4f50", sku: "OTH-PLAIN", type: "RM", name: "PITA", is_others: false, size: null, gender: null });
    render(<RmItemFormSheet item={plainTape} onClose={vi.fn()} onSavedRefreshFailed={vi.fn()} />);

    fireEvent.click(screen.getByRole("checkbox", { name: "Others" }));
    // The flag turns false while the panel is open: the checkbox goes away and the changed value must not be sent.
    act(() => setRmIssuanceFlag(false));
    expect(screen.queryByRole("checkbox", { name: "Others" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(state.updateAsync).toHaveBeenCalledTimes(1));
    expect(state.updateAsync).toHaveBeenCalledWith({
      id: plainTape.id,
      body: expect.objectContaining({ is_others: false, version: 1 }),
    });
  });

  it("sends is_others false on create while the flag is false", async () => {
    setRmIssuanceFlag(false);
    renderCreate();

    expect(screen.queryByRole("checkbox", { name: "Others" })).toBeNull();
    fireEvent.change(screen.getByLabelText("SKU", { exact: false }), { target: { value: "PKG-BOX-50" } });
    fireEvent.change(screen.getByLabelText("Nama", { exact: false }), { target: { value: "BOX 50" } });
    fireEvent.click(screen.getByRole("combobox", { name: "Kategori" }));
    fireEvent.click(await screen.findByRole("option", { name: "Parfum" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Satuan" }));
    fireEvent.click(await screen.findByRole("option", { name: "Botol" }));
    fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

    await waitFor(() => expect(state.createAsync).toHaveBeenCalledTimes(1));
    expect(state.createAsync).toHaveBeenCalledWith(expect.objectContaining({ sku: "PKG-BOX-50", is_others: false }));
  });
});
