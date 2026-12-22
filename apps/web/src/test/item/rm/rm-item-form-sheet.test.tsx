// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { act } from "@testing-library/react";
import { getDefaultStore } from "jotai";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ITEM_PREFERRED_REQUIRED_MESSAGE, type ResponseItemSupplierDTO } from "@erp/shared/item/item-supplier.schema";
import { RmItemFormSheet } from "@/features/item/rm/components/rm-item-form-sheet";
import { ApiClientError } from "@/lib/api";
import { seedRmIssuance } from "../issuance/rm-issuance-flag";
import { itemRow } from "../fixtures";

const state = vi.hoisted(() => ({
  createAsync: vi.fn(),
  updateAsync: vi.fn(),
  pending: false,
}));

// The guard reads the router blocker. These tests keep it idle; the close question is tested with changed data.
vi.mock("@/features/item/components/item-unit-conversion-field", async () => (await import("../fixtures")).itemUnitConversionFieldStub);
vi.mock("@tanstack/react-router", () => ({
  useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/features/item/rm/use.rm", () => ({
  useFormRmItem: () => ({
    create: { mutateAsync: (body: unknown) => state.createAsync(body), isPending: state.pending },
    update: { mutateAsync: (input: unknown) => state.updateAsync(input), isPending: state.pending },
    refreshAfterSave: async () => true,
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
// The supplier section reads the readable supplier list.
vi.mock("@/features/suppliers/use.supplier-options", () => ({
  useReadableSupplierOptions: () => ({
    suppliers: [{ id: "sup-1", slug: "pt-kaca-jaya", name: "PT Kaca Jaya", currency: "IDR", country: "Indonesia" }],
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
  state.pending = false;
  // FG Forecast is inactive here, so the form shows the Others checkbox (BR5). The flag-false cases live in ui/rm-item-form.test.tsx.
  seedRmIssuance(getDefaultStore(), true);
  state.createAsync.mockResolvedValue(itemRow({ type: "RM" }));
  state.updateAsync.mockResolvedValue(itemRow({ type: "RM" }));
});

afterEach(() => {
  cleanup();
});

function renderCreate(onClose = vi.fn()) {
  render(<RmItemFormSheet item={null} onClose={onClose} onSavedRefreshFailed={vi.fn()} />);
  return onClose;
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

function renderEdit(onClose = vi.fn()) {
  render(<RmItemFormSheet item={editRow(3)} onClose={onClose} onSavedRefreshFailed={vi.fn()} />);
  return onClose;
}

function typeInto(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { exact: false }), { target: { value } });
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

// The text of each field label in DOM order. A required mark is its own element, so getByText cannot read it.
function formLabels() {
  return Array.from(document.querySelectorAll("label")).map((label) => label.textContent?.replace(/\s+/g, " ").trim());
}

function submitCreate() {
  fireEvent.click(screen.getByRole("button", { name: "Tambah" }));
}

function submitEdit() {
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
}

describe("RM create side panel", () => {
  it("shows the create title and no type field (BR1)", () => {
    renderCreate();

    expect(screen.getByRole("heading", { name: "Tambah Bahan Baku" })).toBeTruthy();
    expect(screen.queryByLabelText("Tipe")).toBeNull();
  });

  it("lists the fields in one column in the order of ui.md (O01)", () => {
    renderCreate();

    expect(formLabels()).toEqual([
      "SKU*",
      "Nama*",
      "Kategori *",
      "Satuan *",
      "Konversi",
      "Status",
      "Deskripsi",
      "Min Stock",
      "Others",
      "Wajib uji khusus",
    ]);
  });

  it("shows the Wajib uji khusus help text and sends the ticked flag (AC1, DS-O01)", async () => {
    const onClose = renderCreate();

    expect(screen.getByText("QC wajib mencatat uji khusus saat Cek Kualitas item ini.")).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Wajib uji khusus" }).getAttribute("aria-checked")).toBe("false");
    fillCreateForm("A10M-GOR");
    fireEvent.click(screen.getByRole("checkbox", { name: "Wajib uji khusus" }));
    submitCreate();

    await waitFor(() => expect(onClose.mock.calls).toEqual([[]]));
    expect(state.createAsync.mock.calls[0]?.[0]).toMatchObject({ special_test_required: true });
  });

  it("marks SKU, Nama, Kategori, and Satuan as required (DS-O01)", () => {
    renderCreate();

    expect(screen.getByRole("textbox", { name: "SKU*" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Nama*" })).toBeTruthy();
    expect(formLabels()).toContain("Kategori *");
    expect(formLabels()).toContain("Satuan *");
  });

  it("finishes with Tambah in the success variant and Batal beside it (W01, B01)", () => {
    renderCreate();

    const tambah = screen.getByRole("button", { name: "Tambah" });
    expect(tambah.className).toContain("bg-success");
    expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    expect(screen.getByRole("button", { name: "Batal" })).toBeTruthy();
  });

  it("sends the new category by name, the unit, and the default status (AC9)", async () => {
    const onClose = renderCreate();

    fillCreateForm("A10M-GOR");
    submitCreate();

    await waitFor(() => expect(onClose.mock.calls).toEqual([[]]));
    expect(state.createAsync.mock.calls).toEqual([[{
      sku: "A10M-GOR",
      name: "Alkohol 96",
      category: "Botol",
      unit: "Botol",
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      min_stock: null,
      is_others: false,
      special_test_required: false,
      suppliers: [],
    }]]);
  });

  it("sends a new unit typed by name, and the category from the list (BR21, AC23)", async () => {
    const onClose = renderCreate();

    typeInto("SKU", "A10M-GOR");
    typeInto("Nama", "Alkohol 96");
    fireEvent.click(screen.getByRole("combobox", { name: "Kategori" }));
    fireEvent.click(screen.getByRole("option", { name: "Parfum" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Satuan" }));
    fireEvent.change(screen.getByPlaceholderText("Cari atau buat baru..."), { target: { value: "ROLL" } });
    fireEvent.click(screen.getByRole("option", { name: "Buat baru: ROLL" }));
    submitCreate();

    await waitFor(() => expect(onClose.mock.calls).toEqual([[]]));
    expect(state.createAsync.mock.calls).toEqual([[{
      sku: "A10M-GOR",
      name: "Alkohol 96",
      category: "Parfum",
      unit: "ROLL",
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      min_stock: null,
      is_others: false,
      special_test_required: false,
      suppliers: [],
    }]]);
  });

  it("refuses a create without a category with a field error and sends nothing (AC23)", async () => {
    const onClose = renderCreate();

    typeInto("SKU", "A10M-GOR");
    typeInto("Nama", "Alkohol 96");
    fireEvent.click(screen.getByRole("combobox", { name: "Satuan" }));
    fireEvent.click(screen.getByRole("option", { name: "Botol" }));
    submitCreate();

    expect(await screen.findByText("Kategori wajib diisi")).toBeTruthy();
    expect(state.createAsync.mock.calls).toEqual([]);
    expect(onClose.mock.calls).toEqual([]);
  });

  it("refuses a create without a unit with a field error and sends nothing (BR21)", async () => {
    const onClose = renderCreate();

    typeInto("SKU", "A10M-GOR");
    typeInto("Nama", "Alkohol 96");
    fireEvent.click(screen.getByRole("combobox", { name: "Kategori" }));
    fireEvent.click(screen.getByRole("option", { name: "Parfum" }));
    submitCreate();

    expect(await screen.findByText("Unit wajib diisi")).toBeTruthy();
    expect(state.createAsync.mock.calls).toEqual([]);
    expect(onClose.mock.calls).toEqual([]);
  });

  it("refuses a SKU that starts with a formula with a SKU field error and sends nothing (AC6)", async () => {
    const onClose = renderCreate();

    fillCreateForm("=SUM(A1)");
    submitCreate();

    expect(await screen.findByText(SKU_MESSAGE)).toBeTruthy();
    expect(state.createAsync.mock.calls).toEqual([]);
    expect(onClose.mock.calls).toEqual([]);
  });

  it("refuses a SKU of 101 characters with a SKU field error (AC7)", async () => {
    renderCreate();

    fillCreateForm("A".repeat(101));
    submitCreate();

    expect(await screen.findByText("SKU tidak boleh lebih dari 100 karakter")).toBeTruthy();
    expect(state.createAsync.mock.calls).toEqual([]);
  });

  it("sends a SKU of 100 characters (AC7)", async () => {
    renderCreate();

    fillCreateForm("A".repeat(100));
    submitCreate();

    await waitFor(() => expect(state.createAsync.mock.calls.map(([body]) => body.sku)).toEqual(["A".repeat(100)]));
  });

  it("shows the SKU field error when another item already uses the SKU (AC4)", async () => {
    const onClose = renderCreate();
    state.createAsync.mockRejectedValueOnce(new ApiClientError(409, "SKU sudah dipakai item lain", {
      code: "SKU_TAKEN",
    }));

    fillCreateForm("A10M-GOR");
    submitCreate();

    expect(await screen.findByText("SKU sudah dipakai item lain. Pakai SKU lain.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Tambah Bahan Baku" })).toBeTruthy();
    expect(onClose.mock.calls).toEqual([]);
  });

  it("maps a 422 detail onto the field it names", async () => {
    renderCreate();
    state.createAsync.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", {
      details: [{ path: ["name"], message: "Nama item sudah dipakai" }],
    }));

    fillCreateForm("A10M-GOR");
    submitCreate();

    expect(await screen.findByText("Nama item sudah dipakai")).toBeTruthy();
  });
});

describe("RM create side panel double submit (F-1)", () => {
  it("sends one create for two fast submits and shows no SKU error", async () => {
    const onClose = renderCreate();
    // A second request would meet the saved SKU: the backend answers 409 SKU_TAKEN.
    let calls = 0;
    state.createAsync.mockImplementation(() => {
      calls += 1;
      return calls === 1
        ? Promise.resolve(itemRow({ type: "RM" }))
        : Promise.reject(new ApiClientError(409, "SKU sudah dipakai item lain", { code: "SKU_TAKEN" }));
    });

    fillCreateForm("A10M-GOR");
    submitCreate();
    submitCreate();

    await waitFor(() => expect(onClose.mock.calls).toEqual([[]]));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(state.createAsync.mock.calls).toHaveLength(1);
    expect(screen.queryByText("SKU sudah dipakai item lain. Pakai SKU lain.")).toBeNull();
  });
});

describe("RM edit side panel", () => {
  it("shows the title with the SKU and the SKU as plain text, not an input (AC22, O03)", () => {
    renderEdit();

    expect(screen.getByRole("heading", { name: "Ubah Bahan Baku A10M-GOR" })).toBeTruthy();
    expect(screen.getByText("A10M-GOR")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: /^SKU/ })).toBeNull();
  });

  it("finishes with Simpan in the success variant (W01, B01)", () => {
    renderEdit();

    const simpan = screen.getByRole("button", { name: "Simpan" });
    expect(simpan.className).toContain("bg-success");
    expect(screen.queryByRole("button", { name: "Tambah" })).toBeNull();
  });

  it("sends the version the row was read at", async () => {
    renderEdit();

    typeInto("Nama", "Alkohol 70");
    submitEdit();

    await waitFor(() => expect(state.updateAsync.mock.calls).toHaveLength(1));
    expect(state.updateAsync.mock.calls).toEqual([[{
      id: RM_ID,
      body: {
        name: "Alkohol 70",
        category: "Parfum",
        unit: "Botol",
        unit_conversion_id: null,
        status: "ACTIVE",
        description: "",
        min_stock: 12.5,
        is_others: true,
        special_test_required: false,
        suppliers: [],
        version: 3,
      },
    }]]);
  });

  it("sends the version the panel opened with, not a newer one that arrives while it is open (D12, F-1)", async () => {
    const item = editRow(3);
    const { rerender } = render(<RmItemFormSheet item={item} onClose={vi.fn()} onSavedRefreshFailed={vi.fn()} />);
    rerender(<RmItemFormSheet item={{ ...item, version: 4 }} onClose={vi.fn()} onSavedRefreshFailed={vi.fn()} />);

    submitEdit();

    await waitFor(() => expect(state.updateAsync.mock.calls).toHaveLength(1));
    const [{ body }] = state.updateAsync.mock.calls[0] as [{ body: Record<string, unknown> }];
    expect(body.version).toBe(3);
  });

  it("sends no SKU on edit (AC22, BR20)", async () => {
    renderEdit();

    submitEdit();

    await waitFor(() => expect(state.updateAsync.mock.calls).toHaveLength(1));
    const [{ body }] = state.updateAsync.mock.calls[0] as [{ body: Record<string, unknown> }];
    expect(body).not.toHaveProperty("sku");
  });

  it("shows the stale message and keeps the panel open on 409 STALE_VERSION (AC20a)", async () => {
    const onClose = renderEdit();
    state.updateAsync.mockRejectedValueOnce(new ApiClientError(409, "Item sudah berubah. Muat ulang lalu coba lagi.", {
      code: "STALE_VERSION",
    }));

    submitEdit();

    expect(await screen.findByText("Data sudah diubah pengguna lain. Muat ulang lalu coba lagi.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Ubah Bahan Baku A10M-GOR" })).toBeTruthy();
    expect(onClose.mock.calls).toEqual([]);
  });

  it("shows the server message on 409 UNIT_IN_RECIPE_LINE and keeps the panel open (BR47, AC105)", async () => {
    const onClose = renderEdit();
    const message = "Satuan PCS KTP masih dipakai di resep: KTP-GOR. Ubah baris resep itu dulu.";
    state.updateAsync.mockRejectedValueOnce(new ApiClientError(409, message, {
      code: "UNIT_IN_RECIPE_LINE",
      details: { units: [{ unit_id: 4, name: "PCS KTP", recipes: ["KTP-GOR"], recipes_total: 1 }] },
    }));

    submitEdit();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(message);
    expect(screen.queryByText("Item belum tersimpan. Periksa isian lalu coba lagi.")).toBeNull();
    expect(screen.getByRole("heading", { name: "Ubah Bahan Baku A10M-GOR" })).toBeTruthy();
    expect(onClose.mock.calls).toEqual([]);
  });

  it("keeps the generic failed-save text for another 409 code", async () => {
    renderEdit();
    state.updateAsync.mockRejectedValueOnce(new ApiClientError(409, "Konflik lain", { code: "SOMETHING_ELSE" }));

    submitEdit();

    expect(await screen.findByText("Item belum tersimpan. Periksa isian lalu coba lagi.")).toBeTruthy();
    expect(screen.queryByText("Konflik lain")).toBeNull();
  });
});

const KACA_LINK: ResponseItemSupplierDTO = {
  supplier_slug: "pt-kaca-jaya",
  supplier_name: "PT Kaca Jaya",
  supplier_country: "Indonesia",
  supplier_source: "LOCAL",
  supplier_currency: "IDR",
  currency: "IDR",
  unit_price: 85000,
  min_buy: null,
  lead_time: 14,
  is_preferred: true,
};

/** The edit panel of an RM item with the given supplier data (S2). */
function renderEditItem(extra: Parameters<typeof itemRow>[0]) {
  render(<RmItemFormSheet item={{ ...editRow(3), ...extra }} onClose={vi.fn()} onSavedRefreshFailed={vi.fn()} />);
}

describe("RM Supplier section (S2, DS-F04, BR4, BR8)", () => {
  it("shows the supplier heading and helper text on create, with no rows", () => {
    renderCreate();

    expect(screen.getByRole("heading", { name: "Supplier (0/5)" })).toBeTruthy();
    expect(screen.getByText("Harga, mata uang, MOQ, lead time, dan supplier utama.")).toBeTruthy();
  });

  it("counts the loaded rows in the heading (ui.md)", () => {
    renderEditItem({ suppliers: [KACA_LINK] });

    expect(screen.getByRole("heading", { name: "Supplier (1/5)" })).toBeTruthy();
  });

  it("disables Tambah Supplier at 5 rows and gives the reason (AC6)", () => {
    const suppliers = Array.from({ length: 5 }, (_, index) => ({
      ...KACA_LINK,
      supplier_slug: `supplier-${index}`,
      supplier_name: `Supplier Kelima ${index}`,
      is_preferred: index === 0,
    }));
    renderEditItem({ suppliers });

    expect((screen.getByRole("button", { name: "Tambah Supplier" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Maksimal 5 supplier per item.")).toBeTruthy();
  });

  it("marks the first added supplier row as Utama (AC17)", () => {
    renderCreate();

    fireEvent.click(screen.getByRole("button", { name: "Tambah Supplier" }));

    expect(screen.getByRole("switch", { name: "Utama supplier 1" }).getAttribute("aria-checked")).toBe("true");
  });

  it("moves Utama to the first remaining row when the editor removes the Utama row (AC17)", () => {
    renderEditItem({
      suppliers: [
        { ...KACA_LINK, is_preferred: false },
        { ...KACA_LINK, supplier_slug: "aroma-prima", supplier_name: "Aroma Prima", is_preferred: true },
        { ...KACA_LINK, supplier_slug: "cv-botol-baru", supplier_name: "CV Botol Baru", is_preferred: false },
      ],
    });

    fireEvent.click(screen.getAllByRole("button", { name: "Hapus Supplier" })[1] as HTMLElement);

    expect(screen.getByRole("heading", { name: "Supplier (2/5)" })).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Utama supplier 1" }).getAttribute("aria-checked")).toBe("true");
  });

  it("shows the Utama message on the supplier section when the server refuses the rows (AC16)", async () => {
    state.updateAsync.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", {
      details: [{ path: ["suppliers"], message: ITEM_PREFERRED_REQUIRED_MESSAGE }],
    }));
    renderEditItem({ suppliers: [KACA_LINK] });

    submitEdit();

    await waitFor(() => {
      const section = screen.getByRole("region", { name: "Supplier (1/5)" });
      expect(within(section).getByText("Pilih satu supplier utama")).toBeTruthy();
    });
  });

  it("shows the read-only Alert and no editable supplier control when can_edit_suppliers is false (BR8)", () => {
    renderEditItem({ suppliers: [KACA_LINK], can_edit_suppliers: false });

    expect(screen.getByText("Anda tidak punya akses ke semua supplier item ini, jadi supplier tidak bisa diubah.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah Supplier" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Hapus Supplier" })).toBeNull();
    expect((screen.getByRole("combobox", { name: "Supplier 1" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("sends the supplier rows on Simpan (AC3)", async () => {
    renderEditItem({ suppliers: [KACA_LINK] });

    submitEdit();

    await waitFor(() => expect(state.updateAsync.mock.calls).toHaveLength(1));
    const [{ body }] = state.updateAsync.mock.calls[0] as [{ body: Record<string, unknown> }];
    expect(body.suppliers).toStrictEqual([{
      supplier_slug: "pt-kaca-jaya",
      currency: "IDR",
      unit_price: 85000,
      min_buy: null,
      lead_time: 14,
      is_preferred: true,
    }]);
  });

  it("omits suppliers on Simpan when the section is read-only, so the stored rows stay (BR8)", async () => {
    renderEditItem({ suppliers: [KACA_LINK], can_edit_suppliers: false });

    submitEdit();

    await waitFor(() => expect(state.updateAsync.mock.calls).toHaveLength(1));
    const [{ body }] = state.updateAsync.mock.calls[0] as [{ body: Record<string, unknown> }];
    expect(body).not.toHaveProperty("suppliers");
  });
});

describe("RM side panel editor while a save is pending (F2-2)", () => {
  it("locks every field of the editor while the save is pending", () => {
    state.pending = true;
    renderCreate();

    expect(screen.getByLabelText("Nama", { exact: false }).closest("fieldset")?.disabled).toBe(true);
  });
});

describe("DS-O05 unsaved changes in the RM side panel", () => {
  it("asks Buang perubahan? on Batal with changed data and closes after Buang", async () => {
    const onClose = renderEdit();
    typeInto("Nama", "Alkohol 70");

    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    const question = await screen.findByRole("dialog", { name: "Buang perubahan?" });
    fireEvent.click(within(question).getByRole("button", { name: "Buang" }));

    expect(onClose.mock.calls).toEqual([[]]);
    expect(state.updateAsync.mock.calls).toEqual([]);
  });

  it("keeps the panel open when Batal stops the close question", async () => {
    const onClose = renderEdit();
    typeInto("Nama", "Alkohol 70");

    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    const question = await screen.findByRole("dialog", { name: "Buang perubahan?" });
    fireEvent.click(within(question).getByRole("button", { name: "Batal" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Buang perubahan?" })).toBeNull());
    expect(onClose.mock.calls).toEqual([]);
    expect(screen.getByRole("heading", { name: "Ubah Bahan Baku A10M-GOR" })).toBeTruthy();
  });

  it("closes at once without a question when nothing changed", () => {
    const onClose = renderEdit();

    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    expect(onClose.mock.calls).toEqual([[]]);
    expect(screen.queryByRole("dialog", { name: "Buang perubahan?" })).toBeNull();
  });
});

describe("RM create with a typed supplier price (bug: stale price error)", () => {
  it("clears the price error after a valid price and saves the row (AC3)", async () => {
    renderCreate();
    fillCreateForm("BTL-30");
    fireEvent.click(screen.getByRole("button", { name: "Tambah Supplier" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Supplier 1" }));
    fireEvent.click(await screen.findByRole("option", { name: /PT Kaca Jaya/ }));
    fireEvent.click(screen.getByRole("switch", { name: "Utama supplier 1" }));
    typeInto("Harga", "2500.5");
    typeInto("MOQ", "1000");
    typeInto("Lead Time", "14");

    expect(screen.queryByText(/Masukkan harga dari/)).toBeNull();
    submitCreate();

    await waitFor(() => expect(state.createAsync.mock.calls).toHaveLength(1));
  });
});

describe("RM supplier row: picking a supplier does not flag the empty price (bug)", () => {
  it("shows no price error after a supplier is picked and a valid price is typed", async () => {
    renderCreate();
    fillCreateForm("BTL-30");
    fireEvent.click(screen.getByRole("button", { name: "Tambah Supplier" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Supplier 1" }));
    fireEvent.click(await screen.findByRole("option", { name: /PT Kaca Jaya/ }));
    // The row check of the pick runs after the click, as in the browser. Let it finish before the price is typed.
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    typeInto("Harga", "2500.5");
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

    expect(screen.queryByText(/Masukkan harga dari/)).toBeNull();
  });
});
