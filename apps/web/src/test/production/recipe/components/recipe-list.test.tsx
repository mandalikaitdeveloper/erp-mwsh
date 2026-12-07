/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResponseProductionRecipeListItemDTO } from "@erp/shared/production/recipe/recipe.schema";
import { RecipeList } from "@/features/production/recipe/components";
import { RecipePageSearchSchema } from "@/features/production/recipe/recipe-search";
import { PERMISSIONS } from "@/shared/permissions";

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  permissions: [] as string[],
  navigate: vi.fn(),
}));

const service = vi.hoisted(() => ({
  list: vi.fn(),
  lookupComponents: vi.fn(),
  detail: vi.fn(),
  componentDetail: vi.fn(),
  save: vi.fn(),
  destroy: vi.fn(),
  exportCsv: vi.fn(),
  report: vi.fn(),
}));

// jsdom has no ResizeObserver; the Radix Switch of Size-Calc in the sheet needs it (test plumbing only).
class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

// The router returns the search after the route's validateSearch, as the real router does.
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => RecipePageSearchSchema.parse(state.search),
  useNavigate: () => state.navigate,
  Link: ({ to, params, children, className }: { to: string; params?: Record<string, string>; children: ReactNode; className?: string }) => (
    <a href={Object.entries(params ?? {}).reduce((href, [key, value]) => href.replace(`$${key}`, value), to)} className={className}>{children}</a>
  ),
}));
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({
    has: (key: string) => state.permissions.includes(key),
    hasAny: (keys: string[]) => keys.some((key) => state.permissions.includes(key)),
    hasAll: (keys: string[]) => keys.every((key) => state.permissions.includes(key)),
  }),
}));
vi.mock("@/features/production/recipe/recipe.service", () => service);
vi.mock("@/features/item/category/use-item-categories", () => ({
  useItemCategories: () => ({ data: [] }),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({
  useSizeSelector: () => ({ options: [] }),
}));

const READ = PERMISSIONS.production.recipeRead;
const WRITE = PERMISSIONS.production.recipeWrite;

const guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const GOR_ID = guid(1);
const MYS_ID = guid(2);
const TOB_ID = guid(3);
const FO_ID = guid(4);
const BTL_ID = guid(5);

const NOT_AVAILABLE = { available: false, value: null } as const;
// The anchor month is 11/2026, so the four months before it are 7/2026 to 10/2026 (BR28).
const HISTORY = [[7, 120], [8, 90], [9, 100], [10, 110]].map(([month, value]) => ({
  month: month!, year: 2026, amount: { available: true as const, value: value! },
}));
const CALCULATION = {
  period: { start_month: 11, start_year: 2026, horizon: 4 },
  eligible: true,
  history: HISTORY,
  forecast: NOT_AVAILABLE,
  safety_stock: NOT_AVAILABLE,
};

const LINE_FO = {
  component_item_id: FO_ID, component_sku: "FO-AAA", component_name: "FRAGRANCE OIL AAA", component_unit: "ML",
  component_type: "RM" as const, quantity: 0.9, use_size_calc: true, valid: true, invalid_reason: null,
};
const LINE_BTL = {
  component_item_id: BTL_ID, component_sku: "BTL-30", component_name: "BOTOL 30ML", component_unit: "PCS",
  component_type: "RM" as const, quantity: 1, use_size_calc: false, valid: true, invalid_reason: null,
};

const GOR: ResponseProductionRecipeListItemDTO = {
  item_id: GOR_ID, sku: "GOR-30", name: "GORGEOUS TUBEROSE 30ML", unit: "PCS", status: "ACTIVE", description: "Parfum",
  line_count: 2, lines: [LINE_FO, LINE_BTL], updated_by: "Mikael", updated_at: new Date("2026-11-20T03:00:00.000Z"),
  version: 3, calculation: CALCULATION,
};
// A discontinued FG item with a recipe (AC53).
const MYS_WITH_RECIPE: ResponseProductionRecipeListItemDTO = {
  ...GOR, item_id: MYS_ID, sku: "MYS-50", name: "MYSTIC 50ML", status: "DISCONTINUE", line_count: 1, lines: [LINE_FO],
  calculation: { ...CALCULATION, eligible: false },
};
// A discontinued FG item without a recipe (AC44).
const MYS_WITHOUT_RECIPE: ResponseProductionRecipeListItemDTO = {
  ...MYS_WITH_RECIPE, line_count: 0, lines: [], description: null,
};
const TOB_WITHOUT_RECIPE: ResponseProductionRecipeListItemDTO = {
  ...MYS_WITHOUT_RECIPE, item_id: TOB_ID, sku: "TOB-10", name: "TOBACCO 10ML", status: "ACTIVE",
  calculation: CALCULATION,
};

function manyRecipes(count: number): ResponseProductionRecipeListItemDTO[] {
  return Array.from({ length: count }, (_, index) => ({
    ...GOR, item_id: guid(100 + index), sku: `FG-${String(index + 1).padStart(3, "0")}`, name: `PRODUK ${index + 1}`,
  }));
}

/** Serves the list the way the API does: by recipe_state, status, the offset page, and the take. */
function serve(rows: { recipes?: ResponseProductionRecipeListItemDTO[]; missing?: ResponseProductionRecipeListItemDTO[] }) {
  return (params: { recipe_state?: string; status?: string; page?: number; take?: number }) => {
    const source = params.recipe_state === "without_recipe" ? (rows.missing ?? []) : (rows.recipes ?? []);
    const matching = source.filter((row) => !params.status || row.status === params.status);
    const page = params.page ?? 1;
    const take = params.take ?? 50;
    return Promise.resolve({
      items: matching.slice((page - 1) * take, page * take),
      total: matching.length,
      page,
      take,
      query: params,
    });
  };
}

function renderList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Provider store={createStore()}>
        <RecipeList />
      </Provider>
    </QueryClientProvider>,
  );
}

/** The pagination footer paragraph; its text is split across spans, so match the whole paragraph. */
function counter(text: string) {
  return screen.findByText((_, element) => element?.tagName === "P" && element.textContent === text);
}

function bodyRows() {
  return document.querySelectorAll("tbody tr");
}

/** The table row of one FG item, found through its SKU pill. */
function rowOf(sku: string): HTMLElement {
  const row = screen.getByText(sku).closest("tr");
  if (!row) throw new Error(`No table row for ${sku}`);
  return row;
}

beforeEach(() => {
  state.search = {};
  state.permissions = [READ, WRITE];
  service.list.mockImplementation(serve({ recipes: [GOR], missing: [] }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AC16 BR13 the two tabs load at route entry and show their own FG items", () => {
  it("loads both lists when the page opens", async () => {
    service.list.mockImplementation(serve({ recipes: [GOR], missing: [MYS_WITHOUT_RECIPE] }));

    renderList();

    expect(await screen.findByText("GOR-30")).toBeTruthy();
    expect(service.list).toHaveBeenCalledWith(expect.objectContaining({ recipe_state: "with_recipe" }));
    expect(service.list).toHaveBeenCalledWith(expect.objectContaining({ recipe_state: "without_recipe" }));
  });

  it("shows the FG item with a recipe in the first tab, not the FG item without one", async () => {
    service.list.mockImplementation(serve({ recipes: [GOR], missing: [MYS_WITHOUT_RECIPE] }));

    renderList();

    expect(await screen.findByText("GOR-30")).toBeTruthy();
    expect(screen.queryByText("MYS-50")).toBeNull();
  });

  it("shows the FG item without a recipe when the URL opens the second tab", async () => {
    state.search = { tab: "missing" };
    service.list.mockImplementation(serve({ recipes: [GOR], missing: [MYS_WITHOUT_RECIPE] }));

    renderList();

    expect(await screen.findByText("MYS-50")).toBeTruthy();
    expect(screen.queryByText("GOR-30")).toBeNull();
  });
});

describe("AC18 BR13 infinite scroll: 50 rows per batch, Muat lagi, no page in the URL", () => {
  it("adds 50 rows per press until the total is loaded, then hides the button", async () => {
    service.list.mockImplementation(serve({ recipes: manyRecipes(120), missing: [] }));

    renderList();

    expect(await counter("Menampilkan 50 dari 120")).toBeTruthy();
    expect(bodyRows()).toHaveLength(50);

    fireEvent.click(screen.getByRole("button", { name: "Muat lagi" }));
    expect(await counter("Menampilkan 100 dari 120")).toBeTruthy();
    expect(bodyRows()).toHaveLength(100);

    fireEvent.click(screen.getByRole("button", { name: "Muat lagi" }));
    expect(await counter("Menampilkan 120 dari 120")).toBeTruthy();
    expect(bodyRows()).toHaveLength(120);
    expect(screen.queryByRole("button", { name: "Muat lagi" })).toBeNull();
  });

  it("requests pages 1, 2, and 3 of 50 and never writes the page into the URL", async () => {
    service.list.mockImplementation(serve({ recipes: manyRecipes(120), missing: [] }));

    renderList();
    await counter("Menampilkan 50 dari 120");
    fireEvent.click(screen.getByRole("button", { name: "Muat lagi" }));
    await counter("Menampilkan 100 dari 120");
    fireEvent.click(screen.getByRole("button", { name: "Muat lagi" }));
    await counter("Menampilkan 120 dari 120");

    const pages = service.list.mock.calls
      .map(([params]) => params as { recipe_state: string; page: number; take: number })
      .filter((params) => params.recipe_state === "with_recipe")
      .map((params) => [params.page, params.take]);
    expect(pages).toEqual([[1, 50], [2, 50], [3, 50]]);
    expect(state.navigate).not.toHaveBeenCalled();
  });
});

describe("AC20 BR14 an expanded row lists the lines in saved order, with their unit (AC10)", () => {
  it("shows FO-AAA before BTL-30 and the unit ML of FO-AAA", async () => {
    renderList();

    fireEvent.click(await screen.findByRole("button", { name: /2 bahan/ }));
    const lines = screen.getByRole("table", { name: "Bahan resep GOR-30" });
    const text = lines.textContent ?? "";

    expect(text.indexOf("FO-AAA")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("FO-AAA")).toBeLessThan(text.indexOf("BTL-30"));
    expect(within(lines).getByText("ML")).toBeTruthy();
  });
});

describe("AC86 BR43 an expanded row shows the unit of a line and its value in the item unit", () => {
  it("shows 1 PCS KTP and = 0,001437 KG for a line with another unit", async () => {
    const unitLine = {
      component_item_id: FO_ID, component_sku: "KA-0.6MM", component_name: "KERTAS ABSORB 0.6MM", component_unit: "KG",
      component_type: "RM" as const, quantity: 1, use_size_calc: false, valid: true, invalid_reason: null,
      unit_id: 4, unit: "PCS KTP", quantity_in_item_unit: "0.001437",
    };
    service.list.mockImplementation(serve({ recipes: [{ ...GOR, lines: [unitLine], line_count: 1 }], missing: [] }));
    renderList();

    fireEvent.click(await screen.findByRole("button", { name: /1 bahan/ }));
    const lines = screen.getByRole("table", { name: "Bahan resep GOR-30" });

    expect(within(lines).getByText("1 PCS KTP")).toBeTruthy();
    expect(within(lines).getByText("= 0,001437 KG")).toBeTruthy();
  });
});

describe("AC44 BR5 the status filter lists a discontinued FG item without a recipe", () => {
  it("sends the Discontinue status and shows only the matching FG item", async () => {
    state.search = { tab: "missing", missing_status: "DISCONTINUE" };
    service.list.mockImplementation(serve({ recipes: [], missing: [MYS_WITHOUT_RECIPE, TOB_WITHOUT_RECIPE] }));

    renderList();

    expect(await screen.findByText("MYS-50")).toBeTruthy();
    expect(screen.queryByText("TOB-10")).toBeNull();
    expect(service.list).toHaveBeenCalledWith(expect.objectContaining({ recipe_state: "without_recipe", status: "DISCONTINUE" }));
  });
});

describe("AC49 BR28 the Sales cell shows the four history months in order", () => {
  it("shows 7/26 120, 8/26 90, 9/26 100, and 10/26 110 for GOR-30", async () => {
    renderList();

    const pills = await screen.findAllByText(/^\d{1,2}\/26 \d+$/);

    expect(pills.map((pill) => pill.textContent)).toEqual(["7/26 120", "8/26 90", "9/26 100", "10/26 110"]);
  });
});

describe("AC51 BR28 the BOM columns of an expanded line", () => {
  it("shows the quantity with × ukuran FG and two Belum tersedia pills per line", async () => {
    renderList();

    fireEvent.click(await screen.findByRole("button", { name: /2 bahan/ }));
    const lines = screen.getByRole("table", { name: "Bahan resep GOR-30" });

    expect(within(lines).getByText("0,9 ML")).toBeTruthy();
    expect(within(lines).getByText("× ukuran FG")).toBeTruthy();
    // Needs Buy and Safety Stock × BOM, for each of the two lines.
    expect(within(lines).getAllByText("Belum tersedia")).toHaveLength(4);
  });
});

describe("AC52 BR28 Forecast and Safety Stock show one label per column", () => {
  it("shows one Belum tersedia pill in each of the two columns of the row", async () => {
    renderList();

    await screen.findByText("GOR-30");
    expect(within(rowOf("GOR-30")).getAllByText("Belum tersedia")).toHaveLength(2);
  });
});

describe("AC53 BR28 a discontinued FG item shows the ineligible label in its calculated cells", () => {
  it("shows FG tidak memenuhi syarat in the three BOM columns", async () => {
    service.list.mockImplementation(serve({ recipes: [MYS_WITH_RECIPE], missing: [] }));

    renderList();

    await screen.findByText("MYS-50");
    expect(within(rowOf("MYS-50")).getAllByText("FG tidak memenuhi syarat")).toHaveLength(3);
  });
});

describe("Actions by permission (FS01, UX only)", () => {
  it("hides Import CSV without the write key", async () => {
    state.permissions = [READ];

    renderList();

    expect(await screen.findByText("GOR-30")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Import CSV" })).toBeNull();
  });

  it("shows Import CSV with the write key", async () => {
    renderList();

    expect(await screen.findByRole("button", { name: "Import CSV" })).toBeTruthy();
  });
});

describe("Empty and error states (DS-G06, FU04, L331)", () => {
  it("explains a recipe list without any recipe", async () => {
    service.list.mockImplementation(serve({ recipes: [], missing: [] }));

    renderList();

    expect(await screen.findByText("Belum ada resep")).toBeTruthy();
    expect(screen.getByText("Buat resep dari tab Belum Ada Resep atau import CSV.")).toBeTruthy();
  });

  it("explains the second tab when every FG item has a recipe", async () => {
    state.search = { tab: "missing" };
    service.list.mockImplementation(serve({ recipes: [GOR], missing: [] }));

    renderList();

    expect(await screen.findByText("Semua produk sudah punya resep")).toBeTruthy();
  });

  it("offers a reset when a filter hides every recipe", async () => {
    state.search = { recipes_status: "DISCONTINUE" };
    service.list.mockImplementation(serve({ recipes: [GOR], missing: [] }));

    renderList();

    expect(await screen.findByText("Resep tidak ditemukan")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Atur Ulang" })).toBeTruthy();
  });

  it("shows a load failure with its retry", async () => {
    service.list.mockImplementation(() => Promise.reject(new Error("network")));

    renderList();

    expect(await screen.findByText("Resep tidak dapat dimuat")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Muat Ulang Daftar" }).length).toBeGreaterThan(0);
  });
});

describe("Row menu opens the sheet and the delete confirm (ui.md, List, row actions; DS-G04)", () => {
  it("opens the sheet from Ubah Resep, then the delete confirm from Hapus Resep on the tab with recipes", async () => {
    service.detail.mockResolvedValue({
      item_id: GOR_ID, sku: "GOR-30", name: "GORGEOUS TUBEROSE 30ML", unit: "PCS", status: "ACTIVE", description: "Parfum",
      line_count: 2, lines: [LINE_FO, LINE_BTL], updated_by: "Mikael", updated_at: new Date("2026-11-20T03:00:00.000Z"), version: 3,
    });
    renderList();

    await screen.findByText("GOR-30");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Pilih aksi GOR-30" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ubah Resep" }));

    expect(await screen.findByRole("dialog", { name: "Resep — GORGEOUS TUBEROSE 30ML" })).toBeTruthy();
    expect(service.detail).toHaveBeenCalledWith(GOR_ID);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.pointerDown(screen.getByRole("button", { name: "Pilih aksi GOR-30" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus Resep" }));

    expect(await screen.findByText("Hapus resep GOR-30?")).toBeTruthy();
    expect(service.destroy).not.toHaveBeenCalled();
  });

  it("opens an empty sheet from Buat Resep on the tab Belum Ada Resep", async () => {
    state.search = { tab: "missing" };
    service.list.mockImplementation(serve({ recipes: [], missing: [MYS_WITHOUT_RECIPE] }));
    renderList();

    await screen.findByText("MYS-50");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Pilih aksi MYS-50" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Buat Resep" }));

    const sheet = await screen.findByRole("dialog", { name: "Resep — MYSTIC 50ML" });
    expect(within(sheet).getByText("Buat Resep", { selector: "p" })).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: "Buat" })).toBeTruthy();
  });
});
