// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FgBuilderPanelHost } from "@/features/item/fg/builder/components/fg-builder-panel-host";
import { validateFgListSearch } from "@/features/item/fg/builder/builder-search";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import {
  useActionFgItem, useActionFgItemReport, useFgItem, useFgItems, useFgTrashTotal, useFormFgItem,
} from "@/features/item/fg/use.fg";
import {
  useActionRmItem, useActionRmItemReport, useFormRmItem, useRmItems, useRmTrashTotal,
} from "@/features/item/rm/use.rm";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { ITEM_PREFERRED_REQUIRED_MESSAGE, type ResponseItemSupplierDTO } from "@erp/shared/item/item-supplier.schema";
import { useReadableSupplierOptions } from "@/features/suppliers/use.supplier-options";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, GOR_ID, GOR_NAME, itemRow, mutationStub, pageOf, queryStub } from "../fixtures";

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  permissions: [] as string[],
  navigate: vi.fn(),
  create: vi.fn(async (_body: unknown) => ({})),
  update: vi.fn(async (_input: unknown) => ({})),
  // The panel guard reads the router blocker. A test sets "blocked" to act as a sidebar link click.
  blocker: { status: "idle" as "idle" | "blocked", proceed: vi.fn(), reset: vi.fn() },
}));

// The router returns the search after the route's validateSearch, so the mock does the same.
vi.mock("@/features/item/components/item-unit-conversion-field", async () => (await import("../fixtures")).itemUnitConversionFieldStub);
vi.mock("@/features/forecast/settings/use.settings", async () => (await import("../fixtures")).forecastSettingsStub);
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => validateFgListSearch(state.search),
  useNavigate: () => state.navigate,
  useBlocker: () => state.blocker,
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => <a href={to} {...rest}>{children}</a>,
}));
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({
    has: (key: string) => state.permissions.includes(key),
    hasAny: (keys: string[]) => keys.some((key) => state.permissions.includes(key)),
    hasAll: (keys: string[]) => keys.every((key) => state.permissions.includes(key)),
  }),
}));
vi.mock("@/features/item/fg/use.fg", () => ({
  useActionFgPlanPurchase: () => ({ bulkPlanPurchase: { mutateAsync: vi.fn(), isPending: false } }),
  useFgItems: vi.fn(),
  useFgItem: vi.fn(),
  useFormFgItem: vi.fn(),
  useFgBuilderRecipe: () => ({ data: undefined, isError: false, refetch: vi.fn() }),
  useFgTrashTotal: vi.fn(),
  useActionFgItem: vi.fn(),
  useActionFgItemReport: vi.fn(),
}));
vi.mock("@/features/item/rm/use.rm", () => ({
  useRmItems: vi.fn(),
  useRmTrashTotal: vi.fn(),
  useFormRmItem: vi.fn(),
  useActionRmItem: vi.fn(),
  useActionRmItemReport: vi.fn(),
}));
vi.mock("@/features/item/category/use-item-categories", () => ({
  useItemCategories: vi.fn(),
}));
vi.mock("@/features/master/unit/use.unit-picker", () => ({
  useUnitSelector: vi.fn(),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({
  useSizeSelector: vi.fn(),
}));
vi.mock("@/features/suppliers/use.supplier-options", () => ({
  useReadableSupplierOptions: vi.fn(),
}));

const ALL_KEYS = [
  PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite, PERMISSIONS.item.fgDelete,
  PERMISSIONS.item.rmRead, PERMISSIONS.item.rmWrite, PERMISSIONS.item.rmDelete,
];
const UNITS = [{ id: 1, slug: "pcs", name: "PCS" }, { id: 2, slug: "box", name: "BOX" }];
const SIZE_OPTIONS = [{ value: "30", label: "30 ml" }, { value: "50", label: "50 ml" }];
const SUPPLIERS = [{ id: "sup-1", slug: "pt-kaca-jaya", name: "PT Kaca Jaya", currency: "IDR", country: "Indonesia" }];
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
const SKU_LABEL = "SKU";
const STALE_MESSAGE = "Data sudah diubah pengguna lain. Muat ulang lalu coba lagi.";

const listActions = {
  trash: mutationStub(vi.fn(async (_id: string) => ({}))),
  restore: mutationStub(vi.fn(async (_id: string) => ({}))),
  cleanTrash: mutationStub(vi.fn(async () => ({ count: 0 }))),
  bulkStatus: mutationStub(vi.fn(async (_body: unknown) => ({ count: 0 }))),
  bulkOthers: mutationStub(vi.fn(async (_body: unknown) => ({ count: 0 }))),
  permanentDelete: mutationStub(vi.fn(async (_id: string) => ({ count: 0 }))),
};
const report = { exportCsv: vi.fn(async (_body: unknown) => undefined), printPdf: vi.fn(), isPending: false };

// jsdom has no ResizeObserver; the Radix popover and select read it.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  // jsdom lacks the pointer and scroll APIs that Radix popovers and selects call.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(() => {
  vi.clearAllMocks();
  state.search = {};
  state.blocker = { status: "idle", proceed: vi.fn(), reset: vi.fn() };
  state.permissions = ALL_KEYS;
  state.create.mockResolvedValue(itemRow());
  state.update.mockResolvedValue(itemRow({ version: 4 }));
  vi.mocked(useFormFgItem).mockReturnValue({
    create: mutationStub(state.create),
    update: mutationStub(state.update),
    refreshAfterSave: vi.fn(async () => true),
  } as unknown as ReturnType<typeof useFormFgItem>);
  vi.mocked(useFgItem).mockReturnValue(queryStub(undefined) as unknown as ReturnType<typeof useFgItem>);
  vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([itemRow()])) as unknown as ReturnType<typeof useFgItems>);
  vi.mocked(useFgTrashTotal).mockReturnValue(queryStub(pageOf([], 0)) as unknown as ReturnType<typeof useFgTrashTotal>);
  vi.mocked(useActionFgItem).mockReturnValue(listActions as unknown as ReturnType<typeof useActionFgItem>);
  vi.mocked(useActionFgItemReport).mockReturnValue(report as unknown as ReturnType<typeof useActionFgItemReport>);
  vi.mocked(useRmItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useRmItems>);
  vi.mocked(useRmTrashTotal).mockReturnValue(queryStub(pageOf([], 0)) as unknown as ReturnType<typeof useRmTrashTotal>);
  vi.mocked(useActionRmItem).mockReturnValue(listActions as unknown as ReturnType<typeof useActionRmItem>);
  vi.mocked(useActionRmItemReport).mockReturnValue(report as unknown as ReturnType<typeof useActionRmItemReport>);
  vi.mocked(useFormRmItem).mockReturnValue({
    create: mutationStub(vi.fn(async () => ({}))),
    update: mutationStub(vi.fn(async () => ({}))),
    refreshAfterSave: vi.fn(async () => true),
  } as unknown as ReturnType<typeof useFormRmItem>);
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(
    queryStub({ items: UNITS, total: UNITS.length, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>,
  );
  vi.mocked(useSizeSelector).mockReturnValue(
    { ...queryStub(null), options: SIZE_OPTIONS } as unknown as ReturnType<typeof useSizeSelector>,
  );
  vi.mocked(useReadableSupplierOptions).mockReturnValue({
    suppliers: SUPPLIERS, isLoading: false, isError: false, refetch: vi.fn(),
  } as unknown as ReturnType<typeof useReadableSupplierOptions>);
});

afterEach(cleanup);

function mockItem(overrides: Parameters<typeof itemRow>[0] = {}) {
  vi.mocked(useFgItem).mockReturnValue(
    queryStub(itemRow(overrides)) as unknown as ReturnType<typeof useFgItem>,
  );
}

/** The FG list. The list renders the panel host, as the list page does. */
function renderList() {
  return render(<ItemListPage type="fg" />);
}

// The panel alone: the list behind it would repeat the SKU and the item code as text.
function renderCreate() {
  state.search = { panel: "create" };
  return render(<FgBuilderPanelHost onSavedRefreshFailed={vi.fn()} />);
}

function renderEdit() {
  mockItem({ version: 3 });
  state.search = { panel: "edit", id: GOR_ID };
  return render(<FgBuilderPanelHost onSavedRefreshFailed={vi.fn()} />);
}

/** The edit panel of an item with the given purchase data (S2). */
function renderEditItem(overrides: Parameters<typeof itemRow>[0]) {
  mockItem({ version: 3, ...overrides });
  state.search = { panel: "edit", id: GOR_ID };
  return render(<FgBuilderPanelHost onSavedRefreshFailed={vi.fn()} />);
}

/** The search update that a navigate call passes. The router applies it to the current search. */
function searchOf(call: unknown) {
  return (call as { search: (prev: Record<string, unknown>) => Record<string, unknown> }).search;
}

// A required field's label carries the mark "*" (DS-O01), so the match is on the label text, not the exact name.
function typeInto(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { exact: false }), { target: { value } });
}

function pickOption(comboboxName: string, optionName: string) {
  fireEvent.click(screen.getByRole("combobox", { name: comboboxName }));
  fireEvent.click(screen.getByRole("option", { name: optionName }));
}

// Types a new value into an open creatable combobox and picks "Buat baru".
function createNew(comboboxName: string, value: string) {
  fireEvent.click(screen.getByRole("combobox", { name: comboboxName }));
  fireEvent.change(screen.getByPlaceholderText("Cari atau buat baru..."), { target: { value } });
  fireEvent.click(screen.getByRole("option", { name: `Buat baru: ${value}` }));
}

async function pickGender(label: string) {
  // The required mark adds "*" to the accessible name (DS-O01).
  fireEvent.click(screen.getByRole("combobox", { name: /^Gender/ }));
  fireEvent.click(await screen.findByRole("option", { name: label }));
}

// The name of the current step, from its step list item (the step number is not part of the name).
function currentStep() {
  const list = screen.getByRole("list", { name: "Langkah pembuatan produk" });
  return list.querySelector('[aria-current="step"]')?.textContent?.replace(/^\d+/, "");
}

// Clicks Lanjut and waits until the panel shows the named step.
async function goNext(stepName: string) {
  fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
  await waitFor(() => expect(currentStep()).toBe(stepName));
}

// Clicks Tinjau on the Pembelian step and waits for the read-only summary. A Detail step goes through Lanjut first.
async function goTinjau() {
  if (currentStep() === "Detail") await goNext("Pembelian");
  fireEvent.click(screen.getByRole("button", { name: "Tinjau" }));
  await screen.findByRole("region", { name: "Tinjau" });
}

function save() {
  fireEvent.click(screen.getByRole("button", { name: /^(Tambah|Simpan)$/ }));
}

// Fills the Identitas step with an existing category and unit.
function fillIdentitas() {
  typeInto(SKU_LABEL, "GOR-30");
  typeInto("Nama", GOR_NAME);
  pickOption("Kategori", "Parfum");
  pickOption("Satuan", "PCS");
}

// Fills the Detail step with an existing size and gender WOMEN.
async function fillDetail() {
  pickOption("Ukuran", "30 ml");
  await pickGender("Wanita");
}

describe("AC21a Tambah opens the FG Builder side panel (BR19)", () => {
  it("opens the create panel through the URL from the FG list Tambah", () => {
    renderList();

    fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

    expect(state.navigate).toHaveBeenCalledTimes(1);
    const next = searchOf(state.navigate.mock.calls[0][0])({ view: "ALL", page: 2 });
    expect(next).toMatchObject({ view: "ALL", page: 2, panel: "create" });
  });

  it("shows the title Produk Baru and the four steps Identitas, Detail, Pembelian, and Tinjau", () => {
    renderCreate();

    expect(screen.getByRole("dialog", { name: "Produk Baru" })).toBeTruthy();
    const steps = screen.getByRole("list", { name: "Langkah pembuatan produk" });
    expect(within(steps).getAllByRole("listitem")).toHaveLength(4);
    expect(within(steps).getByText("Identitas")).toBeTruthy();
    expect(within(steps).getByText("Detail")).toBeTruthy();
    expect(within(steps).getByText("Pembelian")).toBeTruthy();
    expect(within(steps).getByText("Tinjau")).toBeTruthy();
  });

  it("reopens the edit panel from panel=edit&id on a reload", async () => {
    renderEdit();

    expect(await screen.findByRole("dialog", { name: "Ubah Produk GOR-30" })).toBeTruthy();
    expect(screen.getByText("GOR-30")).toBeTruthy();
  });

  it("opens the edit panel from the FG row Ubah action (BR19)", async () => {
    renderList();

    fireEvent.pointerDown(screen.getByRole("button", { name: "Pilih aksi untuk GOR-30" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ubah Produk" }));

    await waitFor(() => expect(state.navigate).toHaveBeenCalledTimes(1));
    const next = searchOf(state.navigate.mock.calls[0][0])({ view: "ALL" });
    expect(next).toMatchObject({ panel: "edit", id: GOR_ID });
  });

  it("shows the Alert with Muat Ulang when the item fails to load in edit mode", async () => {
    const item = queryStub(undefined, { isError: true });
    vi.mocked(useFgItem).mockReturnValue(item as unknown as ReturnType<typeof useFgItem>);
    state.search = { panel: "edit", id: GOR_ID };
    renderList();

    expect(await screen.findByText("Item Gagal Dimuat")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));

    expect(item.refetch).toHaveBeenCalledTimes(1);
  });
});

describe("DS-O05 close of the FG Builder panel", () => {
  it("asks Buang perubahan? on Batal with changed data and keeps the panel", async () => {
    renderCreate();

    typeInto(SKU_LABEL, "GOR-30");
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    expect(await screen.findByRole("dialog", { name: "Buang perubahan?" })).toBeTruthy();
    expect(state.navigate).not.toHaveBeenCalled();
  });

  it("closes at once on Batal when nothing changed, and keeps the list filter", () => {
    renderCreate();

    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    expect(state.navigate).toHaveBeenCalledTimes(1);
    expect(searchOf(state.navigate.mock.calls[0][0])({ view: "ALL", panel: "create" })).toEqual({ view: "ALL" });
  });
});

describe("AC1 create through the steps (BR1, BR5, BR6)", () => {
  it("creates an FG item from Tambah on the Tinjau step and closes the panel", async () => {
    renderCreate();

    fillIdentitas();
    await goNext("Detail");
    await fillDetail();
    await goTinjau();
    save();

    await waitFor(() => expect(state.create).toHaveBeenCalledTimes(1));
    expect(state.create.mock.calls[0]?.[0]).toMatchObject({
      sku: "GOR-30",
      name: GOR_NAME,
      category: "Parfum",
      unit: "PCS",
      status: "ACTIVE",
      size: 30,
      gender: "WOMEN",
    });
    await waitFor(() => expect(state.navigate).toHaveBeenCalledTimes(1));
    expect(searchOf(state.navigate.mock.calls[0][0])({ view: "ALL", panel: "create" })).toEqual({ view: "ALL" });
  });
});

describe("QA A1 and A2: Tinjau on the Detail step (DS-F05)", () => {
  it("shows the read-only summary on Tinjau without saving", async () => {
    renderCreate();

    fillIdentitas();
    await goNext("Detail");
    await fillDetail();
    await goTinjau();

    const summary = screen.getByRole("region", { name: "Tinjau" });
    expect(within(summary).getByText("GOR-30")).toBeTruthy();
    expect(within(summary).getByText("Parfum")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Lanjut" })).toBeNull();
    expect(state.create).not.toHaveBeenCalled();
  });

  it("finishes the create on Tinjau only with Tambah", async () => {
    renderCreate();

    fillIdentitas();
    await goNext("Detail");
    await fillDetail();
    await goTinjau();

    expect(screen.getByRole("button", { name: "Tambah" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
  });

  it("returns to its step from the summary Ubah action", async () => {
    renderCreate();

    fillIdentitas();
    await goNext("Detail");
    await fillDetail();
    await goTinjau();
    // The first Ubah belongs to the Identitas section, the second to Detail.
    fireEvent.click(screen.getAllByRole("button", { name: "Ubah" })[1]);
    await waitFor(() => expect(currentStep()).toBe("Detail"));

    await goTinjau();
    fireEvent.click(screen.getAllByRole("button", { name: "Ubah" })[0]);
    await waitFor(() => expect(currentStep()).toBe("Identitas"));
  });
});

describe("AC2a Others in the Detail step (N8)", () => {
  it("sends is_others true when Others is on", async () => {
    renderCreate();

    fillIdentitas();
    await goNext("Detail");
    await fillDetail();
    fireEvent.click(screen.getByRole("checkbox", { name: "Others" }));
    await goTinjau();
    save();

    await waitFor(() => expect(state.create).toHaveBeenCalledTimes(1));
    expect(state.create.mock.calls[0]?.[0]).toMatchObject({ is_others: true });
  });
});

describe("AC23 Satuan, Kategori, and Ukuran creatable; all required (BR21)", () => {
  it("sends a new unit typed by name", async () => {
    renderCreate();

    typeInto(SKU_LABEL, "GOR-30");
    typeInto("Nama", GOR_NAME);
    pickOption("Kategori", "Parfum");
    createNew("Satuan", "ROLL");
    await goNext("Detail");
    await fillDetail();
    await goTinjau();
    save();

    await waitFor(() => expect(state.create).toHaveBeenCalledTimes(1));
    expect(state.create.mock.calls[0]?.[0]).toMatchObject({ unit: "ROLL", category: "Parfum" });
  });

  it("sends a new size typed as a number", async () => {
    renderCreate();

    fillIdentitas();
    await goNext("Detail");
    createNew("Ukuran", "45");
    await pickGender("Wanita");
    await goTinjau();
    save();

    await waitFor(() => expect(state.create).toHaveBeenCalledTimes(1));
    expect(state.create.mock.calls[0]?.[0]).toMatchObject({ size: 45 });
  });

  it("blocks Lanjut when Kategori is missing and shows the field error", async () => {
    renderCreate();

    typeInto(SKU_LABEL, "GOR-30");
    typeInto("Nama", GOR_NAME);
    pickOption("Satuan", "PCS");
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));

    expect(await screen.findByText("Kategori wajib diisi")).toBeTruthy();
    expect(currentStep()).toBe("Identitas");
    expect(state.create.mock.calls).toEqual([]);
  });
});

describe("DS-O01 required marks on the Identitas step", () => {
  it("marks SKU and Nama as required on create", () => {
    renderCreate();

    expect(screen.getByRole("textbox", { name: "SKU*" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Nama*" })).toBeTruthy();
  });
});

describe("BR8 one field per row in every FG Builder step (DS-O01)", () => {
  it("puts each Detail field in a one-column grid (AC22)", async () => {
    renderCreate();
    fillIdentitas();
    await goNext("Detail");

    const section = screen.getByRole("region", { name: "Detail" });
    expect(section.className).toMatch(/\bgrid-cols-1\b/);
    expect(section.className).not.toMatch(/grid-cols-2/);
  });

  it("puts each Identitas field in a one-column grid", () => {
    renderCreate();

    const section = screen.getByRole("region", { name: "Identitas" });
    expect(section.className).toMatch(/\bgrid-cols-1\b/);
    expect(section.className).not.toMatch(/grid-cols-2/);
  });
});

describe("BR9 size combobox offers Buat baru for a whole number above 0 (AC24, AC25)", () => {
  async function openSizeDetail() {
    renderCreate();
    fillIdentitas();
    await goNext("Detail");
    fireEvent.click(screen.getByRole("combobox", { name: "Ukuran" }));
  }

  it("offers Buat baru: 45 when no size 45 is in the list (AC24)", async () => {
    await openSizeDetail();

    fireEvent.change(screen.getByPlaceholderText("Cari atau buat baru..."), { target: { value: "45" } });

    expect(screen.getByRole("option", { name: "Buat baru: 45" })).toBeTruthy();
  });

  it("offers no Buat baru for XL and shows that no size matches (AC25)", async () => {
    await openSizeDetail();

    fireEvent.change(screen.getByPlaceholderText("Cari atau buat baru..."), { target: { value: "XL" } });

    expect(screen.queryByRole("option", { name: /^Buat baru/ })).toBeNull();
    expect(screen.getByText("Ukuran tidak ditemukan")).toBeTruthy();
  });

  it("offers no Buat baru for 0, because a size must be above 0 (BR9)", async () => {
    // The default labels contain "0" ("30 ml"), so the list would match the text and hide the rule. This list has no 0.
    vi.mocked(useSizeSelector).mockReturnValue(
      { ...queryStub(null), options: [{ value: "1", label: "Kecil" }] } as unknown as ReturnType<typeof useSizeSelector>,
    );
    await openSizeDetail();

    fireEvent.change(screen.getByPlaceholderText("Cari atau buat baru..."), { target: { value: "0" } });

    expect(screen.queryByRole("option", { name: /^Buat baru/ })).toBeNull();
  });
});

describe("BR10 the FG Builder form shows no browser message (DS-N02)", () => {
  it("sets noValidate on the form", () => {
    renderCreate();

    expect((document.querySelector("form") as HTMLFormElement).noValidate).toBe(true);
  });
});

describe("BR11 leave with a changed SKU asks Buang perubahan? (AC27, AC28)", () => {
  it("asks Buang perubahan? with Buang and Batal when a sidebar link leaves with a changed SKU (AC27)", async () => {
    const { rerender } = renderCreate();
    typeInto(SKU_LABEL, "GOR-30");

    // The router blocks the link click: the blocker status changes, and the panel renders again.
    state.blocker = { status: "blocked", proceed: vi.fn(), reset: vi.fn() };
    rerender(<FgBuilderPanelHost onSavedRefreshFailed={vi.fn()} />);

    const question = await screen.findByRole("dialog", { name: "Buang perubahan?" });
    expect(within(question).getByRole("button", { name: "Buang" })).toBeTruthy();
    expect(within(question).getByRole("button", { name: "Batal" })).toBeTruthy();
  });

  it("keeps the panel with the changed SKU when the user chooses Batal (AC28)", async () => {
    const { rerender } = renderCreate();
    typeInto(SKU_LABEL, "GOR-30");
    state.blocker = { status: "blocked", proceed: vi.fn(), reset: vi.fn() };
    rerender(<FgBuilderPanelHost onSavedRefreshFailed={vi.fn()} />);

    fireEvent.click(within(await screen.findByRole("dialog", { name: "Buang perubahan?" })).getByRole("button", { name: "Batal" }));

    expect(state.blocker.reset).toHaveBeenCalledTimes(1);
    expect(state.blocker.proceed).not.toHaveBeenCalled();
    expect((screen.getByLabelText("SKU", { exact: false }) as HTMLInputElement).value).toBe("GOR-30");
  });
});

describe("AC3 and AC22 edit loads the item (BR1, BR20)", () => {
  it("shows the SKU as plain text and has no type field", async () => {
    renderEdit();

    expect(await screen.findByText("GOR-30")).toBeTruthy();
    expect(screen.queryByLabelText(SKU_LABEL)).toBeNull();
    expect(screen.queryByLabelText("Tipe")).toBeNull();
  });

  it("saves the edit from Tinjau with the loaded version and without the SKU", async () => {
    renderEdit();

    await screen.findByText("GOR-30");
    await goNext("Detail");
    await goTinjau();
    save();

    await waitFor(() => expect(state.navigate).toHaveBeenCalledTimes(1));
    expect(state.update.mock.calls).toEqual([[{
      id: GOR_ID,
      body: {
        name: GOR_NAME,
        category: "Parfum",
        unit: "PCS",
        unit_conversion_id: null,
        status: "ACTIVE",
        description: "",
        size: 30,
        gender: "WOMEN",
        is_others: false,
        special_test_required: false,
        plan_purchase: false,
        suppliers: [],
        version: 3,
      },
    }]]);
  });
});

describe("AC20a stale version (BR5)", () => {
  it("shows the stale message and stays on the panel on 409 STALE_VERSION", async () => {
    state.update.mockRejectedValueOnce(
      new ApiClientError(409, "Item sudah berubah.", { code: "STALE_VERSION" }),
    );
    renderEdit();

    await screen.findByText("GOR-30");
    await goNext("Detail");
    await goTinjau();
    save();

    expect(await screen.findByText(STALE_MESSAGE)).toBeTruthy();
    expect(state.navigate).not.toHaveBeenCalled();
  });
});

describe("refused Rencanakan Pembelian by a recipe in the FG Builder (BR30, AC56)", () => {
  it("keeps the panel open and shows an Alert at its top that names the component's recipes", async () => {
    state.update.mockRejectedValueOnce(new ApiClientError(409, "Dipakai di resep.", {
      success: false,
      code: "COMPONENT_USED_IN_RECIPE",
      message: "Dipakai di resep.",
      details: { used_in: [{ sku: "KEM-GIF", recipes: ["GS15-B", "GS15-B5", "GS15-P"], recipes_total: 5 }] },
    }));
    renderEdit();

    await screen.findByText("GOR-30");
    await goNext("Detail");
    await goTinjau();
    save();

    expect(await screen.findByText(
      "Rencanakan Pembelian tidak bisa dimatikan. KEM-GIF dipakai di resep GS15-B, GS15-B5, GS15-P, dan 2 lainnya. Keluarkan bahan itu dari resep dulu.",
    )).toBeTruthy();
    expect(state.navigate).not.toHaveBeenCalled();
  });
});

describe("edit version (D12, F-1)", () => {
  it("sends the version the editor loaded, not a newer one from a refetch, and shows the stale message", async () => {
    state.update.mockRejectedValueOnce(
      new ApiClientError(409, "Item sudah berubah.", { code: "STALE_VERSION" }),
    );
    const { rerender } = renderEdit();

    await screen.findByText("GOR-30");
    // A refetch while the panel is open moves the server version to 4. The field values stay from mount.
    mockItem({ version: 4 });
    rerender(<FgBuilderPanelHost onSavedRefreshFailed={vi.fn()} />);
    await goNext("Detail");
    await goTinjau();
    save();

    expect(await screen.findByText(STALE_MESSAGE)).toBeTruthy();
    expect(state.update.mock.calls).toHaveLength(1);
    expect((state.update.mock.calls[0] as [{ body: { version: number } }])[0].body.version).toBe(3);
  });
});

/** Opens the Pembelian step of an edit (Identitas and Detail are valid for a loaded item). */
async function goToPembelian() {
  await screen.findByText("GOR-30");
  await goNext("Detail");
  await goNext("Pembelian");
}

function planCheckbox() {
  return screen.getByRole("checkbox", { name: "Rencanakan Pembelian" }) as HTMLButtonElement;
}

describe("S2 step Pembelian (DS-F05, DS-O06, BR2, BR6, BR8)", () => {
  it("shows the helper text and hides the supplier section while the setting is off", async () => {
    renderCreate();

    fillIdentitas();
    await goNext("Detail");
    await fillDetail();
    await goNext("Pembelian");

    expect(screen.getByText("Produk ini dibeli dari supplier dan masuk perencanaan Rekomendasi RM.")).toBeTruthy();
    expect(screen.queryByText("Supplier (0/5)")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Rencanakan Pembelian" }));
    expect(await screen.findByText("Supplier (0/5)")).toBeTruthy();
  });

  it("asks Matikan Rencanakan Pembelian? with the row count when the setting goes off with rows", async () => {
    renderEditItem({ plan_purchase: true, suppliers: [KACA_LINK] });
    await goToPembelian();

    fireEvent.click(planCheckbox());

    const dialog = await screen.findByRole("dialog", { name: "Matikan Rencanakan Pembelian?" });
    expect(within(dialog).getByText("1 supplier dihapus dari produk ini saat disimpan.")).toBeTruthy();
  });

  it("keeps the setting and the rows on Batal in the question", async () => {
    renderEditItem({ plan_purchase: true, suppliers: [KACA_LINK] });
    await goToPembelian();

    fireEvent.click(planCheckbox());
    const dialog = await screen.findByRole("dialog", { name: "Matikan Rencanakan Pembelian?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Matikan Rencanakan Pembelian?" })).toBeNull());
    expect(planCheckbox().getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("Supplier (1/5)")).toBeTruthy();
  });

  it("clears the rows on Matikan and saves the setting off with an empty list (BR6, AC11)", async () => {
    renderEditItem({ plan_purchase: true, suppliers: [KACA_LINK] });
    await goToPembelian();

    fireEvent.click(planCheckbox());
    const dialog = await screen.findByRole("dialog", { name: "Matikan Rencanakan Pembelian?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Matikan" }));

    await waitFor(() => expect(planCheckbox().getAttribute("aria-checked")).toBe("false"));
    expect(screen.queryByText(/^Supplier \(/)).toBeNull();
    await goTinjau();
    save();

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    expect(state.update.mock.calls[0]?.[0]).toMatchObject({
      id: GOR_ID,
      body: { plan_purchase: false, suppliers: [], version: 3 },
    });
  });

  it("shows the Pembelian section on Tinjau with the setting and one line per supplier", async () => {
    renderEditItem({ plan_purchase: true, suppliers: [KACA_LINK] });
    await goToPembelian();
    await goTinjau();

    const summary = screen.getByRole("region", { name: "Tinjau" });
    expect(within(summary).getByText("Pembelian")).toBeTruthy();
    expect(within(summary).getByText("Rencanakan Pembelian")).toBeTruthy();
    expect(within(summary).getByText(/PT Kaca Jaya · Utama/)).toBeTruthy();
  });

  it("shows the read-only Alert and no editable supplier control when can_edit_suppliers is false (BR8)", async () => {
    renderEditItem({ plan_purchase: true, suppliers: [KACA_LINK], can_edit_suppliers: false });
    await goToPembelian();

    expect(screen.getByText("Anda tidak punya akses ke semua supplier item ini, jadi supplier tidak bisa diubah.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah Supplier" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Hapus Supplier" })).toBeNull();
    expect((screen.getByRole("combobox", { name: "Supplier 1" }) as HTMLButtonElement).disabled).toBe(true);
    expect(planCheckbox().disabled).toBe(true);
  });

  it("saves the other fields without suppliers when the section is read-only (BR8)", async () => {
    renderEditItem({ plan_purchase: true, suppliers: [KACA_LINK], can_edit_suppliers: false });
    await goToPembelian();
    await goTinjau();
    save();

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    const body = (state.update.mock.calls[0]?.[0] as { body: Record<string, unknown> }).body;
    expect(body).not.toHaveProperty("suppliers");
    expect(body).toMatchObject({ plan_purchase: true, version: 3 });
  });

  it("shows the typed new supplier name on the picker trigger, not Pilih supplier (ui.md)", async () => {
    renderEditItem({ plan_purchase: true });
    await goToPembelian();

    fireEvent.click(screen.getByRole("button", { name: "Tambah Supplier" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Supplier 1" }));
    fireEvent.click(screen.getByRole("option", { name: "Buat supplier baru" }));
    typeInto("Nama", "PT Baru Kemasan");

    expect(screen.queryByText("Pilih supplier...")).toBeNull();
    expect(screen.getByRole("button", { name: "Supplier 1" }).textContent).toContain("PT Baru Kemasan");
  });
});

describe("S2B supplier Utama card rule (AC16, AC17, BR9)", () => {
  it("marks the first added supplier card as Utama (AC17)", async () => {
    renderEditItem({ plan_purchase: true });
    await goToPembelian();

    fireEvent.click(screen.getByRole("button", { name: "Tambah Supplier" }));

    expect(screen.getByRole("switch", { name: "Utama supplier 1" }).getAttribute("aria-checked")).toBe("true");
  });

  it("moves Utama to the first remaining card when the Utama card is removed (AC17)", async () => {
    renderEditItem({
      plan_purchase: true,
      suppliers: [KACA_LINK, { ...KACA_LINK, supplier_slug: "aroma-prima", supplier_name: "Aroma Prima", is_preferred: false }],
    });
    await goToPembelian();

    fireEvent.click(screen.getAllByRole("button", { name: "Hapus Supplier" })[0] as HTMLElement);

    expect(screen.getByText("Supplier (1/5)")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Utama supplier 1" }).getAttribute("aria-checked")).toBe("true");
  });

  it("shows the Utama message on the Pembelian section when the server refuses the rows (AC16)", async () => {
    state.update.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", {
      details: [{ path: ["suppliers"], message: ITEM_PREFERRED_REQUIRED_MESSAGE }],
    }));
    renderEditItem({ plan_purchase: true, suppliers: [KACA_LINK] });
    await goToPembelian();
    await goTinjau();

    save();

    expect(await screen.findByText("Pilih satu supplier utama")).toBeTruthy();
  });
});

describe("double Tambah (F-1)", () => {
  it("sends one create while the first save is still pending", async () => {
    state.create.mockImplementation(() => new Promise(() => undefined));
    renderCreate();

    fillIdentitas();
    await goNext("Detail");
    await fillDetail();
    await goTinjau();
    const button = screen.getByRole("button", { name: "Tambah" });
    fireEvent.click(button);
    fireEvent.click(button);
    // Let both submits finish their validation before the check (no fixed wait).
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

    expect(state.create).toHaveBeenCalledTimes(1);
  });

  it("locks every field of the builder while the save is pending (F2-2)", () => {
    vi.mocked(useFormFgItem).mockReturnValue({
      create: { mutateAsync: state.create, isPending: true },
      update: mutationStub(state.update),
      refreshAfterSave: vi.fn(async () => true),
    } as unknown as ReturnType<typeof useFormFgItem>);
    renderCreate();

    expect(screen.getByLabelText("Nama", { exact: false }).closest("fieldset")?.disabled).toBe(true);
  });
});

describe("Lanjut from Identitas (live QA: step does not advance)", () => {
  it("opens Detail after a new category is typed", async () => {
    renderCreate();
    typeInto(SKU_LABEL, "GOR-30");
    typeInto("Nama", "GORGEOUS TUBEROSE 30ML");
    createNew("Kategori", "Kemasan");
    pickOption("Satuan", "PCS");

    await goNext("Detail");
  });
});

