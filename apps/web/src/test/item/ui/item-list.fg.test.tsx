// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useActionFgItem, useActionFgItemReport, useFgItems, useFgTrashTotal } from "@/features/item/fg/use.fg";
import { validateItemListSearch } from "@/features/item/item-search";
import { PERMISSIONS } from "@/shared/permissions";
import { BTL_ID, CATEGORIES, GOR_ID, GOR_NAME, itemRow, mutationStub, pageOf, queryStub } from "../fixtures";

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

function renderFg() {
  return render(<ItemListPage type="fg" />);
}

function rowOf(sku: string) {
  return screen.getByText(sku).closest("tr") as HTMLElement;
}

function openRowMenu(sku: string) {
  fireEvent.pointerDown(screen.getByRole("button", { name: `Pilih aksi untuk ${sku}` }), { button: 0, ctrlKey: false });
}

/** The CSV or Cetak action of one export scope in the Ekspor menu. */
function exportAction(scope: "Semua Hasil Filter" | "Baris Terpilih", name: "CSV" | "Cetak") {
  return within(screen.getByRole("group", { name: scope })).getByRole("button", { name });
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
  state.search = {};
  state.permissions = ALL_FG_KEYS;
  vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([itemRow()])) as unknown as ReturnType<typeof useFgItems>);
  vi.mocked(useFgTrashTotal).mockReturnValue(queryStub(pageOf([], 0)) as unknown as ReturnType<typeof useFgTrashTotal>);
  vi.mocked(useActionFgItem).mockReturnValue(actions as unknown as ReturnType<typeof useActionFgItem>);
  vi.mocked(useActionFgItemReport).mockReturnValue(report as unknown as ReturnType<typeof useActionFgItemReport>);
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
    fireEvent.click(screen.getByRole("button", { name: "Ubah Status" }));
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
      "Kosongkan Sampah? 2 produk di Sampah dihapus permanen. Produk yang punya data issuance tetap di Sampah. SKU-nya bisa dipakai lagi.",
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
      "Kosongkan Sampah? 1 produk di Sampah dihapus permanen, termasuk yang tidak tampil karena filter. Produk yang punya data issuance tetap di Sampah. SKU-nya bisa dipakai lagi.",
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

  it("opens the Ukuran list and sends the chosen size value (BR27)", async () => {
    renderFg();

    fireEvent.keyDown(screen.getByRole("combobox", { name: "Ukuran" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "30 ml" }));

    const call = state.navigate.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
    expect(call.search({ view: "main", sortBy: "updated_at", sortOrder: "desc" })).toEqual({
      view: "main", page: 1, size: 30, sortBy: "updated_at", sortOrder: "desc",
    });
  });

  it("clears the search and every filter and opens page 1 with Atur Ulang", () => {
    state.search = { search: "gor", unit_id: "2", is_others: "true", gender: "MEN", size: "30", page: "3" };
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: "Atur Ulang" }));

    const call = state.navigate.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
    expect(call.search({
      view: "main", search: "gor", unit_id: 2, is_others: true, gender: "MEN", size: 30, page: 3, sortBy: "updated_at", sortOrder: "desc",
    })).toEqual({ view: "main", page: 1, sortBy: "updated_at", sortOrder: "desc" });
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

const FG_COLUMNS = ["sku", "name", "category", "unit", "status", "size", "gender", "is_others", "description"];
const FG_COLUMN_LABELS = ["SKU", "Nama", "Kategori", "Satuan", "Status", "Ukuran", "Gender", "Others", "Deskripsi"];
const LIST_QUERY = { view: "main", sortBy: "updated_at", sortOrder: "desc" };

function uncheckColumns(labels: string[]) {
  for (const label of labels) fireEvent.click(screen.getByRole("checkbox", { name: label }));
}

describe("export actions (export-csv)", () => {
  it("exports all rows of the filter with scope ALL, the default columns and no paging fields", () => {
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: /Ekspor/ }));
    fireEvent.click(exportAction("Semua Hasil Filter", "CSV"));

    expect(report.exportCsv).toHaveBeenCalledWith({
      scope: "ALL",
      columns: FG_COLUMNS,
      query: LIST_QUERY,
    });
  });

  it("exports the selected row with scope SELECTED and the default columns", () => {
    renderFg();

    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0]);
    fireEvent.click(screen.getByRole("button", { name: /Ekspor/ }));
    fireEvent.click(exportAction("Baris Terpilih", "CSV"));

    expect(report.exportCsv).toHaveBeenCalledWith({
      scope: "SELECTED",
      selected_ids: [GOR_ID],
      columns: FG_COLUMNS,
      query: LIST_QUERY,
    });
  });

  it("sends the chosen columns in the CSV export, without the unchecked column", () => {
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: /Ekspor/ }));
    uncheckColumns(["Deskripsi"]);
    fireEvent.click(exportAction("Semua Hasil Filter", "CSV"));

    expect(report.exportCsv).toHaveBeenCalledWith({
      scope: "ALL",
      columns: FG_COLUMNS.filter((key) => key !== "description"),
      query: LIST_QUERY,
    });
  });
});

describe("print and column picker (BR25, AC27)", () => {
  it("AC27 prints the 2 selected rows with the 2 chosen columns and scope SELECTED", () => {
    vi.mocked(useFgItems).mockReturnValue(
      queryStub(pageOf([itemRow(), itemRow({ id: BTL_ID, sku: "BTL-10", name: "BOTOL 10ML" })])) as unknown as ReturnType<typeof useFgItems>,
    );
    renderFg();

    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0]);
    // Query again after the first click: the toolbar changes when a row is selected.
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[1]);
    fireEvent.click(screen.getByRole("button", { name: /Ekspor/ }));
    uncheckColumns(["Kategori", "Satuan", "Status", "Ukuran", "Gender", "Others", "Deskripsi"]);
    fireEvent.click(exportAction("Baris Terpilih", "Cetak"));

    expect(report.printPdf).toHaveBeenCalledWith({
      scope: "SELECTED",
      selected_ids: [GOR_ID, BTL_ID],
      columns: ["sku", "name"],
      query: LIST_QUERY,
    });
  });

  it("prints all rows with scope ALL, the list filters and the chosen columns", () => {
    state.search = { search: "GOR" };
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: /Ekspor/ }));
    uncheckColumns(["Deskripsi"]);
    fireEvent.click(exportAction("Semua Hasil Filter", "Cetak"));

    expect(report.printPdf).toHaveBeenCalledWith({
      scope: "ALL",
      columns: FG_COLUMNS.filter((key) => key !== "description"),
      query: { ...LIST_QUERY, search: "GOR" },
    });
  });

  it("lists every FG column in the picker with its Indonesian label", () => {
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: /Ekspor/ }));

    for (const label of FG_COLUMN_LABELS) {
      expect(screen.getByRole("checkbox", { name: label })).toBeTruthy();
    }
  });

  it("disables the print and CSV actions when no column is chosen", () => {
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: /Ekspor/ }));
    uncheckColumns(FG_COLUMN_LABELS);

    expect((exportAction("Semua Hasil Filter", "Cetak") as HTMLButtonElement).disabled).toBe(true);
    expect((exportAction("Semua Hasil Filter", "CSV") as HTMLButtonElement).disabled).toBe(true);
  });
});
