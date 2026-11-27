// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FgBuilderPage } from "@/features/item/fg/builder/components/fg-builder-page";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import {
  useActionFgItem, useActionFgItemReport, useFgItem, useFgItems, useFgTrashTotal, useFormFgItem,
} from "@/features/item/fg/use.fg";
import {
  useActionRmItem, useActionRmItemReport, useFormRmItem, useRmItems, useRmTrashTotal,
} from "@/features/item/rm/use.rm";
import { validateItemListSearch } from "@/features/item/item-search";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, GOR_ID, GOR_NAME, itemRow, mutationStub, pageOf, queryStub } from "../fixtures";

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  permissions: [] as string[],
  navigate: vi.fn(),
  create: vi.fn(async (_body: unknown) => ({})),
  update: vi.fn(async (_input: unknown) => ({})),
}));

// The router returns the search after the route's validateSearch, so the mock does the same.
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => validateItemListSearch(state.search),
  useNavigate: () => state.navigate,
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
  useFgItems: vi.fn(),
  useFgItem: vi.fn(),
  useFormFgItem: vi.fn(),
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

const ALL_KEYS = [
  PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite, PERMISSIONS.item.fgDelete,
  PERMISSIONS.item.rmRead, PERMISSIONS.item.rmWrite, PERMISSIONS.item.rmDelete,
];
const UNITS = [{ id: 1, slug: "pcs", name: "PCS" }, { id: 2, slug: "box", name: "BOX" }];
const SIZE_OPTIONS = [{ value: "30", label: "30 ml" }, { value: "50", label: "50 ml" }];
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
  state.permissions = ALL_KEYS;
  state.create.mockResolvedValue(itemRow());
  state.update.mockResolvedValue(itemRow({ version: 4 }));
  vi.mocked(useFormFgItem).mockReturnValue({
    create: mutationStub(state.create),
    update: mutationStub(state.update),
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
  } as unknown as ReturnType<typeof useFormRmItem>);
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(
    queryStub({ items: UNITS, total: UNITS.length, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>,
  );
  vi.mocked(useSizeSelector).mockReturnValue(
    { ...queryStub(null), options: SIZE_OPTIONS } as unknown as ReturnType<typeof useSizeSelector>,
  );
});

afterEach(cleanup);

function mockItem(overrides: Parameters<typeof itemRow>[0] = {}) {
  vi.mocked(useFgItem).mockReturnValue(
    queryStub(itemRow(overrides)) as unknown as ReturnType<typeof useFgItem>,
  );
}

function renderCreate() {
  return render(<FgBuilderPage id={undefined} />);
}

function renderEdit() {
  mockItem({ version: 3 });
  return render(<FgBuilderPage id={GOR_ID} />);
}

function typeInto(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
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

// The name of the current step, from its step list item.
function currentStep() {
  const list = screen.getByRole("list", { name: "Langkah pembuatan produk" });
  return list.querySelector('[aria-current="step"] span')?.textContent;
}

// Clicks Lanjut and waits until the page shows the named step.
async function goNext(stepName: string) {
  fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
  await waitFor(() => expect(currentStep()).toBe(stepName));
}

function save() {
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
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

describe("AC21a Tambah opens the FG Builder (BR19)", () => {
  it("links the FG list Tambah to the FG Builder page", () => {
    render(<ItemListPage type="fg" />);

    expect(screen.getByRole("link", { name: "Tambah" }).getAttribute("href")).toBe("/item/fg/builder");
  });

  it("opens the RM create dialog from the RM list Tambah", async () => {
    render(<ItemListPage type="rm" />);

    // The header Tambah comes first; the no-item state repeats it as a secondary button (DS-B01).
    fireEvent.click(screen.getAllByRole("button", { name: "Tambah" })[0]);

    expect(await screen.findByRole("heading", { name: "Tambah Raw Material" })).toBeTruthy();
  });

  it("shows the three steps Identitas, Detail, and Review on the create page", () => {
    renderCreate();

    const steps = screen.getByRole("list", { name: "Langkah pembuatan produk" });
    expect(within(steps).getAllByRole("listitem")).toHaveLength(3);
    expect(within(steps).getByText("Identitas")).toBeTruthy();
    expect(within(steps).getByText("Detail")).toBeTruthy();
    expect(within(steps).getByText("Review")).toBeTruthy();
  });

  it("opens the edit page from the FG row Ubah action (BR19)", async () => {
    render(<ItemListPage type="fg" />);

    fireEvent.pointerDown(screen.getByRole("button", { name: "Pilih aksi untuk GOR-30" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ubah Produk" }));

    await waitFor(() => expect(state.navigate.mock.calls).toEqual([[{ to: "/item/fg/builder", search: { id: GOR_ID } }]]));
  });
});

describe("AC1 create through the steps (BR1, BR5, BR6)", () => {
  it("creates an FG item with the create body and returns to the FG list", async () => {
    renderCreate();

    fillIdentitas();
    await goNext("Detail");
    await fillDetail();
    await goNext("Review");
    save();

    await waitFor(() => expect(state.navigate.mock.calls).toEqual([[{ to: "/item/fg", search: validateItemListSearch({}) }]]));
    expect(state.create.mock.calls).toEqual([[{
      sku: "GOR-30",
      name: GOR_NAME,
      category: "Parfum",
      unit: "PCS",
      status: "ACTIVE",
      description: "",
      size: 30,
      gender: "WOMEN",
      is_others: false,
    }]]);
  });
});

describe("AC2a Others in the Detail step (N8)", () => {
  it("sends is_others true when Others is on", async () => {
    renderCreate();

    fillIdentitas();
    await goNext("Detail");
    await fillDetail();
    fireEvent.click(screen.getByRole("checkbox", { name: "Others" }));
    await goNext("Review");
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
    await goNext("Review");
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
    await goNext("Review");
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

describe("AC3 and AC22 edit loads the item (BR1, BR20)", () => {
  it("loads the item with the SKU read only and no type field", async () => {
    renderEdit();

    const sku = await screen.findByLabelText(SKU_LABEL) as HTMLInputElement;
    expect(sku.value).toBe("GOR-30");
    expect(sku.readOnly).toBe(true);
    expect(screen.queryByLabelText("Tipe")).toBeNull();
  });

  it("saves the edit with the loaded version and without the SKU", async () => {
    renderEdit();

    await screen.findByLabelText(SKU_LABEL);
    await goNext("Detail");
    await goNext("Review");
    save();

    await waitFor(() => expect(state.navigate.mock.calls).toEqual([[{ to: "/item/fg", search: validateItemListSearch({}) }]]));
    expect(state.update.mock.calls).toEqual([[{
      id: GOR_ID,
      body: {
        name: GOR_NAME,
        category: "Parfum",
        unit: "PCS",
        status: "ACTIVE",
        description: "",
        size: 30,
        gender: "WOMEN",
        is_others: false,
        version: 3,
      },
    }]]);
  });
});

describe("AC20a stale version (BR5)", () => {
  it("shows the stale message and stays on the page on 409 STALE_VERSION", async () => {
    state.update.mockRejectedValueOnce(
      new ApiClientError(409, "Item sudah berubah.", { code: "STALE_VERSION" }),
    );
    renderEdit();

    await screen.findByLabelText(SKU_LABEL);
    await goNext("Detail");
    await goNext("Review");
    save();

    expect(await screen.findByText(STALE_MESSAGE)).toBeTruthy();
    expect(state.navigate.mock.calls).toEqual([]);
  });
});

describe("edit version (D12, F-1)", () => {
  it("sends the version the editor loaded, not a newer one from a refetch, and shows the stale message", async () => {
    state.update.mockRejectedValueOnce(
      new ApiClientError(409, "Item sudah berubah.", { code: "STALE_VERSION" }),
    );
    const { rerender } = renderEdit();

    await screen.findByLabelText(SKU_LABEL);
    // A refetch while the form is open moves the server version to 4. The field values stay from mount.
    mockItem({ version: 4 });
    rerender(<FgBuilderPage id={GOR_ID} />);
    await goNext("Detail");
    await goNext("Review");
    save();

    expect(await screen.findByText(STALE_MESSAGE)).toBeTruthy();
    expect(state.update.mock.calls).toHaveLength(1);
    expect((state.update.mock.calls[0] as [{ body: { version: number } }])[0].body.version).toBe(3);
  });
});

describe("double Simpan (F-1)", () => {
  it("sends one create while the first save is still pending", async () => {
    state.create.mockImplementation(() => new Promise(() => undefined));
    renderCreate();

    fillIdentitas();
    await goNext("Detail");
    await fillDetail();
    await goNext("Review");
    const button = screen.getByRole("button", { name: "Simpan" });
    fireEvent.click(button);
    fireEvent.click(button);
    // Let both submits finish their validation before the check (no fixed wait).
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

    expect(state.create).toHaveBeenCalledTimes(1);
  });
});
