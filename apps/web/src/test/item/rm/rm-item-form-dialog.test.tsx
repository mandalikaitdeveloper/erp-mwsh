// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RmItemFormDialog } from "@/features/item/rm/components/rm-item-form-dialog";
import { ApiClientError } from "@/lib/api";
import { itemRow } from "../fixtures";

const state = vi.hoisted(() => ({
  createAsync: vi.fn(),
  updateAsync: vi.fn(),
}));

vi.mock("@/features/item/rm/use.rm", () => ({
  useFormRmItem: () => ({
    create: { mutateAsync: (body: unknown) => state.createAsync(body), isPending: false },
    update: { mutateAsync: (input: unknown) => state.updateAsync(input), isPending: false },
  }),
}));
vi.mock("@/features/item/category/use-item-categories", () => ({
  useItemCategories: () => ({
    data: [{ id: 1, slug: "parfum", name: "Parfum" }],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@/features/master/unit/use.unit-picker", () => ({
  useUnitSelector: () => ({
    data: { items: [{ name: "Botol", slug: "botol" }, { name: "Kilogram", slug: "kilogram" }] },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

const RM_ID = "9c4e2b1a-7d3f-4a5b-8e6c-2f1a0b9d8c7e";
const SKU_MESSAGE = "SKU tidak boleh diawali ', =, +, -, @, tab, atau CR";

// jsdom has no ResizeObserver; the Radix popover of the combobox and select reads it.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  // jsdom lacks the pointer and scroll APIs that Radix popovers call.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(() => {
  vi.clearAllMocks();
  state.createAsync.mockResolvedValue(itemRow({ type: "RM" }));
  state.updateAsync.mockResolvedValue(itemRow({ type: "RM" }));
});

afterEach(() => {
  cleanup();
});

function renderCreate(onOpenChange = vi.fn()) {
  render(<RmItemFormDialog open item={null} onOpenChange={onOpenChange} />);
  return onOpenChange;
}

function editRow(version: number) {
  return itemRow({
    id: RM_ID,
    sku: "A10M-GOR",
    type: "RM",
    name: "Alkohol 96",
    category: { id: 1, slug: "parfum", name: "Parfum" },
    unit: "Botol",
    size: null,
    gender: null,
    min_stock: 12.5,
    is_others: true,
    version,
    description: null,
  });
}

function renderEdit(onOpenChange = vi.fn()) {
  render(<RmItemFormDialog open item={editRow(3)} onOpenChange={onOpenChange} />);
  return onOpenChange;
}

function typeInto(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

// Fills every required field. The category is a new name, so it goes in through "Buat baru".
function fillCreateForm(sku: string) {
  typeInto("SKU", sku);
  typeInto("Nama", "Alkohol 96");
  fireEvent.click(screen.getByRole("combobox", { name: "Kategori" }));
  fireEvent.change(screen.getByPlaceholderText("Cari atau buat baru..."), { target: { value: "Botol" } });
  fireEvent.click(screen.getByRole("option", { name: "Buat baru: Botol" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Satuan" }));
  fireEvent.click(screen.getByRole("option", { name: "Botol" }));
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
}

describe("RM create dialog", () => {
  it("shows the create title and no type field (BR1)", () => {
    renderCreate();

    expect(screen.getByRole("heading", { name: "Tambah Raw Material" })).toBeTruthy();
    expect(screen.queryByLabelText("Tipe")).toBeNull();
  });

  it("sends the new category by name, the unit, and the default status (AC9)", async () => {
    const onOpenChange = renderCreate();

    fillCreateForm("A10M-GOR");
    submit();

    await waitFor(() => expect(onOpenChange.mock.calls).toEqual([[false]]));
    expect(state.createAsync.mock.calls).toEqual([[{
      sku: "A10M-GOR",
      name: "Alkohol 96",
      category: "Botol",
      unit: "Botol",
      status: "ACTIVE",
      description: "",
      min_stock: null,
      is_others: false,
    }]]);
  });

  it("sends a new unit typed by name, and the category from the list (BR21, AC23)", async () => {
    const onOpenChange = renderCreate();

    typeInto("SKU", "A10M-GOR");
    typeInto("Nama", "Alkohol 96");
    fireEvent.click(screen.getByRole("combobox", { name: "Kategori" }));
    fireEvent.click(screen.getByRole("option", { name: "Parfum" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Satuan" }));
    fireEvent.change(screen.getByPlaceholderText("Cari atau buat baru..."), { target: { value: "ROLL" } });
    fireEvent.click(screen.getByRole("option", { name: "Buat baru: ROLL" }));
    submit();

    await waitFor(() => expect(onOpenChange.mock.calls).toEqual([[false]]));
    expect(state.createAsync.mock.calls).toEqual([[{
      sku: "A10M-GOR",
      name: "Alkohol 96",
      category: "Parfum",
      unit: "ROLL",
      status: "ACTIVE",
      description: "",
      min_stock: null,
      is_others: false,
    }]]);
  });

  it("refuses a create without a category with a field error and sends nothing (AC23)", async () => {
    const onOpenChange = renderCreate();

    typeInto("SKU", "A10M-GOR");
    typeInto("Nama", "Alkohol 96");
    fireEvent.click(screen.getByRole("combobox", { name: "Satuan" }));
    fireEvent.click(screen.getByRole("option", { name: "Botol" }));
    submit();

    expect(await screen.findByText("Kategori wajib diisi")).toBeTruthy();
    expect(state.createAsync.mock.calls).toEqual([]);
    expect(onOpenChange.mock.calls).toEqual([]);
  });

  it("refuses a create without a unit with a field error and sends nothing (BR21)", async () => {
    const onOpenChange = renderCreate();

    typeInto("SKU", "A10M-GOR");
    typeInto("Nama", "Alkohol 96");
    fireEvent.click(screen.getByRole("combobox", { name: "Kategori" }));
    fireEvent.click(screen.getByRole("option", { name: "Parfum" }));
    submit();

    expect(await screen.findByText("Unit wajib diisi")).toBeTruthy();
    expect(state.createAsync.mock.calls).toEqual([]);
    expect(onOpenChange.mock.calls).toEqual([]);
  });

  it("refuses a SKU that starts with a formula with a SKU field error and sends nothing (AC6)", async () => {
    const onOpenChange = renderCreate();

    fillCreateForm("=SUM(A1)");
    submit();

    expect(await screen.findByText(SKU_MESSAGE)).toBeTruthy();
    expect(state.createAsync.mock.calls).toEqual([]);
    expect(onOpenChange.mock.calls).toEqual([]);
  });

  it("refuses a SKU of 101 characters with a SKU field error (AC7)", async () => {
    renderCreate();

    fillCreateForm("A".repeat(101));
    submit();

    expect(await screen.findByText("SKU tidak boleh lebih dari 100 karakter")).toBeTruthy();
    expect(state.createAsync.mock.calls).toEqual([]);
  });

  it("sends a SKU of 100 characters (AC7)", async () => {
    renderCreate();

    fillCreateForm("A".repeat(100));
    submit();

    await waitFor(() => expect(state.createAsync.mock.calls.map(([body]) => body.sku)).toEqual(["A".repeat(100)]));
  });

  it("shows the SKU field error when another item already uses the SKU (AC4)", async () => {
    const onOpenChange = renderCreate();
    state.createAsync.mockRejectedValueOnce(new ApiClientError(409, "SKU sudah dipakai item lain", {
      code: "SKU_TAKEN",
    }));

    fillCreateForm("A10M-GOR");
    submit();

    expect(await screen.findByText("SKU sudah dipakai item lain")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Tambah Raw Material" })).toBeTruthy();
    expect(onOpenChange.mock.calls).toEqual([]);
  });

  it("maps a 422 detail onto the field it names", async () => {
    renderCreate();
    state.createAsync.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", {
      details: [{ path: ["name"], message: "Nama item sudah dipakai" }],
    }));

    fillCreateForm("A10M-GOR");
    submit();

    expect(await screen.findByText("Nama item sudah dipakai")).toBeTruthy();
  });
});

describe("RM create dialog double submit (F-1)", () => {
  it("sends one create for two fast submits and shows no SKU error", async () => {
    const onOpenChange = renderCreate();
    // A second request would meet the saved SKU: the backend answers 409 SKU_TAKEN.
    let calls = 0;
    state.createAsync.mockImplementation(() => {
      calls += 1;
      return calls === 1
        ? Promise.resolve(itemRow({ type: "RM" }))
        : Promise.reject(new ApiClientError(409, "SKU sudah dipakai item lain", { code: "SKU_TAKEN" }));
    });

    fillCreateForm("A10M-GOR");
    submit();
    submit();

    await waitFor(() => expect(onOpenChange.mock.calls).toEqual([[false]]));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(state.createAsync.mock.calls).toHaveLength(1);
    expect(screen.queryByText("SKU sudah dipakai item lain")).toBeNull();
  });
});

describe("RM edit dialog", () => {
  it("sends the version the row was read at", async () => {
    renderEdit();

    expect(screen.getByRole("heading", { name: "Edit Raw Material" })).toBeTruthy();
    typeInto("Nama", "Alkohol 70");
    submit();

    await waitFor(() => expect(state.updateAsync.mock.calls).toHaveLength(1));
    expect(state.updateAsync.mock.calls).toEqual([[{
      id: RM_ID,
      body: {
        name: "Alkohol 70",
        category: "Parfum",
        unit: "Botol",
        status: "ACTIVE",
        description: "",
        min_stock: 12.5,
        is_others: true,
        version: 3,
      },
    }]]);
  });

  it("sends the version the dialog opened with, not a newer one that arrives while it is open (D12, F-1)", async () => {
    const item = editRow(3);
    const { rerender } = render(<RmItemFormDialog open item={item} onOpenChange={vi.fn()} />);
    rerender(<RmItemFormDialog open item={{ ...item, version: 4 }} onOpenChange={vi.fn()} />);

    submit();

    await waitFor(() => expect(state.updateAsync.mock.calls).toHaveLength(1));
    const [{ body }] = state.updateAsync.mock.calls[0] as [{ body: Record<string, unknown> }];
    expect(body.version).toBe(3);
  });

  it("shows the SKU read only and sends no SKU on edit (AC22, BR20)", async () => {
    renderEdit();

    const sku = screen.getByLabelText("SKU") as HTMLInputElement;
    expect(sku.value).toBe("A10M-GOR");
    expect(sku.readOnly).toBe(true);

    submit();

    await waitFor(() => expect(state.updateAsync.mock.calls).toHaveLength(1));
    const [{ body }] = state.updateAsync.mock.calls[0] as [{ body: Record<string, unknown> }];
    expect(body).not.toHaveProperty("sku");
  });

  it("shows the stale message and keeps the dialog open on 409 STALE_VERSION (AC20a)", async () => {
    const onOpenChange = renderEdit();
    state.updateAsync.mockRejectedValueOnce(new ApiClientError(409, "Item sudah berubah. Muat ulang lalu coba lagi.", {
      code: "STALE_VERSION",
    }));

    submit();

    expect(await screen.findByText("Data sudah diubah pengguna lain. Muat ulang lalu coba lagi.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Edit Raw Material" })).toBeTruthy();
    expect(onOpenChange.mock.calls).toEqual([]);
  });
});
