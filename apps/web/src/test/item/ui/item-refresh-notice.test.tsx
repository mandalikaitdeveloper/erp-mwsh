// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { validateFgListSearch } from "@/features/item/fg/builder/builder-search";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import {
  useActionFgItem, useActionFgItemReport, useFgItem, useFgItems, useFgTrashTotal, useFormFgItem,
} from "@/features/item/fg/use.fg";
import {
  useActionRmItem, useActionRmItemReport, useFormRmItem, useRmItems, useRmTrashTotal,
} from "@/features/item/rm/use.rm";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, GOR_NAME, itemRow, mutationStub, pageOf, queryStub } from "../fixtures";

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  permissions: [] as string[],
  navigate: vi.fn(),
  createFg: vi.fn(async (_body: unknown) => ({})),
  createRm: vi.fn(async (_body: unknown) => ({})),
  refreshAfterSave: vi.fn(async () => true),
}));

// The list and the FG panel read the search. The mock returns it after the FG route's validateSearch.
vi.mock("@/features/item/components/item-unit-conversion-field", async () => (await import("../fixtures")).itemUnitConversionFieldStub);
vi.mock("@/features/forecast/settings/use.settings", async () => (await import("../fixtures")).forecastSettingsStub);
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => validateFgListSearch(state.search),
  useNavigate: () => state.navigate,
  useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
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
  useFgTrashTotal: vi.fn(),
  useFormFgItem: vi.fn(),
  useFgBuilderRecipe: () => ({ data: undefined, isError: false, refetch: vi.fn() }),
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
// The Pembelian step and the review read the readable supplier list; these tests add no supplier rows.
vi.mock("@/features/suppliers/use.supplier-options", () => ({
  useReadableSupplierOptions: () => ({ suppliers: [], isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({
  useSizeSelector: vi.fn(),
}));

const FG_NOTICE = "Produk GOR-30 tersimpan. Data terbaru gagal dimuat.";
const RM_NOTICE = "Bahan baku FO-NEW tersimpan. Data terbaru gagal dimuat.";
const UNITS = [{ id: 1, slug: "pcs", name: "PCS" }, { id: 2, slug: "botol", name: "Botol" }];
const SIZE_OPTIONS = [{ value: "30", label: "30 ml" }, { value: "50", label: "50 ml" }];
const ALL_KEYS = [
  PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite, PERMISSIONS.item.fgDelete,
  PERMISSIONS.item.rmRead, PERMISSIONS.item.rmWrite, PERMISSIONS.item.rmDelete,
];

const listActions = {
  trash: mutationStub(vi.fn(async (_id: string) => ({}))),
  restore: mutationStub(vi.fn(async (_id: string) => ({}))),
  permanentDelete: mutationStub(vi.fn(async (_id: string) => ({}))),
  cleanTrash: mutationStub(vi.fn(async () => ({ count: 0 }))),
  bulkStatus: mutationStub(vi.fn(async (_body: unknown) => ({ count: 0 }))),
  bulkOthers: mutationStub(vi.fn(async (_body: unknown) => ({ count: 0 }))),
};
const report = { exportCsv: vi.fn(async () => undefined), printPdf: vi.fn(), isPending: false };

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
  state.search = {};
  state.permissions = ALL_KEYS;
  vi.mocked(useFormFgItem).mockReturnValue({
    create: mutationStub(state.createFg),
    update: mutationStub(vi.fn(async () => ({}))),
    reload: vi.fn(),
    refreshAfterSave: state.refreshAfterSave,
  } as unknown as ReturnType<typeof useFormFgItem>);
  vi.mocked(useFormRmItem).mockReturnValue({
    create: mutationStub(state.createRm),
    update: mutationStub(vi.fn(async () => ({}))),
    reload: vi.fn(),
    refreshAfterSave: state.refreshAfterSave,
  } as unknown as ReturnType<typeof useFormRmItem>);
  vi.mocked(useFgItem).mockReturnValue(queryStub(undefined) as unknown as ReturnType<typeof useFgItem>);
  vi.mocked(useFgTrashTotal).mockReturnValue(queryStub(pageOf([], 0)) as unknown as ReturnType<typeof useFgTrashTotal>);
  vi.mocked(useActionFgItem).mockReturnValue(listActions as unknown as ReturnType<typeof useActionFgItem>);
  vi.mocked(useActionFgItemReport).mockReturnValue(report as unknown as ReturnType<typeof useActionFgItemReport>);
  vi.mocked(useRmTrashTotal).mockReturnValue(queryStub(pageOf([], 0)) as unknown as ReturnType<typeof useRmTrashTotal>);
  vi.mocked(useActionRmItem).mockReturnValue(listActions as unknown as ReturnType<typeof useActionRmItem>);
  vi.mocked(useActionRmItemReport).mockReturnValue(report as unknown as ReturnType<typeof useActionRmItemReport>);
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(
    queryStub({ items: UNITS, total: UNITS.length, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>,
  );
  vi.mocked(useSizeSelector).mockReturnValue(
    { ...queryStub(null), options: SIZE_OPTIONS } as unknown as ReturnType<typeof useSizeSelector>,
  );
});

afterEach(cleanup);

/** A list whose latest refetch failed: the rows stay on screen with the error flag set. */
function failedList(type: "fg" | "rm", refetch: () => Promise<{ isError: boolean }>) {
  const row = itemRow(type === "fg" ? { sku: "GOR-30", type: "FG" } : { sku: "FO-NEW", type: "RM" });
  return { ...queryStub(pageOf([row])), isError: true, refetch } as unknown;
}

function renderList(type: "fg" | "rm") {
  return render(<ItemListPage type={type} />);
}

// The panel is a dialog. Its buttons and fields are queried inside it, so the list behind it does not match.
// Popover and select lists are portaled to the body, so their options are queried on the screen.
function inPanel(name: string) {
  return within(screen.getByRole("dialog", { name }));
}

type Scope = ReturnType<typeof within>;

function typeIn(scope: Scope, label: string, value: string) {
  fireEvent.change(scope.getByLabelText(label, { exact: false }), { target: { value } });
}

function pickIn(scope: Scope, comboboxName: string, optionName: string) {
  fireEvent.click(scope.getByRole("combobox", { name: comboboxName }));
  fireEvent.click(screen.getByRole("option", { name: optionName }));
}

/** Fills the FG Builder in the create panel and saves it through Tinjau. The save ends with the confirmed refetch result. */
async function saveFgCreate() {
  const panel = inPanel("Produk Baru");
  typeIn(panel, "SKU", "GOR-30");
  typeIn(panel, "Nama", GOR_NAME);
  pickIn(panel, "Kategori", "Parfum");
  pickIn(panel, "Satuan", "PCS");
  fireEvent.click(panel.getByRole("button", { name: "Lanjut" }));
  await panel.findByRole("combobox", { name: /^Ukuran/ });
  pickIn(panel, "Ukuran", "30 ml");
  fireEvent.click(panel.getByRole("combobox", { name: /^Gender/ }));
  fireEvent.click(await screen.findByRole("option", { name: "Wanita" }));
  fireEvent.click(panel.getByRole("button", { name: "Lanjut" }));
  await panel.findByRole("checkbox", { name: "Rencanakan Pembelian" });
  fireEvent.click(panel.getByRole("button", { name: "Tinjau" }));
  await panel.findByRole("region", { name: "Tinjau" });
  fireEvent.click(panel.getByRole("button", { name: "Tambah" }));
}

/** Fills the RM side panel and saves it. */
function saveRmCreate() {
  const panel = inPanel("Tambah Bahan Baku");
  typeIn(panel, "SKU", "FO-NEW");
  typeIn(panel, "Nama", "Fixative");
  fireEvent.click(panel.getByRole("combobox", { name: "Kategori" }));
  fireEvent.change(screen.getByPlaceholderText("Cari atau buat baru..."), { target: { value: "Bahan" } });
  fireEvent.click(screen.getByRole("option", { name: "Buat baru: Bahan" }));
  pickIn(panel, "Satuan", "Botol");
  fireEvent.click(panel.getByRole("button", { name: "Tambah" }));
}

describe("DS-M07 refresh failure after a confirmed save (FG list)", () => {
  it("replaces the list error with the save notice, and Muat Ulang refetches and clears it", async () => {
    const refetch = vi.fn(async () => ({ isError: false }));
    vi.mocked(useFgItems).mockReturnValue(failedList("fg", refetch) as unknown as ReturnType<typeof useFgItems>);
    state.search = { panel: "create" };
    state.refreshAfterSave.mockResolvedValueOnce(false);
    renderList("fg");

    await saveFgCreate();

    expect(await screen.findByText(FG_NOTICE)).toBeTruthy();
    expect(screen.queryByText(/tidak dapat diperbarui/)).toBeNull();

    fireEvent.click(screen.getByText("Muat Ulang"));

    expect(refetch).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText(FG_NOTICE)).toBeNull());
  });

  it("drops the notice when the list unmounts, and the next mount shows none", async () => {
    vi.mocked(useFgItems).mockReturnValue(failedList("fg", vi.fn(async () => ({ isError: true }))) as unknown as ReturnType<typeof useFgItems>);
    state.search = { panel: "create" };
    state.refreshAfterSave.mockResolvedValueOnce(false);
    renderList("fg");
    await saveFgCreate();
    expect(await screen.findByText(FG_NOTICE)).toBeTruthy();

    cleanup();
    state.search = {};
    renderList("fg");

    expect(screen.queryByText(FG_NOTICE)).toBeNull();
  });
});

describe("DS-M07 refresh failure after a confirmed save (RM list)", () => {
  it("replaces the list error with the save notice, and Muat Ulang refetches and clears it", async () => {
    const refetch = vi.fn(async () => ({ isError: false }));
    vi.mocked(useRmItems).mockReturnValue(failedList("rm", refetch) as unknown as ReturnType<typeof useRmItems>);
    state.refreshAfterSave.mockResolvedValueOnce(false);
    renderList("rm");
    fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

    saveRmCreate();

    expect(await screen.findByText(RM_NOTICE)).toBeTruthy();
    expect(screen.queryByText(/tidak dapat diperbarui/)).toBeNull();

    fireEvent.click(screen.getByText("Muat Ulang"));

    expect(refetch).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText(RM_NOTICE)).toBeNull());
  });
});
