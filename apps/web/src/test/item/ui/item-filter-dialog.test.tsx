/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemFilterRow } from "@/features/item/components/item-filter-row";
import type { ItemListType } from "@/features/item/components/item-labels";
import { useItemListState } from "@/features/item/components/item-list-state";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { validateItemListSearch } from "@/features/item/item-search";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useReadableSupplierOptions } from "@/features/suppliers/use.supplier-options";
import { CATEGORIES, READABLE_SUPPLIERS, queryStub } from "../fixtures";

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  navigate: vi.fn(),
}));

// The router returns the search after the route's validateSearch, so the mock does the same.
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => validateItemListSearch(state.search),
  useNavigate: () => state.navigate,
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

const UNITS = [{ id: 2, slug: "box", name: "BOX" }, { id: 1, slug: "pcs", name: "PCS" }];
const SIZE_OPTIONS = [{ value: "30", label: "30 ml" }, { value: "50", label: "50 ml" }];
const SEARCH_LABEL = "Cari SKU, nama, satuan, kategori, atau supplier";

/** The list state of the real hook, with the router mocked, and the filter row of the list. */
function FilterHarness({ type }: { type: ItemListType }) {
  const listState = useItemListState(type);
  return <ItemFilterRow state={listState} type={type} />;
}

/** The search the hook sends to the router, applied to the given previous search. */
function nextSearchOf(prev: Record<string, unknown>): Record<string, unknown> {
  const call = state.navigate.mock.calls[0]?.[0] as { search: (value: Record<string, unknown>) => Record<string, unknown> };
  return call.search(prev);
}

/** Picks one option of a Radix Select inside the open filter dialog. */
async function pick(comboboxName: string, optionName: string) {
  const dialog = screen.getByRole("dialog");
  fireEvent.keyDown(within(dialog).getByRole("combobox", { name: comboboxName }), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: optionName }));
}

beforeAll(() => {
  // jsdom lacks ResizeObserver, which the Radix Select and Popover read.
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
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(
    queryStub({ items: UNITS, total: UNITS.length, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>,
  );
  vi.mocked(useSizeSelector).mockReturnValue(
    { ...queryStub(null), options: SIZE_OPTIONS } as unknown as ReturnType<typeof useSizeSelector>,
  );
  vi.mocked(useReadableSupplierOptions).mockReturnValue({
    suppliers: READABLE_SUPPLIERS,
    isLoading: false,
    isError: false,
  } as unknown as ReturnType<typeof useReadableSupplierOptions>);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.search = {};
});

describe("AC1 filter row without filters (BR1)", () => {
  it("shows the search box and Filter without a count, and no other filter control", () => {
    render(<FilterHarness type="fg" />);

    expect(screen.getByRole("textbox", { name: SEARCH_LABEL })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filter" }).textContent).toBe("Filter");
    for (const name of ["Kategori", "Status", "Satuan", "Others", "Supplier", "Rencanakan Pembelian", "Ukuran", "Gender"]) {
      expect(screen.queryByRole("combobox", { name })).toBeNull();
    }
  });
});

describe("AC2 apply the filter dialog (BR1)", () => {
  it("writes Kategori and Gender to the URL in one navigation and opens page 1", async () => {
    render(<FilterHarness type="fg" />);

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    await pick("Kategori", "Parfum");
    await pick("Gender", "Wanita");
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

    expect(state.navigate).toHaveBeenCalledTimes(1);
    expect(nextSearchOf({ view: "main", page: 4, sortBy: "updated_at", sortOrder: "desc" })).toEqual({
      view: "main", page: 1, category_id: 1, gender: "WOMEN", sortBy: "updated_at", sortOrder: "desc",
    });
  });

  it("shows Filter 2 when the URL holds two filters", () => {
    state.search = { category_id: "1", gender: "WOMEN" };
    render(<FilterHarness type="fg" />);

    expect(screen.getByRole("button", { name: "Filter 2" })).toBeTruthy();
  });
});

describe("AC3 cancel the filter dialog (BR1)", () => {
  it("changes nothing in the URL when Batal closes the dialog after a change", async () => {
    state.search = { category_id: "1", gender: "WOMEN" };
    render(<FilterHarness type="fg" />);

    fireEvent.click(screen.getByRole("button", { name: "Filter 2" }));
    await pick("Gender", "Pria");
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    expect(state.navigate).not.toHaveBeenCalled();
  });

  it("drops the draft, so the next open shows the URL value again", async () => {
    state.search = { category_id: "1", gender: "WOMEN" };
    render(<FilterHarness type="fg" />);

    fireEvent.click(screen.getByRole("button", { name: "Filter 2" }));
    await pick("Gender", "Pria");
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    fireEvent.click(screen.getByRole("button", { name: "Filter 2" }));

    expect(within(screen.getByRole("dialog")).getByRole("combobox", { name: "Gender" }).textContent).toBe("Wanita");
  });
});

describe("AC4 reset all filters and keep the search (BR1)", () => {
  it("clears every filter and keeps the search text after Reset Semua and Terapkan", () => {
    state.search = { search: "gor", category_id: "1", gender: "WOMEN" };
    render(<FilterHarness type="fg" />);

    fireEvent.click(screen.getByRole("button", { name: "Filter 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset Semua" }));
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

    expect(state.navigate).toHaveBeenCalledTimes(1);
    expect(nextSearchOf({ view: "main", search: "gor", category_id: 1, gender: "WOMEN", page: 2 })).toEqual({
      view: "main", search: "gor", page: 1,
    });
  });

  it("keeps the search box text when the filters are reset", () => {
    state.search = { search: "gor", category_id: "1" };
    render(<FilterHarness type="fg" />);

    fireEvent.click(screen.getByRole("button", { name: "Filter 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset Semua" }));
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

    expect(screen.getByRole("textbox", { name: SEARCH_LABEL })).toHaveProperty("value", "gor");
  });
});

describe("AC5 RM filter dialog (BR1, BR27)", () => {
  it("shows Kategori, Status, Satuan, Others, and Supplier, and no Ukuran, Gender, or Rencanakan Pembelian", () => {
    render(<FilterHarness type="rm" />);

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const dialog = within(screen.getByRole("dialog"));

    for (const name of ["Kategori", "Status", "Satuan", "Others", "Supplier"]) {
      expect(dialog.getByRole("combobox", { name })).toBeTruthy();
    }
    for (const name of ["Ukuran", "Gender", "Rencanakan Pembelian"]) {
      expect(dialog.queryByRole("combobox", { name })).toBeNull();
    }
  });
});

const FG_FILTER_NAMES = [
  "Kategori", "Status", "Satuan", "Others", "Supplier", "Rencanakan Pembelian", "Ukuran", "Gender",
];
const RM_FILTER_NAMES = ["Kategori", "Status", "Satuan", "Others", "Supplier"];

/** The grid that holds the filter fields: the parent of the first field cell (the combobox parent). */
function filterGridOf(dialog: HTMLElement, firstName: string): HTMLElement {
  const cell = within(dialog).getByRole("combobox", { name: firstName }).parentElement as HTMLElement;
  return cell.parentElement as HTMLElement;
}

describe("AC6 filter dialog layout (presentation)", () => {
  it("widens the dialog to sm:max-w-2xl", () => {
    render(<FilterHarness type="fg" />);

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));

    expect(screen.getByRole("dialog").className).toContain("sm:max-w-2xl");
  });

  it("lays the field grid out in two columns from @md of an @container wrapper", () => {
    render(<FilterHarness type="fg" />);

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const grid = filterGridOf(screen.getByRole("dialog"), "Kategori");

    expect(grid.classList.contains("grid")).toBe(true);
    expect(grid.classList.contains("@md:grid-cols-2")).toBe(true);
    expect(grid.parentElement?.classList.contains("@container")).toBe(true);
  });

  it("makes every FG filter combobox a direct child cell of the grid (8 cells)", () => {
    render(<FilterHarness type="fg" />);

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const dialog = within(screen.getByRole("dialog"));
    const grid = filterGridOf(screen.getByRole("dialog"), "Kategori");
    for (const name of FG_FILTER_NAMES) {
      const cell = dialog.getByRole("combobox", { name }).parentElement as HTMLElement;
      expect(cell.parentElement).toBe(grid);
    }

    expect(grid.children.length).toBe(8);
  });

  it("makes every RM filter combobox a direct child cell of the grid (5 cells)", () => {
    render(<FilterHarness type="rm" />);

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const dialog = within(screen.getByRole("dialog"));
    const grid = filterGridOf(screen.getByRole("dialog"), "Kategori");
    for (const name of RM_FILTER_NAMES) {
      const cell = dialog.getByRole("combobox", { name }).parentElement as HTMLElement;
      expect(cell.parentElement).toBe(grid);
    }

    expect(grid.children.length).toBe(5);
  });
});
