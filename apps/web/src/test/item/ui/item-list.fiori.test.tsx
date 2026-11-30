// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useActionFgItem, useActionFgItemReport, useFgItems, useFgTrashTotal } from "@/features/item/fg/use.fg";
import { validateItemListSearch } from "@/features/item/item-search";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, GOR_ID, GOR_NAME, itemRow, mutationStub, pageOf, queryStub } from "../fixtures";

// T13 (plan 1a, N10): the FG list follows the Fiori list report patterns of docs/DESIGN.md → Screen Patterns.
const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  permissions: [] as string[],
  navigate: vi.fn(),
}));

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
vi.mock("@/features/suppliers/use.supplier-options", () => ({
  useReadableSupplierOptions: () => ({ suppliers: [], isLoading: false, isError: false }),
}));
vi.mock("@/features/item/fg/use.fg", () => ({
  useActionFgPlanPurchase: () => ({ bulkPlanPurchase: { mutateAsync: vi.fn(), isPending: false } }),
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
  cleanTrash: mutationStub(vi.fn(async () => ({ count: 7 }))),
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

beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
  // jsdom lacks ResizeObserver, which the Radix Tooltip reads when it opens.
  vi.stubGlobal("ResizeObserver", class {
    observe() { /* no layout in jsdom */ }
    unobserve() { /* no layout in jsdom */ }
    disconnect() { /* no layout in jsdom */ }
  });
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

describe("DS-G02 identifier column", () => {
  it("shows no working hide toggle for the SKU column in the Kolom settings", () => {
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: "Kolom" }));

    expect((screen.getByRole("checkbox", { name: "Nama" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("checkbox", { name: "SKU" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("DS-G03 numeric columns", () => {
  it("right-aligns the Ukuran header and its cell", () => {
    renderFg();

    expect(screen.getByText("Ukuran").className).toContain("text-right");
    const cell = within(rowOf("GOR-30")).getByText("30").closest("td") as HTMLElement;
    expect(cell.className).toContain("text-right");
  });
});

describe("DS-G04 row menu", () => {
  it("names the row menu with the SKU and lists Ubah Produk, Ubah Status, a separator, then Hapus", async () => {
    renderFg();

    openRowMenu("GOR-30");
    const items = await screen.findAllByRole("menuitem");

    expect(items.map((item) => item.textContent?.trim())).toEqual(["Ubah Produk", "Ubah Status", "Hapus"]);
    expect(screen.getByRole("menuitem", { name: "Hapus" }).previousElementSibling?.getAttribute("role")).toBe("separator");
  });

  it("restores a Sampah item at once with no confirmation (DS-M03)", async () => {
    state.search = { view: "trash" };
    renderFg();

    openRowMenu("GOR-30");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Pulihkan" }));

    expect(actions.restore.mutateAsync).toHaveBeenCalledWith({ id: GOR_ID, sku: "GOR-30" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks the Hapus question with a Hapus button that repeats the verb (DS-W04, DS-G04)", async () => {
    renderFg();

    openRowMenu("GOR-30");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByRole("heading", { name: "Hapus produk GOR-30?" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Batal" })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));
    expect(actions.trash.mutateAsync).toHaveBeenCalledWith({ id: GOR_ID, sku: "GOR-30" });
  });

  it("puts a separator before Hapus Permanen in Sampah", async () => {
    state.search = { view: "trash" };
    renderFg();

    openRowMenu("GOR-30");
    const items = await screen.findAllByRole("menuitem");

    expect(items.map((item) => item.textContent?.trim())).toEqual(["Pulihkan", "Hapus Permanen"]);
    expect(screen.getByRole("menuitem", { name: "Hapus Permanen" }).previousElementSibling?.getAttribute("role")).toBe("separator");
  });
});

describe("DS-B06 Sampah view", () => {
  it("hides Tambah, CSV, Print PDF, Kolom, Lainnya, Aksi and the routine reload", () => {
    state.search = { view: "trash" };
    renderFg();

    expect(screen.queryByRole("button", { name: "Tambah" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Tambah" })).toBeNull();
    expect(screen.queryByRole("button", { name: "CSV semua hasil filter" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Print PDF semua hasil filter" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Ekspor/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Kolom" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Lainnya" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Aksi" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Muat Ulang/ })).toBeNull();
  });

  it("shows Kosongkan Sampah with the whole Trash count even when the filter matches nothing", async () => {
    state.search = { view: "trash", search: "tidak-ada" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useFgItems>);
    vi.mocked(useFgTrashTotal).mockReturnValue(queryStub(pageOf([], 7)) as unknown as ReturnType<typeof useFgTrashTotal>);
    renderFg();

    expect(useFgTrashTotal).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Kosongkan Sampah" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(
      "Kosongkan Sampah? 7 produk di Sampah dihapus permanen, termasuk yang tidak tampil karena filter. Produk yang punya data issuance atau riwayat stok tetap di Sampah. Item yang punya resep atau dipakai di resep tetap di Sampah. SKU-nya bisa dipakai lagi.",
    )).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Kosongkan Sampah" }));

    expect(actions.cleanTrash.mutateAsync).toHaveBeenCalledWith();
  });

  it("hides Kosongkan Sampah when Trash has no items", () => {
    state.search = { view: "trash" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    expect(screen.queryByRole("button", { name: "Kosongkan Sampah" })).toBeNull();
  });
});

describe("DS-W05 empty states and load failure", () => {
  it("shows the no-item state in sentence case with a secondary Tambah that opens the create flow", () => {
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    const emptyState = screen.getByRole("heading", { name: "Belum ada produk" }).parentElement as HTMLElement;
    expect(within(emptyState).getByText("Tambah produk untuk mulai.")).toBeTruthy();
    fireEvent.click(within(emptyState).getByRole("button", { name: "Tambah" }));

    // The secondary Tambah opens the FG Builder panel through the URL (BR19).
    expect(state.navigate).toHaveBeenCalledWith(expect.objectContaining({ search: expect.any(Function) }));
  });

  it("shows the no-result state with its hint and Atur Ulang", () => {
    state.search = { search: "tidak-ada" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    const emptyState = screen.getByRole("heading", { name: "Produk tidak ditemukan" }).parentElement as HTMLElement;
    expect(within(emptyState).getByText("Ubah pencarian atau filter.")).toBeTruthy();
    expect(within(emptyState).getByRole("button", { name: "Atur Ulang" })).toBeTruthy();
  });

  it("shows the Sampah empty state in sentence case without an action", () => {
    state.search = { view: "trash" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    expect(screen.getByRole("heading", { name: "Sampah produk kosong" })).toBeTruthy();
    expect(screen.getByText("Item yang dihapus muncul di sini.")).toBeTruthy();
  });

  it("shows the load failure with what failed and a Muat Ulang Daftar retry", () => {
    vi.mocked(useFgItems).mockReturnValue(
      queryStub(undefined, { isError: true }) as unknown as ReturnType<typeof useFgItems>,
    );
    renderFg();

    const alert = screen.getByRole("alert");
    expect(within(alert).getByText("Produk tidak dapat dimuat")).toBeTruthy();
    fireEvent.click(within(alert).getByRole("button", { name: "Muat Ulang Daftar" }));

    expect(vi.mocked(useFgItems).mock.results[0]?.value.refetch).toHaveBeenCalled();
  });
});

describe("B05 clear-search control", () => {
  it("labels the clear-search icon button Kosongkan Pencarian and shows its tooltip", async () => {
    state.search = { search: "gor" };
    renderFg();

    const clear = screen.getByRole("button", { name: "Kosongkan Pencarian" });
    fireEvent.focus(clear);

    expect((await screen.findByRole("tooltip")).textContent).toBe("Kosongkan pencarian");
  });
});

describe("BR3 and BR5 report buttons without a column picker", () => {
  it("shows direct CSV and Print PDF buttons, no Ekspor popover, and no Pilih Kolom group", () => {
    renderFg();

    expect(screen.getByRole("button", { name: "CSV semua hasil filter" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Print PDF semua hasil filter" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Ekspor/ })).toBeNull();
    expect(screen.queryByRole("group", { name: "Pilih Kolom" })).toBeNull();
  });
});

describe("BR4 selected-row reports in the toolbar, none in the Aksi menu", () => {
  it("shows the selected-row reports as CSV (1) and Print PDF (1) and no report item in Aksi", async () => {
    renderFg();

    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0]);

    expect(screen.getByRole("button", { name: "CSV (1) baris terpilih" }).textContent?.trim()).toBe("CSV (1) baris terpilih");
    expect(screen.getByRole("button", { name: "Print PDF (1) baris terpilih" }).textContent?.trim()).toBe("Print PDF (1) baris terpilih");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Aksi" }), { button: 0, ctrlKey: false });
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.textContent?.trim())).not.toContain("CSV Terpilih");
    expect(items.map((item) => item.textContent?.trim())).not.toContain("Print PDF Terpilih");
  });
});

describe("QA A14 invalid URL search", () => {
  it("opens /item/fg?size=abc on the default list and loads it", () => {
    state.search = { size: "abc", view: "zzz", take: "abc", status: "NOPE", category_id: "x", sortOrder: "up" };
    renderFg();

    expect(useFgItems).toHaveBeenCalledWith({ view: "main", page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" });
    expect(within(rowOf("GOR-30")).getByText(GOR_NAME)).toBeTruthy();
  });
});
