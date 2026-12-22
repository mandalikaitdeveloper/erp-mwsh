// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getDefaultStore } from "jotai";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useActionFgItem, useActionFgItemReport, useActionFgPlanPurchase, useFgItems, useFgTrashTotal } from "@/features/item/fg/use.fg";
import { validateItemListSearch } from "@/features/item/item-search";
import { useReadableSupplierOptions } from "@/features/suppliers/use.supplier-options";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { seedRmIssuance } from "../issuance/rm-issuance-flag";
import {
  BTL_ID, CATEGORIES, GOR_ID, GOR_NAME, READABLE_SUPPLIERS, itemRow, mutationStub, pageOf, queryStub, supplierLink,
} from "../fixtures";

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  permissions: [] as string[],
  navigate: vi.fn(),
}));

// The router returns the search after the route's validateSearch, so the mock does the same.
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => validateItemListSearch(state.search),
  useNavigate: () => state.navigate,
  // The mass-edit panel guard reads the router blocker; no navigation is blocked in these tests.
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
  useFgItems: vi.fn(),
  useFgTrashTotal: vi.fn(),
  useActionFgItem: vi.fn(),
  useActionFgItemReport: vi.fn(),
  useActionFgPlanPurchase: vi.fn(),
}));
vi.mock("@/features/item/category/use-item-categories", () => ({
  useItemCategories: vi.fn(),
}));
vi.mock("@/features/suppliers/use.supplier-options", () => ({
  useReadableSupplierOptions: vi.fn(),
}));

vi.mock("@/features/master/unit/use.unit-picker", () => ({
  useUnitSelector: vi.fn(),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({
  useSizeSelector: vi.fn(),
}));

const ALL_FG_KEYS = [PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite, PERMISSIONS.item.fgDelete];
const UNITS = [{ id: 2, slug: "box", name: "BOX" }, { id: 1, slug: "pcs", name: "PCS" }];
const SIZE_OPTIONS = [{ value: "30", label: "30 ml" }, { value: "50", label: "50 ml" }];

const actions = {
  trash: mutationStub(vi.fn(async (_id: string) => ({}))),
  restore: mutationStub(vi.fn(async (_id: string) => ({}))),
  cleanTrash: mutationStub(vi.fn(async () => ({ count: 2 }))),
  bulkStatus: mutationStub(vi.fn(async (_body: { ids: string[]; status: string }) => ({ count: 1 }))),
  bulkOthers: mutationStub(vi.fn(async (_body: { ids: string[]; is_others: boolean }) => ({ count: 1 }))),
  permanentDelete: mutationStub(vi.fn(async (_id: string) => ({ count: 1 }))),
};
const report = { exportCsv: vi.fn(async (_body: unknown) => undefined), printPdf: vi.fn(), isPending: false };
const planPurchase = { bulkPlanPurchase: mutationStub(vi.fn(async (_body: { ids: string[]; plan_purchase: boolean }) => ({ count: 1 }))) };

function renderFg() {
  return render(<ItemListPage type="fg" />);
}

function rowOf(sku: string) {
  return screen.getByText(sku).closest("tr") as HTMLElement;
}

/** The cell of one row under a column header, read by the header's position. */
function cellUnder(sku: string, header: string): HTMLElement {
  const headers = screen.getAllByRole("columnheader");
  const index = headers.findIndex((cell) => cell.textContent?.trim() === header);
  return within(rowOf(sku)).getAllByRole("cell")[index] as HTMLElement;
}

function openRowMenu(sku: string) {
  fireEvent.pointerDown(screen.getByRole("button", { name: `Pilih aksi untuk ${sku}` }), { button: 0, ctrlKey: false });
}

/** Opens the Aksi menu of the selection with a pointer press, as the Radix menu opens. */
function openSelectionMenu() {
  fireEvent.pointerDown(screen.getByRole("button", { name: "Aksi" }), { button: 0, ctrlKey: false });
}

/** The buttons of the table tools by accessible name, in DOM order (BR3). */
function toolNames() {
  return within(screen.getByRole("group", { name: "Alat Tabel" })).getAllByRole("button")
    .map((button) => button.getAttribute("aria-label") ?? button.textContent?.trim());
}

const THREE_ROW_IDS = [GOR_ID, BTL_ID, "00000000-0000-4000-8000-000000000203"];

/** Selects the first three rows on screen, querying the checkboxes again after each click. */
function selectThreeRows() {
  for (let index = 0; index < 3; index += 1) {
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[index]!);
  }
}

/** The selected ids of the last report body. Their order follows the selection state, so the tests compare sets. */
function lastSelectedIds(report: { mock: { lastCall?: unknown[] } }): string[] {
  return (report.mock.lastCall?.[0] as { selected_ids: string[] }).selected_ids;
}

beforeAll(() => {
  // jsdom lacks ResizeObserver, which the cmdk list of SelectForm reads when it opens.
  vi.stubGlobal("ResizeObserver", class {
    observe() { /* no layout in jsdom */ }
    unobserve() { /* no layout in jsdom */ }
    disconnect() { /* no layout in jsdom */ }
  });
  // jsdom lacks the pointer and scroll APIs that Radix Select calls.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(() => {
  vi.clearAllMocks();
  // DataTable keeps the column visibility of each table in localStorage, so one test would leak into the next.
  window.localStorage.clear();
  state.search = {};
  state.permissions = ALL_FG_KEYS;
  vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([itemRow()])) as unknown as ReturnType<typeof useFgItems>);
  vi.mocked(useFgTrashTotal).mockReturnValue(queryStub(pageOf([], 0)) as unknown as ReturnType<typeof useFgTrashTotal>);
  vi.mocked(useActionFgItem).mockReturnValue(actions as unknown as ReturnType<typeof useActionFgItem>);
  vi.mocked(useActionFgItemReport).mockReturnValue(report as unknown as ReturnType<typeof useActionFgItemReport>);
  vi.mocked(useActionFgPlanPurchase).mockReturnValue(planPurchase as unknown as ReturnType<typeof useActionFgPlanPurchase>);
  vi.mocked(useReadableSupplierOptions).mockReturnValue({
    suppliers: READABLE_SUPPLIERS,
    isLoading: false,
    isError: false,
  } as unknown as ReturnType<typeof useReadableSupplierOptions>);
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(
    queryStub({ items: UNITS, total: UNITS.length, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>,
  );
  vi.mocked(useSizeSelector).mockReturnValue(
    { ...queryStub(null), options: SIZE_OPTIONS } as unknown as ReturnType<typeof useSizeSelector>,
  );
});

afterEach(cleanup);

describe("AC1 FG list rows (BR5, BR6)", () => {
  it("renders the FG fields of a row and loads the main view with the default sort", () => {
    renderFg();

    expect(useFgItems).toHaveBeenCalledWith({ view: "main", page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" });
    const row = rowOf("GOR-30");
    expect(within(row).getByText(GOR_NAME)).toBeTruthy();
    expect(within(row).getByText("Parfum")).toBeTruthy();
    expect(within(row).getByText("PCS")).toBeTruthy();
    expect(within(row).getByText("30")).toBeTruthy();
    expect(within(row).getByText("Wanita")).toBeTruthy();
    expect(within(row).getByText("Active")).toBeTruthy();
  });
});

describe("AC8 bulk status (BR7)", () => {
  it("shows the Discontinue status label of a discontinued item", () => {
    vi.mocked(useFgItems).mockReturnValue(
      queryStub(pageOf([itemRow({ status: "DISCONTINUE" })])) as unknown as ReturnType<typeof useFgItems>,
    );
    renderFg();

    expect(within(rowOf("GOR-30")).getByText("Discontinue")).toBeTruthy();
  });

  it("sends the chosen status for the selected ids", async () => {
    renderFg();

    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0]);
    openSelectionMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ubah Status" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("combobox", { name: "Status baru" }));
    fireEvent.click(await screen.findByRole("option", { name: "Discontinue" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(actions.bulkStatus.mutateAsync).toHaveBeenCalledWith({ ids: [GOR_ID], status: "DISCONTINUE" }));
  });
});

describe("AC10 Trash and restore (BR9)", () => {
  it("moves an item to Trash after the confirm dialog", async () => {
    renderFg();

    openRowMenu("GOR-30");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Hapus produk GOR-30?" })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));

    expect(actions.trash.mutateAsync).toHaveBeenCalledWith({ id: GOR_ID, sku: "GOR-30" });
  });

  it("restores an item from the Sampah tab at once, without a confirm dialog (DS-M03)", async () => {
    state.search = { view: "trash" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([itemRow()])) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    expect(useFgItems).toHaveBeenCalledWith(expect.objectContaining({ view: "trash" }));
    openRowMenu("GOR-30");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Pulihkan" }));

    expect(actions.restore.mutateAsync).toHaveBeenCalledWith({ id: GOR_ID, sku: "GOR-30" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("empties Trash after the confirm dialog that shows the item count", async () => {
    state.search = { view: "trash" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([itemRow()], 2)) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: "Kosongkan Sampah" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(
      "Kosongkan Sampah? 2 produk di Sampah dihapus permanen. Produk yang punya data issuance atau riwayat stok tetap di Sampah. Item yang punya resep atau dipakai di resep tetap di Sampah. SKU-nya bisa dipakai lagi.",
    )).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Kosongkan Sampah" }));

    expect(actions.cleanTrash.mutateAsync).toHaveBeenCalledWith();
  });

  it("adds the filter clause to the Kosongkan Sampah text only while a filter narrows Sampah (AC20)", async () => {
    state.search = { view: "trash", search: "gor" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([itemRow()], 1)) as unknown as ReturnType<typeof useFgItems>);
    vi.mocked(useFgTrashTotal).mockReturnValue(queryStub(pageOf([itemRow()], 1)) as unknown as ReturnType<typeof useFgTrashTotal>);
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: "Kosongkan Sampah" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(
      "Kosongkan Sampah? 1 produk di Sampah dihapus permanen, termasuk yang tidak tampil karena filter. Produk yang punya data issuance atau riwayat stok tetap di Sampah. Item yang punya resep atau dipakai di resep tetap di Sampah. SKU-nya bisa dipakai lagi.",
)).toBeTruthy();
  });

  it("switches the view in the URL to Sampah and resets the page", () => {
    state.search = { view: "main", page: 3 };
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: "Sampah" }));

    const call = state.navigate.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
    expect(call.search({ view: "main", page: 3 })).toEqual({ view: "trash", page: 1 });
  });
});

describe("Hapus of an FG item with a recipe (BR36, AC76–AC80, AC84)", () => {
  const RECIPE_READ = PERMISSIONS.production.recipeRead;
  const RECIPE_WRITE = PERMISSIONS.production.recipeWrite;

  function withRecipeLines(lineCount: number | null) {
    vi.mocked(useFgItems).mockReturnValue(
      queryStub(pageOf([itemRow({ recipe_line_count: lineCount, version: 3 })])) as unknown as ReturnType<typeof useFgItems>,
    );
  }

  async function openHapus() {
    openRowMenu("GOR-30");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus" }));
    return screen.findByRole("dialog");
  }

  it("offers the recipe choice unticked and sends no recipe fields while it stays unticked (AC84)", async () => {
    state.permissions = [...ALL_FG_KEYS, RECIPE_READ, RECIPE_WRITE];
    withRecipeLines(2);
    renderFg();

    const dialog = await openHapus();
    expect(within(dialog).getByText("Produk ini punya Resep (BOM) dengan 2 bahan.")).toBeTruthy();
    const box = within(dialog).getByRole("checkbox", { name: "Hapus juga Resep (BOM)" });
    expect(box.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));

    expect(actions.trash.mutateAsync).toHaveBeenCalledWith({ id: GOR_ID, sku: "GOR-30" });
  });

  it("sends the recipe delete with the version the row shows once the box is ticked (AC76, AC84)", async () => {
    state.permissions = [...ALL_FG_KEYS, RECIPE_READ, RECIPE_WRITE];
    withRecipeLines(2);
    renderFg();

    const dialog = await openHapus();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Hapus juga Resep (BOM)" }));
    expect(within(dialog).getByText("Resep dihapus permanen.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));

    expect(actions.trash.mutateAsync).toHaveBeenCalledWith({ id: GOR_ID, sku: "GOR-30", recipe: { version: 3 } });
  });

  it("tells a reader that the recipe stays and offers no choice (AC79)", async () => {
    state.permissions = [...ALL_FG_KEYS, RECIPE_READ];
    withRecipeLines(2);
    renderFg();

    const dialog = await openHapus();
    expect(within(dialog).getByText(
      "Produk ini punya Resep (BOM) dengan 2 bahan. Resep tetap tersimpan karena Anda tidak punya izin menghapusnya.",
    )).toBeTruthy();
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
  });

  it("asks no recipe question for an FG item without a recipe (AC78)", async () => {
    state.permissions = [...ALL_FG_KEYS, RECIPE_READ, RECIPE_WRITE];
    withRecipeLines(0);
    renderFg();

    const dialog = await openHapus();
    expect(within(dialog).getByText('"GORGEOUS TUBEROSE 30ML" pindah ke Sampah. Pulihkan dari Sampah bila perlu.')).toBeTruthy();
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
  });

  it("shows no recipe note to a user without the recipe read key, because the count is null (AC80)", async () => {
    state.permissions = [...ALL_FG_KEYS];
    withRecipeLines(null);
    renderFg();

    const dialog = await openHapus();
    expect(within(dialog).queryByText(/Resep \(BOM\)/)).toBeNull();
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
  });

  it("keeps the dialog open and shows the stale-version Alert when the recipe delete answers 409 (AC81)", async () => {
    state.permissions = [...ALL_FG_KEYS, RECIPE_READ, RECIPE_WRITE];
    withRecipeLines(2);
    vi.mocked(actions.trash.mutateAsync).mockRejectedValueOnce(
      new ApiClientError(409, "Versi lama", { success: false, code: "STALE_VERSION", message: "Versi lama" }),
    );
    renderFg();

    const dialog = await openHapus();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Hapus juga Resep (BOM)" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));

    // The Alert also holds the action Muat Ulang Daftar, so the text is checked as a part of its content.
    expect((await within(dialog).findByRole("alert")).textContent)
      .toContain("Data produk atau resepnya sudah diubah orang lain. Muat ulang daftar, lalu coba lagi.");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("keeps the dialog open with the uncertain Alert when the answer of the recipe delete is lost (FS12)", async () => {
    state.permissions = [...ALL_FG_KEYS, RECIPE_READ, RECIPE_WRITE];
    withRecipeLines(2);
    vi.mocked(actions.trash.mutateAsync).mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")));
    renderFg();

    const dialog = await openHapus();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Hapus juga Resep (BOM)" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));

    expect((await within(dialog).findByRole("alert")).textContent)
      .toContain("Status pemindahan belum pasti. Muat ulang daftar untuk memastikan status produk dan resepnya.");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

describe("AC19 paging (BR16)", () => {
  it("opens page 2 of 30 items with the page in the request and shows the rows it returns", () => {
    state.search = { page: 2 };
    const fivePage = Array.from({ length: 5 }, (_, index) => itemRow({
      id: `00000000-0000-4000-8000-00000000000${index + 1}`,
      sku: `FG-${index + 26}`,
      name: `ITEM ${index + 26}`,
    }));
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf(fivePage, 30, 2, 25)) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    expect(useFgItems).toHaveBeenCalledWith(expect.objectContaining({ page: 2, take: 25 }));
    expect(screen.getAllByRole("row")).toHaveLength(6);
    expect(screen.getByText("FG-30")).toBeTruthy();
  });
});

describe("empty states (DS-W05)", () => {
  it("shows the Daftar Utama empty headline and description without an action", () => {
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    expect(screen.getByRole("heading", { name: "Belum ada produk" })).toBeTruthy();
    expect(screen.getByText("Tambah produk untuk mulai.")).toBeTruthy();
  });

  it("shows the Sampah empty headline and description without an action", () => {
    state.search = { view: "trash" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    expect(screen.getByRole("heading", { name: "Sampah produk kosong" })).toBeTruthy();
    expect(screen.getByText("Item yang dihapus muncul di sini.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Kosongkan Sampah" })).toBeNull();
  });

  it("shows the filter empty state when a search matches nothing", () => {
    state.search = { search: "tidak-ada" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    expect(screen.getByRole("heading", { name: "Produk tidak ditemukan" })).toBeTruthy();
    expect(screen.getByText("Ubah pencarian atau filter.")).toBeTruthy();
  });
});

describe("AC2a FG Others flag (BR6)", () => {
  it("shows Ya in the Others column of an FG item with Others on", () => {
    vi.mocked(useFgItems).mockReturnValue(
      queryStub(pageOf([itemRow({ is_others: true })])) as unknown as ReturnType<typeof useFgItems>,
    );
    renderFg();

    expect(screen.getByText("Others")).toBeTruthy();
    expect(within(rowOf("GOR-30")).getByText("Ya")).toBeTruthy();
  });
});

describe("AC29 list filters and Atur Ulang (BR27)", () => {
  it("sends the Satuan, Others, and Gender filters from the URL to the list", () => {
    state.search = { unit_id: "2", is_others: "true", gender: "MEN" };
    renderFg();

    expect(useFgItems).toHaveBeenCalledWith(expect.objectContaining({ unit_id: 2, is_others: true, gender: "MEN" }));
  });

  it("sends the Ukuran filter from the URL as a size value (BR27)", () => {
    state.search = { size: "30" };
    renderFg();

    expect(useFgItems).toHaveBeenCalledWith(expect.objectContaining({ size: 30, page: 1 }));
  });

  it("opens the Ukuran list in the filter dialog and sends the chosen size value on Terapkan (BR27)", async () => {
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.keyDown(dialog.getByRole("combobox", { name: "Ukuran" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "30 ml" }));
    fireEvent.click(dialog.getByRole("button", { name: "Terapkan" }));

    expect(state.navigate).toHaveBeenCalledTimes(1);
    const call = state.navigate.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
    expect(call.search({ view: "main", sortBy: "updated_at", sortOrder: "desc" })).toEqual({
      view: "main", page: 1, size: 30, sortBy: "updated_at", sortOrder: "desc",
    });
  });

  it("clears every filter with Reset Semua in the dialog and keeps the search text (BR1)", () => {
    state.search = { search: "gor", unit_id: "2", is_others: "true", gender: "MEN", size: "30", page: "3" };
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: "Filter 4" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset Semua" }));
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

    expect(state.navigate).toHaveBeenCalledTimes(1);
    const call = state.navigate.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
    expect(call.search({
      view: "main", search: "gor", unit_id: 2, is_others: true, gender: "MEN", size: 30, page: 3, sortBy: "updated_at", sortOrder: "desc",
    })).toEqual({ view: "main", search: "gor", page: 1, sortBy: "updated_at", sortOrder: "desc" });
  });
});

describe("row Ubah Status (BR26)", () => {
  it("changes the status of one item from its row menu", async () => {
    renderFg();

    openRowMenu("GOR-30");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ubah Status" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("combobox", { name: "Status baru" }));
    fireEvent.click(await screen.findByRole("option", { name: "Discontinue" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(actions.bulkStatus.mutateAsync).toHaveBeenCalledWith({ ids: [GOR_ID], status: "DISCONTINUE" }));
  });

  it("does not offer Ubah Status for an item in Sampah", async () => {
    state.search = { view: "trash" };
    renderFg();

    openRowMenu("GOR-30");
    await screen.findByRole("menuitem", { name: "Pulihkan" });

    expect(screen.queryByRole("menuitem", { name: "Ubah Status" })).toBeNull();
  });
});

describe("empty states of filters and tabs (DS-W05)", () => {
  it("shows the filter empty state with Atur Ulang when the filters match nothing", () => {
    state.search = { unit_id: "2" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    const emptyState = screen.getByRole("heading", { name: "Produk tidak ditemukan" }).parentElement as HTMLElement;
    expect(within(emptyState).getByRole("button", { name: "Atur Ulang" })).toBeTruthy();
  });

  it("shows the Discontinue empty headline on the Discontinue tab", () => {
    state.search = { view: "discontinue" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    expect(screen.getByRole("heading", { name: "Belum ada produk discontinue" })).toBeTruthy();
  });
});

// The report columns of the default table, in table order (BR5). The Diperbarui and Aksi columns have no key.
const FG_REPORT_COLUMNS = [
  "sku", "name", "category", "unit", "size", "gender", "is_others", "forecast_group", "supplier_code", "supplier_name",
  "unit_price", "currency", "min_buy", "lead_time", "plan_purchase", "special_test_required", "status",
];
const LIST_QUERY = { view: "main", sortBy: "updated_at", sortOrder: "desc" };

/** Hides table columns through the Kolom settings of the table. */
function hideColumns(labels: string[]) {
  fireEvent.click(screen.getByRole("button", { name: /Kolom/ }));
  for (const label of labels) fireEvent.click(screen.getByRole("checkbox", { name: label }));
}

describe("export actions (export-csv)", () => {
  it("exports all rows of the filter with scope ALL and the visible columns, no paging fields", () => {
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: "CSV semua hasil filter" }));

    expect(report.exportCsv).toHaveBeenCalledWith({
      scope: "ALL",
      columns: FG_REPORT_COLUMNS,
      query: LIST_QUERY,
    });
  });

  it("exports the selected row with scope SELECTED and the visible columns", async () => {
    renderFg();

    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "CSV (1) baris terpilih" }));

    expect(report.exportCsv).toHaveBeenCalledWith({
      scope: "SELECTED",
      selected_ids: [GOR_ID],
      columns: FG_REPORT_COLUMNS,
      query: LIST_QUERY,
    });
  });

  it("AC14 keeps CATEGORY in the CSV when Kategori is hidden, and drops the supplier keys", () => {
    renderFg();

    hideColumns(["Kategori", "Supplier"]);
    fireEvent.click(screen.getByRole("button", { name: "CSV semua hasil filter" }));

    expect(report.exportCsv).toHaveBeenCalledWith({
      scope: "ALL",
      columns: ["sku", "name", "category", "unit", "size", "gender", "is_others", "forecast_group", "plan_purchase", "special_test_required", "status"],
      query: LIST_QUERY,
    });
  });
});

describe("print of the visible columns (BR5, AC13, AC16)", () => {
  it("AC13 prints the visible columns with no Kategori and no supplier column when both are hidden", () => {
    renderFg();

    hideColumns(["Kategori", "Supplier"]);
    fireEvent.click(screen.getByRole("button", { name: "Print PDF semua hasil filter" }));

    expect(report.printPdf).toHaveBeenCalledWith({
      scope: "ALL",
      columns: ["sku", "name", "unit", "size", "gender", "is_others", "forecast_group", "plan_purchase", "special_test_required", "status"],
      query: LIST_QUERY,
    });
  });

  it("prints the 2 selected rows with the visible columns and scope SELECTED", async () => {
    vi.mocked(useFgItems).mockReturnValue(
      queryStub(pageOf([itemRow(), itemRow({ id: BTL_ID, sku: "BTL-10", name: "BOTOL 10ML" })])) as unknown as ReturnType<typeof useFgItems>,
    );
    renderFg();

    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0]);
    // Query again after the first click: the toolbar changes when a row is selected.
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[1]);
    fireEvent.click(screen.getByRole("button", { name: "Print PDF (2) baris terpilih" }));

    expect(report.printPdf).toHaveBeenCalledWith({
      scope: "SELECTED",
      selected_ids: [GOR_ID, BTL_ID],
      columns: FG_REPORT_COLUMNS,
      query: LIST_QUERY,
    });
  });

  it("prints all rows with scope ALL, the list filters and the visible columns", () => {
    state.search = { search: "GOR" };
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: "Print PDF semua hasil filter" }));

    expect(report.printPdf).toHaveBeenCalledWith({
      scope: "ALL",
      columns: FG_REPORT_COLUMNS,
      query: { ...LIST_QUERY, search: "GOR" },
    });
  });
});

describe("list toolbar and selection menu (BR3, BR4, AC7, AC8, AC10, AC12)", () => {
  it("AC7 shows reload, Kolom, CSV, Print PDF, and Lainnya in that order, and no Ekspor", () => {
    renderFg();

    expect(toolNames()).toEqual([
      "Muat Ulang Daftar", "Kolom", "CSV semua hasil filter", "Print PDF semua hasil filter", "Lainnya",
    ]);
    expect(screen.queryByRole("button", { name: /Ekspor/ })).toBeNull();
  });

  it("AC8 holds Import in Lainnya and no CSV or print action", async () => {
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: "Lainnya" }));
    const menu = await screen.findByRole("dialog", { name: "Aksi Lainnya" });

    expect(within(menu).getByRole("link", { name: "Import" }).getAttribute("href")).toBe("/item/fg/import");
    expect(within(menu).queryByRole("button", { name: "CSV semua hasil filter" })).toBeNull();
    expect(within(menu).queryByRole("button", { name: "Print PDF semua hasil filter" })).toBeNull();
  });

  const threeRows = () => showFgRows([
    itemRow(),
    itemRow({ id: BTL_ID, sku: "BTL-10", name: "BOTOL 10ML" }),
    itemRow({ id: THREE_ROW_IDS[2], sku: "GOR-50", name: "GORGEOUS 50ML" }),
  ]);

  it("AC10 lists only the bulk actions in Aksi, and the buttons read CSV (3) and Print PDF (3)", async () => {
    threeRows();
    renderFg();

    selectThreeRows();
    expect(screen.getByRole("button", { name: "CSV (3) baris terpilih" }).textContent?.trim()).toBe("CSV (3) baris terpilih");
    expect(screen.getByRole("button", { name: "Print PDF (3) baris terpilih" }).textContent?.trim()).toBe("Print PDF (3) baris terpilih");
    openSelectionMenu();
    const items = await screen.findAllByRole("menuitem");

    expect(items.map((item) => item.textContent?.trim())).toEqual(["Ubah Status", "Ubah Others", "Rencanakan Pembelian"]);
  });

  it.each([false, true])("AC14 keeps Ubah Others in the FG selection menu while the RM Issuance flag is %s (BR5)", async (flag) => {
    seedRmIssuance(getDefaultStore(), flag);
    threeRows();
    renderFg();

    selectThreeRows();
    openSelectionMenu();
    const items = await screen.findAllByRole("menuitem");

    expect(items.map((item) => item.textContent?.trim())).toEqual(["Ubah Status", "Ubah Others", "Rencanakan Pembelian"]);
  });

  it("AC10 CSV (3) exports only the three selected rows, and CSV exports all rows after Batalkan Pilihan", () => {
    threeRows();
    renderFg();

    selectThreeRows();
    fireEvent.click(screen.getByRole("button", { name: "CSV (3) baris terpilih" }));
    expect(report.exportCsv).toHaveBeenLastCalledWith(expect.objectContaining({
      scope: "SELECTED", columns: FG_REPORT_COLUMNS, query: LIST_QUERY,
    }));
    expect(lastSelectedIds(report.exportCsv)).toHaveLength(3);
    expect(lastSelectedIds(report.exportCsv)).toEqual(expect.arrayContaining(THREE_ROW_IDS));

    fireEvent.click(screen.getByRole("button", { name: "Batalkan Pilihan" }));
    fireEvent.click(screen.getByRole("button", { name: "CSV semua hasil filter" }));
    expect(report.exportCsv).toHaveBeenLastCalledWith({ scope: "ALL", columns: FG_REPORT_COLUMNS, query: LIST_QUERY });
  });

  it("AC12 with item:fg:read only shows no Aksi, and CSV (3) and Print PDF (3) report the three rows", () => {
    state.permissions = [PERMISSIONS.item.fgRead];
    threeRows();
    renderFg();

    selectThreeRows();
    expect(screen.queryByRole("button", { name: "Aksi" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "CSV (3) baris terpilih" }));
    fireEvent.click(screen.getByRole("button", { name: "Print PDF (3) baris terpilih" }));

    expect(report.exportCsv).toHaveBeenLastCalledWith(expect.objectContaining({ scope: "SELECTED" }));
    expect(lastSelectedIds(report.exportCsv)).toEqual(expect.arrayContaining(THREE_ROW_IDS));
    expect(report.printPdf).toHaveBeenLastCalledWith(expect.objectContaining({ scope: "SELECTED" }));
    expect(lastSelectedIds(report.printPdf)).toHaveLength(3);
  });
});

const GOR_50_ID = "00000000-0000-4000-8000-000000000202";
const AROMA_PRIMA_LINK = supplierLink({
  supplier_slug: "aroma-prima",
  supplier_name: "Aroma Prima",
  unit_price: 12000,
  min_buy: null,
  lead_time: null,
  is_preferred: false,
});

describe("Supplier column and hover card (BR12, AC22)", () => {
  it("shows the Utama supplier and the row count in the Supplier column", () => {
    showFgRows([itemRow({ suppliers: [supplierLink(), AROMA_PRIMA_LINK] })]);
    renderFg();

    expect(cellUnder("GOR-30", "Supplier").textContent).toBe("PT Kaca Jaya (2)");
  });

  it("shows the row count without a name when no row is Utama", () => {
    showFgRows([itemRow({ suppliers: [{ ...supplierLink(), is_preferred: false }, AROMA_PRIMA_LINK] })]);
    renderFg();

    expect(cellUnder("GOR-30", "Supplier").textContent).toBe("2 supplier");
  });

  it("shows a dash in the Supplier column of an item without a supplier row", () => {
    showFgRows([itemRow({ suppliers: [] })]);
    renderFg();

    expect(cellUnder("GOR-30", "Supplier").textContent).toBe("—");
  });

  it("lists every readable row with price, MOQ, and lead time on hover", async () => {
    showFgRows([itemRow({ suppliers: [supplierLink(), AROMA_PRIMA_LINK] })]);
    renderFg();

    fireEvent.focus(within(cellUnder("GOR-30", "Supplier")).getByText("PT Kaca Jaya (2)"));

    expect((await screen.findAllByText("Aroma Prima")).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(/Rp85\.000 · MOQ 1\.000/)).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(/14 hari/)).length).toBeGreaterThan(0);
  });
});

describe("Rencanakan Pembelian column and filter (BR11, AC21)", () => {
  it("shows Ya and Tidak in the Rencanakan Pembelian column of FG items", () => {
    showFgRows([itemRow({ plan_purchase: true }), itemRow({ id: GOR_50_ID, sku: "GOR-50", plan_purchase: false })]);
    renderFg();

    expect(cellUnder("GOR-30", "Rencanakan Pembelian").textContent).toBe("Ya");
    expect(cellUnder("GOR-50", "Rencanakan Pembelian").textContent).toBe("Tidak");
  });

  it("writes the Rencanakan Pembelian filter Ya to the URL on Terapkan and opens page 1", async () => {
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.keyDown(dialog.getByRole("combobox", { name: "Rencanakan Pembelian" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "Ya" }));
    fireEvent.click(dialog.getByRole("button", { name: "Terapkan" }));

    expect(state.navigate).toHaveBeenCalledTimes(1);
    const call = state.navigate.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
    expect(call.search({ view: "main", page: 4 })).toEqual({ view: "main", page: 1, plan_purchase: true });
  });

  it("labels the empty option Semua Rencanakan Pembelian, as the other filters do (DS-W01)", () => {
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const trigger = within(screen.getByRole("dialog")).getByRole("combobox", { name: "Rencanakan Pembelian" });
    expect(trigger.textContent).toBe("Semua Rencanakan Pembelian");
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(screen.getByRole("option", { name: "Semua Rencanakan Pembelian" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Ya" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Tidak" })).toBeTruthy();
  });

  it("sends the Rencanakan Pembelian filter from the URL to the list (AC21)", () => {
    state.search = { plan_purchase: "true" };
    renderFg();

    expect(useFgItems).toHaveBeenCalledWith(expect.objectContaining({ plan_purchase: true, page: 1 }));
  });
});

describe("Supplier filter and search (BR12, AC22)", () => {
  it("writes the supplier filter to the URL on Terapkan and opens page 1 when a supplier is picked", async () => {
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("combobox", { name: "Supplier" }));
    fireEvent.click(await screen.findByRole("option", { name: /PT Kaca Jaya/ }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Terapkan" }));

    expect(state.navigate).toHaveBeenCalledTimes(1);
    const call = state.navigate.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
    expect(call.search({ view: "main", page: 3 })).toEqual({ view: "main", page: 1, supplier_slug: "pt-kaca-jaya" });
  });

  it("sends the supplier filter from the URL to the list", () => {
    state.search = { supplier_slug: "pt-kaca-jaya" };
    renderFg();

    expect(useFgItems).toHaveBeenCalledWith(expect.objectContaining({ supplier_slug: "pt-kaca-jaya", page: 1 }));
  });

  it("reads a digit-only supplier slug from the URL as text", () => {
    state.search = { supplier_slug: 123 };
    renderFg();

    expect(useFgItems).toHaveBeenCalledWith(expect.objectContaining({ supplier_slug: "123" }));
  });

  it("names the search field with the supplier in its wording (BR12)", () => {
    renderFg();

    expect(screen.getByRole("textbox", { name: "Cari SKU, nama, satuan, kategori, atau supplier" })).toBeTruthy();
  });

  it("counts the supplier filter on the Filter button when only it narrows the list (BR1)", () => {
    state.search = { supplier_slug: "pt-kaca-jaya" };
    renderFg();

    expect(screen.getByRole("button", { name: "Filter 1" })).toBeTruthy();
  });
});

function showFgRows(rows: ReturnType<typeof itemRow>[]) {
  vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf(rows)) as unknown as ReturnType<typeof useFgItems>);
}

const FORECAST_GROUP_ID = "0b1c2d3e-4f50-4a61-8b72-93a4b5c6d7e8";

describe("Grup Forecast column and filter (BR12, AC16)", () => {
  it("shows the group name of an item and a dash for an item without a group", () => {
    showFgRows([
      itemRow({ forecast: { group: { id: FORECAST_GROUP_ID, name: "Gorgeous", role: "MAIN_BOTTLE" }, z_value: 1.65, lead_time: 30, safety_percentage: 0 } }),
      itemRow({ id: BTL_ID, sku: "GOR-50", forecast: { group: null, z_value: 1.65, lead_time: 30, safety_percentage: 0 } }),
      itemRow({ id: "00000000-0000-4000-8000-000000000204", sku: "GOR-70" }),
    ]);
    renderFg();

    expect(cellUnder("GOR-30", "Grup Forecast").textContent).toBe("Gorgeous");
    expect(cellUnder("GOR-50", "Grup Forecast").textContent).toBe("—");
    expect(cellUnder("GOR-70", "Grup Forecast").textContent).toBe("—");
  });

  it("sends the group filter of the URL to the list and counts it on the Filter button", () => {
    state.search = { forecast_group_id: FORECAST_GROUP_ID };
    renderFg();

    expect(useFgItems).toHaveBeenCalledWith(expect.objectContaining({ forecast_group_id: FORECAST_GROUP_ID, page: 1 }));
    expect(screen.getByRole("button", { name: "Filter 1" })).toBeTruthy();
  });

  it("reads none from the URL as the items without a group", () => {
    state.search = { forecast_group_id: "none" };
    renderFg();

    expect(useFgItems).toHaveBeenCalledWith(expect.objectContaining({ forecast_group_id: "none" }));
  });

  it("drops a group filter that is neither a UUID nor none", () => {
    state.search = { forecast_group_id: "abc" };
    renderFg();

    expect(useFgItems).toHaveBeenCalledWith(expect.not.objectContaining({ forecast_group_id: "abc" }));
  });
});
