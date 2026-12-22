// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getDefaultStore } from "jotai";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useActionRmItem, useActionRmItemReport, useRmItems, useRmTrashTotal } from "@/features/item/rm/use.rm";
import { validateItemListSearch } from "@/features/item/item-search";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useReadableSupplierOptions } from "@/features/suppliers/use.supplier-options";
import { PERMISSIONS } from "@/shared/permissions";
import { seedRmIssuance } from "../issuance/rm-issuance-flag";
import { CATEGORIES, READABLE_SUPPLIERS, itemRow, mutationStub, pageOf, queryStub, supplierLink } from "../fixtures";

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
vi.mock("@/features/item/rm/use.rm", () => ({
  useRmItems: vi.fn(),
  useRmTrashTotal: vi.fn(),
  useActionRmItem: vi.fn(),
  useActionRmItemReport: vi.fn(),
}));
vi.mock("@/features/item/category/use-item-categories", () => ({
  useItemCategories: vi.fn(),
}));
vi.mock("@/features/master/unit/use.unit-picker", () => ({
  useUnitSelector: vi.fn(),
}));
vi.mock("@/features/suppliers/use.supplier-options", () => ({
  useReadableSupplierOptions: vi.fn(),
}));

const RM_ID = "9c8b7a6f-5e4d-4c3b-8a29-1f0e9d8c7b6a";
const BOTOL = "BOTOL KACA 30 ML";
const UNITS = [{ id: 2, slug: "box", name: "BOX" }, { id: 1, slug: "pcs", name: "PCS" }];

const rmRow = () => itemRow({
  id: RM_ID,
  sku: "BTL-30",
  type: "RM",
  name: BOTOL,
  category: { id: 2, slug: "botol", name: "Botol" },
  unit: "PCS",
  size: null,
  gender: null,
  min_stock: 12,
  is_others: true,
});

const actions = {
  trash: mutationStub(vi.fn(async (_id: string) => ({}))),
  restore: mutationStub(vi.fn(async (_id: string) => ({}))),
  cleanTrash: mutationStub(vi.fn(async () => ({ count: 0 }))),
  bulkStatus: mutationStub(vi.fn(async (_body: { ids: string[]; status: string }) => ({ count: 0 }))),
  bulkOthers: mutationStub(vi.fn(async (_body: { ids: string[]; is_others: boolean }) => ({ count: 0 }))),
  permanentDelete: mutationStub(vi.fn(async (_id: string) => ({ count: 1 }))),
};

function openRowMenu(sku: string) {
  fireEvent.pointerDown(screen.getByRole("button", { name: `Pilih aksi untuk ${sku}` }), { button: 0, ctrlKey: false });
}

function rmRowOf(index: number) {
  return itemRow({
    id: `00000000-0000-4000-8000-00000000010${index}`,
    sku: `BTL-${index}`,
    type: "RM",
    name: `BOTOL ${index}`,
    category: { id: 2, slug: "botol", name: "Botol" },
    unit: "PCS",
    size: null,
    gender: null,
    min_stock: 12,
    is_others: false,
  });
}

/** Sets `account.features.rm_issuance_enabled` in the default jotai store. False means FG Forecast is active (BR5). */
const setRmIssuanceFlag = (enabled: boolean) => seedRmIssuance(getDefaultStore(), enabled);

function renderRm() {
  return render(<ItemListPage type="rm" />);
}

beforeAll(() => {
  Element.prototype.scrollIntoView = () => undefined;
  // jsdom lacks ResizeObserver, which the cmdk list of SelectForm reads when it opens.
  vi.stubGlobal("ResizeObserver", class {
    observe() { /* no layout in jsdom */ }
    unobserve() { /* no layout in jsdom */ }
    disconnect() { /* no layout in jsdom */ }
  });
});

beforeEach(() => {
  vi.clearAllMocks();
  state.search = {};
  state.permissions = [PERMISSIONS.item.rmRead, PERMISSIONS.item.rmDelete];
  // The RM list reads the RM Issuance flag from the default store; FG Forecast is inactive unless a test says so (BR5).
  setRmIssuanceFlag(true);
  vi.mocked(useRmItems).mockReturnValue(queryStub(pageOf([rmRow()])) as unknown as ReturnType<typeof useRmItems>);
  vi.mocked(useRmTrashTotal).mockReturnValue(queryStub(pageOf([], 0)) as unknown as ReturnType<typeof useRmTrashTotal>);
  vi.mocked(useActionRmItem).mockReturnValue(actions as unknown as ReturnType<typeof useActionRmItem>);
  vi.mocked(useActionRmItemReport).mockReturnValue(
    { exportCsv: vi.fn(), printPdf: vi.fn(), isPending: false } as unknown as ReturnType<typeof useActionRmItemReport>,
  );
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(
    queryStub({ items: UNITS, total: UNITS.length, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>,
  );
  vi.mocked(useReadableSupplierOptions).mockReturnValue({
    suppliers: READABLE_SUPPLIERS,
    isLoading: false,
    isError: false,
  } as unknown as ReturnType<typeof useReadableSupplierOptions>);
});

afterEach(cleanup);

// The RM report columns of the default table, in table order (BR5). Diperbarui and Aksi have no key.
const RM_REPORT_COLUMNS = [
  "sku", "name", "category", "unit", "min_stock", "is_others", "special_test_required",
  "supplier_code", "supplier_name", "unit_price", "currency", "min_buy", "lead_time", "status",
];

describe("print and CSV of the visible columns, RM (BR5, AC15, AC16)", () => {
  it("prints the visible RM columns, with min_stock and no size, gender, or Diperbarui column", () => {
    const rmReport = { exportCsv: vi.fn(), printPdf: vi.fn(), isPending: false };
    vi.mocked(useActionRmItemReport).mockReturnValue(rmReport as unknown as ReturnType<typeof useActionRmItemReport>);
    renderRm();

    fireEvent.click(screen.getByRole("button", { name: "Print PDF semua hasil filter" }));

    expect(rmReport.printPdf).toHaveBeenCalledWith({
      scope: "ALL",
      columns: RM_REPORT_COLUMNS,
      query: { view: "main", sortBy: "updated_at", sortOrder: "desc" },
    });
  });

  it("AC15 CSV lists the six supplier columns after the visible columns before them", () => {
    const rmReport = { exportCsv: vi.fn(), printPdf: vi.fn(), isPending: false };
    vi.mocked(useActionRmItemReport).mockReturnValue(rmReport as unknown as ReturnType<typeof useActionRmItemReport>);
    renderRm();

    fireEvent.click(screen.getByRole("button", { name: "CSV semua hasil filter" }));

    expect(rmReport.exportCsv).toHaveBeenCalledWith({
      scope: "ALL",
      columns: RM_REPORT_COLUMNS,
      query: { view: "main", sortBy: "updated_at", sortOrder: "desc" },
    });
  });
});

describe("AC9 RM list rows (BR8)", () => {
  it("renders the RM fields of a row with its new category name", () => {
    renderRm();

    expect(useRmItems).toHaveBeenCalledWith({ view: "main", page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" });
    const row = screen.getByText("BTL-30").closest("tr") as HTMLElement;
    expect(within(row).getByText(BOTOL)).toBeTruthy();
    expect(within(row).getByText("Botol")).toBeTruthy();
    expect(within(row).getByText("PCS")).toBeTruthy();
    expect(within(row).getByText("12")).toBeTruthy();
    expect(within(row).getByText("Ya")).toBeTruthy();
    expect(within(row).getByText("Active")).toBeTruthy();
  });

  it("moves an RM item to Trash after the confirm dialog", async () => {
    renderRm();

    fireEvent.pointerDown(screen.getByRole("button", { name: "Pilih aksi untuk BTL-30" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));

    expect(actions.trash.mutateAsync).toHaveBeenCalledWith({ id: RM_ID, sku: "BTL-30" });
  });

  it("keeps the RM Hapus dialog as it was: no recipe question and no checkbox (AC85)", async () => {
    renderRm();

    openRowMenu("BTL-30");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(`"${BOTOL}" pindah ke Sampah. Pulihkan dari Sampah bila perlu.`)).toBeTruthy();
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    expect(within(dialog).queryByText(/Resep \(BOM\)/)).toBeNull();
  });
});

describe("AC24 bulk Others (BR22)", () => {
  it("sets Others on for the three selected RM items in one request", async () => {
    state.permissions = [PERMISSIONS.item.rmRead, PERMISSIONS.item.rmWrite];
    const rows = [rmRowOf(1), rmRowOf(2), rmRowOf(3)];
    vi.mocked(useRmItems).mockReturnValue(queryStub(pageOf(rows)) as unknown as ReturnType<typeof useRmItems>);
    renderRm();

    // Query the row boxes again for each click: a selection re-renders the table and replaces the nodes.
    rows.forEach((_row, index) => {
      fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[index]);
    });
    fireEvent.pointerDown(screen.getByRole("button", { name: "Aksi" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ubah Others" }));
    const dialog = await screen.findByRole("dialog", { name: "Ubah Others" });
    fireEvent.click(within(dialog).getByRole("combobox", { name: "Others" }));
    fireEvent.click(await screen.findByRole("option", { name: "Aktif" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(actions.bulkOthers.mutateAsync).toHaveBeenCalledWith({ ids: rows.map((row) => row.id), is_others: true }));
  });

  it("sets Others off for the selected RM item with Ubah Others and Nonaktif", async () => {
    state.permissions = [PERMISSIONS.item.rmRead, PERMISSIONS.item.rmWrite];
    renderRm();

    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0]);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Aksi" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ubah Others" }));
    const dialog = await screen.findByRole("dialog", { name: "Ubah Others" });
    fireEvent.click(within(dialog).getByRole("combobox", { name: "Others" }));
    fireEvent.click(await screen.findByRole("option", { name: "Nonaktif" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(actions.bulkOthers.mutateAsync).toHaveBeenCalledWith({ ids: [RM_ID], is_others: false }));
  });
});

describe("AC14 selection menu while FG Forecast is active (BR5)", () => {
  /** Selects the first row and opens the Aksi menu; returns the text of its items. */
  async function selectionMenuItems() {
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0]);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Aksi" }), { button: 0, ctrlKey: false });
    const items = await screen.findAllByRole("menuitem");
    return items.map((item) => item.textContent?.trim());
  }

  it("has no Ubah Others in the RM selection menu while the flag is false", async () => {
    state.permissions = [PERMISSIONS.item.rmRead, PERMISSIONS.item.rmWrite];
    setRmIssuanceFlag(false);
    renderRm();

    expect(await selectionMenuItems()).toEqual(["Ubah Status"]);
  });

  it("keeps the Others column and filter while the flag is false", () => {
    setRmIssuanceFlag(false);
    renderRm();

    expect(screen.getByRole("columnheader", { name: /Others/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(within(screen.getByRole("dialog")).getByRole("combobox", { name: "Others" })).toBeTruthy();
  });

  it("shows Ubah Others in the RM selection menu while the flag is true", async () => {
    state.permissions = [PERMISSIONS.item.rmRead, PERMISSIONS.item.rmWrite];
    renderRm();

    expect(await selectionMenuItems()).toEqual(["Ubah Status", "Ubah Others"]);
  });
});

describe("AC28 Hapus Permanen in Sampah (BR26)", () => {
  it("deletes an RM item permanently from Sampah after the confirm dialog", async () => {
    state.search = { view: "trash" };
    renderRm();

    openRowMenu("BTL-30");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus Permanen" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(`"${BOTOL}" dihapus dari Sampah. SKU-nya bisa dipakai lagi.`)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Hapus Permanen" }));

    expect(actions.permanentDelete.mutateAsync).toHaveBeenCalledWith({ id: RM_ID, sku: "BTL-30" });
  });

  it("does not offer Hapus Permanen for a live RM item", async () => {
    renderRm();

    openRowMenu("BTL-30");
    await screen.findByRole("menuitem", { name: "Hapus" });

    expect(screen.queryByRole("menuitem", { name: "Hapus Permanen" })).toBeNull();
  });
});

describe("AC29 RM filters and URL fallback (BR27)", () => {
  it("sends the Satuan and Others filters, opens page 1 for ?page=abc, and sends no FG-only filter", () => {
    state.search = { unit_id: "2", is_others: "false", page: "abc", size: "4" };
    renderRm();

    const query = vi.mocked(useRmItems).mock.calls[0]?.[0];
    expect(query).toEqual(expect.objectContaining({ unit_id: 2, is_others: false, page: 1 }));
    expect(query).not.toHaveProperty("size");
  });

  it("shows no Ukuran filter in the RM filter dialog (BR27)", () => {
    renderRm();

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));

    expect(within(screen.getByRole("dialog")).queryByRole("combobox", { name: "Ukuran" })).toBeNull();
  });
});

describe("empty states of filters and tabs (DS-W05)", () => {
  it("shows the filter empty state with Atur Ulang when the filters match nothing", () => {
    state.search = { is_others: "true" };
    vi.mocked(useRmItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useRmItems>);
    renderRm();

    const emptyState = screen.getByRole("heading", { name: "Bahan baku tidak ditemukan" }).parentElement as HTMLElement;
    expect(within(emptyState).getByRole("button", { name: "Atur Ulang" })).toBeTruthy();
  });

  it("shows the Discontinue empty headline on the Discontinue tab", () => {
    state.search = { view: "discontinue" };
    vi.mocked(useRmItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useRmItems>);
    renderRm();

    expect(screen.getByRole("heading", { name: "Belum ada bahan baku discontinue" })).toBeTruthy();
  });
});

describe("empty states (DS-W05)", () => {
  it("shows the RM empty headline and description", () => {
    vi.mocked(useRmItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useRmItems>);
    renderRm();

    expect(screen.getByRole("heading", { name: "Belum ada bahan baku" })).toBeTruthy();
    expect(screen.getByText("Tambah bahan baku untuk mulai.")).toBeTruthy();
  });

  it("shows the RM Sampah empty headline without an action", () => {
    state.search = { view: "trash" };
    vi.mocked(useRmItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useRmItems>);
    renderRm();

    expect(screen.getByRole("heading", { name: "Sampah bahan baku kosong" })).toBeTruthy();
    expect(screen.getByText("Item yang dihapus muncul di sini.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Kosongkan Sampah" })).toBeNull();
  });
});

describe("T13 RM list screen (DS-G03, DS-G04, DS-W04)", () => {
  it("right-aligns the Min Stock header and its cell", () => {
    renderRm();

    expect(screen.getByText("Min Stock").className).toContain("text-right");
    const row = screen.getByText("BTL-30").closest("tr") as HTMLElement;
    const cell = within(row).getByText("12").closest("td") as HTMLElement;
    expect(cell.className).toContain("text-right");
  });

  it("lists Ubah Bahan Baku, Ubah Status, a separator, then Hapus in the row menu", async () => {
    state.permissions = [PERMISSIONS.item.rmRead, PERMISSIONS.item.rmWrite, PERMISSIONS.item.rmDelete];
    renderRm();

    fireEvent.pointerDown(screen.getByRole("button", { name: "Pilih aksi untuk BTL-30" }), { button: 0, ctrlKey: false });
    const items = await screen.findAllByRole("menuitem");

    expect(items.map((item) => item.textContent?.trim())).toEqual(["Ubah Bahan Baku", "Ubah Status", "Hapus"]);
    expect(screen.getByRole("menuitem", { name: "Hapus" }).previousElementSibling?.getAttribute("role")).toBe("separator");
  });

  it("asks the Hapus question for the RM item with the SKU in the title", async () => {
    renderRm();

    fireEvent.pointerDown(screen.getByRole("button", { name: "Pilih aksi untuk BTL-30" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByRole("heading", { name: "Hapus bahan baku BTL-30?" })).toBeTruthy();
  });
});

/** The cell of one row under a column header, read by the header's position. */
function cellUnder(sku: string, header: string): HTMLElement {
  const headers = screen.getAllByRole("columnheader");
  const index = headers.findIndex((cell) => cell.textContent?.trim() === header);
  return within(screen.getByText(sku).closest("tr") as HTMLElement).getAllByRole("cell")[index] as HTMLElement;
}

describe("Supplier column, filter, and search of the RM list (BR12, AC22, AC23)", () => {
  it("shows the Utama supplier and the row count in the Supplier column", () => {
    vi.mocked(useRmItems).mockReturnValue(queryStub(pageOf([
      itemRow({
        id: RM_ID,
        sku: "BTL-30",
        type: "RM",
        name: BOTOL,
        category: { id: 2, slug: "botol", name: "Botol" },
        size: null,
        gender: null,
        min_stock: 12,
        suppliers: [supplierLink(), supplierLink({ supplier_slug: "aroma-prima", supplier_name: "Aroma Prima", is_preferred: false })],
      }),
    ])) as unknown as ReturnType<typeof useRmItems>);
    renderRm();

    expect(cellUnder("BTL-30", "Supplier").textContent).toBe("PT Kaca Jaya (2)");
  });

  it("has no Rencanakan Pembelian column or filter, because the setting is FG only (BR11)", () => {
    renderRm();

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));

    expect(screen.queryByRole("columnheader", { name: "Rencanakan Pembelian" })).toBeNull();
    expect(within(screen.getByRole("dialog")).queryByRole("combobox", { name: "Rencanakan Pembelian" })).toBeNull();
  });

  it("writes the supplier filter to the URL on Terapkan when a supplier is picked", async () => {
    renderRm();

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("combobox", { name: "Supplier" }));
    fireEvent.click(await screen.findByRole("option", { name: /Aroma Prima/ }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Terapkan" }));

    expect(state.navigate).toHaveBeenCalledTimes(1);
    const call = state.navigate.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
    expect(call.search({ view: "main", page: 2 })).toEqual({ view: "main", page: 1, supplier_slug: "aroma-prima" });
  });

  it("sends the supplier filter from the URL to the RM list without the FG-only plan filter", () => {
    state.search = { supplier_slug: "pt-kaca-jaya" };
    renderRm();

    const query = vi.mocked(useRmItems).mock.calls[0]?.[0];
    expect(query).toMatchObject({ supplier_slug: "pt-kaca-jaya", page: 1 });
    expect(query).not.toHaveProperty("plan_purchase");
  });

  it("names the search field with the supplier in its wording (BR12)", () => {
    renderRm();

    expect(screen.getByRole("textbox", { name: "Cari SKU, nama, satuan, kategori, atau supplier" })).toBeTruthy();
  });
});
