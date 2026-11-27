// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useActionFgItem, useActionFgItemReport, useFgItems } from "@/features/item/fg/use.fg";
import { validateItemListSearch } from "@/features/item/item-search";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, GOR_ID, GOR_NAME, itemRow, mutationStub, pageOf, queryStub } from "../fixtures";

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  permissions: [] as string[],
  navigate: vi.fn(),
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
  useActionFgItem: vi.fn(),
  useActionFgItemReport: vi.fn(),
}));
vi.mock("@/features/item/category/use-item-categories", () => ({
  useItemCategories: vi.fn(),
}));

const ALL_FG_KEYS = [PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite, PERMISSIONS.item.fgDelete];

const actions = {
  trash: mutationStub(vi.fn(async (_id: string) => ({}))),
  restore: mutationStub(vi.fn(async (_id: string) => ({}))),
  cleanTrash: mutationStub(vi.fn(async () => ({ count: 2 }))),
  bulkStatus: mutationStub(vi.fn(async (_body: { ids: string[]; status: string }) => ({ count: 1 }))),
};
const report = { exportCsv: vi.fn(async (_body: unknown) => undefined), printPdf: vi.fn(), isPending: false };

function renderFg() {
  return render(<ItemListPage type="fg" />);
}

function rowOf(sku: string) {
  return screen.getByText(sku).closest("tr") as HTMLElement;
}

function openRowMenu(name: string) {
  fireEvent.pointerDown(screen.getByRole("button", { name: `Pilih Aksi untuk ${name}` }), { button: 0, ctrlKey: false });
}

beforeAll(() => {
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
  vi.mocked(useActionFgItem).mockReturnValue(actions as unknown as ReturnType<typeof useActionFgItem>);
  vi.mocked(useActionFgItemReport).mockReturnValue(report as unknown as ReturnType<typeof useActionFgItemReport>);
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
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
    fireEvent.keyDown(within(dialog).getByRole("combobox"), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "Discontinue" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Ubah Status" }));

    expect(actions.bulkStatus.mutateAsync).toHaveBeenCalledWith({ ids: [GOR_ID], status: "DISCONTINUE" });
  });
});

describe("AC10 Trash and restore (BR9)", () => {
  it("moves an item to Trash after the confirm dialog", async () => {
    renderFg();

    openRowMenu(GOR_NAME);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(`Pindahkan "${GOR_NAME}" (GOR-30) ke Sampah?`)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));

    expect(actions.trash.mutateAsync).toHaveBeenCalledWith(GOR_ID);
  });

  it("restores an item from the Sampah tab after the confirm dialog", async () => {
    state.search = { view: "trash" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([itemRow()])) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    expect(useFgItems).toHaveBeenCalledWith(expect.objectContaining({ view: "trash" }));
    openRowMenu(GOR_NAME);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Pulihkan" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(`Pulihkan "${GOR_NAME}" (GOR-30)?`)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Pulihkan" }));

    expect(actions.restore.mutateAsync).toHaveBeenCalledWith(GOR_ID);
  });

  it("empties Trash after the confirm dialog that shows the item count", async () => {
    state.search = { view: "trash" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([itemRow()], 2)) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: "Kosongkan Sampah" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Hapus permanen 2 item di Sampah? SKU-nya bisa dipakai lagi.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Kosongkan Sampah" }));

    expect(actions.cleanTrash.mutateAsync).toHaveBeenCalledWith();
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

    expect(screen.getByRole("heading", { name: "Belum Ada Produk" })).toBeTruthy();
    expect(screen.getByText("Tambah item atau import CSV untuk mulai.")).toBeTruthy();
  });

  it("shows the Sampah empty headline and description without an action", () => {
    state.search = { view: "trash" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    expect(screen.getByRole("heading", { name: "Sampah Produk Kosong" })).toBeTruthy();
    expect(screen.getByText("Item yang dihapus muncul di sini.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Kosongkan Sampah" })).toBeNull();
  });

  it("shows the filter empty state when a search matches nothing", () => {
    state.search = { search: "tidak-ada" };
    vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useFgItems>);
    renderFg();

    expect(screen.getByRole("heading", { name: "Produk Tidak Ditemukan" })).toBeTruthy();
    expect(screen.getByText("Ubah kata kunci atau atur ulang filter.")).toBeTruthy();
  });
});

describe("export actions (export-csv)", () => {
  it("exports all rows of the filter with scope ALL and no paging fields", () => {
    renderFg();

    fireEvent.click(screen.getByRole("button", { name: /Ekspor/ }));
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));

    expect(report.exportCsv).toHaveBeenCalledWith({
      scope: "ALL",
      query: { view: "main", sortBy: "updated_at", sortOrder: "desc" },
    });
  });

  it("exports the selected row with scope SELECTED", () => {
    renderFg();

    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0]);
    fireEvent.click(screen.getByRole("button", { name: /Ekspor/ }));
    fireEvent.click(screen.getByRole("button", { name: "CSV Terpilih" }));

    expect(report.exportCsv).toHaveBeenCalledWith({
      scope: "SELECTED",
      selected_ids: [GOR_ID],
      query: { view: "main", sortBy: "updated_at", sortOrder: "desc" },
    });
  });
});
