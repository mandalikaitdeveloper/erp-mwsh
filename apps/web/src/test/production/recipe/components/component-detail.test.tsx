/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import type { ResponseProductionRecipeComponentDTO } from "@erp/shared/production/recipe/recipe.schema";
import { ComponentDetail } from "@/features/production/recipe/components/component-detail";

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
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

// The page reads the period from the URL and links back to the list; the router is not needed here.
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => state.search,
  useNavigate: () => vi.fn(),
  Link: ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => (
    <a href={to} className={className}>{children}</a>
  ),
}));
vi.mock("@/features/production/recipe/recipe.service", () => service);

const ITEM_ID = "00000000-0000-4000-8000-000000000004";
const GOR_ID = "00000000-0000-4000-8000-000000000001";
const MYS_ID = "00000000-0000-4000-8000-000000000002";

const PERIOD = { start_month: 11, start_year: 2026, horizon: 4 };
const UNAVAILABLE = { available: false as const, value: null };

function history(values: [number, number, number, number]) {
  return [7, 8, 9, 10].map((month, index) => ({
    month,
    year: 2026,
    amount: { available: true as const, value: values[index] },
  }));
}

function component(overrides: Partial<ResponseProductionRecipeComponentDTO> = {}): ResponseProductionRecipeComponentDTO {
  return {
    component: { item_id: ITEM_ID, sku: "FO-AAA", name: "FRAGRANCE OIL AAA", unit: "ML", type: "RM", category: "Fragrance" },
    period: { ...PERIOD },
    stock: UNAVAILABLE,
    total_requirement: UNAVAILABLE,
    stock_gap: UNAVAILABLE,
    affected_fg_count: 2,
    allocations: [
      {
        item_id: GOR_ID, sku: "GOR-30", name: "GORGEOUS TUBEROSE 30ML",
        history: history([120, 90, 100, 110]), monthly: UNAVAILABLE, safety_stock: UNAVAILABLE,
      },
      {
        item_id: MYS_ID, sku: "MYS-50", name: "MYSTIQUE 50ML",
        history: history([0, 0, 0, 0]), monthly: UNAVAILABLE, safety_stock: UNAVAILABLE,
      },
    ],
    totals: { history: history([120, 90, 100, 110]), monthly: UNAVAILABLE, safety_stock: UNAVAILABLE },
    commercial_access: false,
    ...overrides,
  };
}

const WITH_COMMERCIAL = component({
  commercial_access: true,
  commercial: {
    supplier_name: "PT Kaca Jaya", source: "LOCAL", price: 2500.5, currency: "IDR", category: "Bahan Kimia",
  },
});

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const store = createStore();
  return render(
    <QueryClientProvider client={qc}>
      <Provider store={store}>
        <ComponentDetail itemId={ITEM_ID} />
      </Provider>
    </QueryClientProvider>,
  );
}

function rowOf(sku: string): HTMLElement {
  const row = screen.getByText(sku).closest("tr");
  if (!row) throw new Error(`No table row for ${sku}`);
  return row;
}

beforeEach(() => {
  state.search = { start_month: PERIOD.start_month, start_year: PERIOD.start_year, horizon: PERIOD.horizon };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("component detail: info strip and FG allocation (AC62, BR28)", () => {
  it("shows the info strip that stock, requirement, and gap are not available yet", async () => {
    service.componentDetail.mockResolvedValueOnce(component());

    renderPage();

    expect(await screen.findByText("Stok, kebutuhan, dan stock gap belum tersedia.")).toBeTruthy();
  });

  it("lists the FG items that use the component with their four history months", async () => {
    service.componentDetail.mockResolvedValueOnce(component());

    renderPage();

    await screen.findByText("GOR-30");
    const gor = within(rowOf("GOR-30"));
    expect(gor.getByText("GORGEOUS TUBEROSE 30ML")).toBeTruthy();
    expect(gor.getByText("120")).toBeTruthy();
    expect(gor.getByText("90")).toBeTruthy();
    expect(gor.getByText("100")).toBeTruthy();
    expect(gor.getByText("110")).toBeTruthy();
    expect(within(rowOf("MYS-50")).getByText("MYSTIQUE 50ML")).toBeTruthy();
  });

  it("shows one Belum tersedia pill per allocation row for forecast and safety stock", async () => {
    service.componentDetail.mockResolvedValueOnce(component());

    renderPage();

    await screen.findByText("GORGEOUS TUBEROSE 30ML");
    // Two FG rows, each with the forecast and the safety stock cell (BR28). The footer shows history only.
    expect(screen.getAllByText("Belum tersedia")).toHaveLength(4);
  });

  it("shows the component name as the heading with its SKU", async () => {
    service.componentDetail.mockResolvedValueOnce(component());

    renderPage();

    expect(await screen.findByRole("heading", { level: 1, name: "FRAGRANCE OIL AAA" })).toBeTruthy();
    expect(screen.getByText("FO-AAA")).toBeTruthy();
  });
});

describe("component detail: commercial block (AC69, BR28, BR12)", () => {
  it("hides the supplier line and the Harga beli row without commercial access", async () => {
    service.componentDetail.mockResolvedValueOnce(component());

    renderPage();

    await screen.findByText("GORGEOUS TUBEROSE 30ML");
    expect(screen.queryByText("Harga beli")).toBeNull();
    expect(screen.queryByText(/PT Kaca Jaya/)).toBeNull();
    expect(screen.queryByText(/Bahan Kimia/)).toBeNull();
    // The history still shows for a user without the commercial keys.
    expect(within(rowOf("GOR-30")).getByText("120")).toBeTruthy();
  });

  it("shows the supplier, the price with its currency, and the category with commercial access", async () => {
    service.componentDetail.mockResolvedValueOnce(WITH_COMMERCIAL);

    renderPage();

    expect(await screen.findByText("Harga beli")).toBeTruthy();
    expect(screen.getByText("Rp2.500,50")).toBeTruthy();
    // BR28: the supplier and the category sit in the "<kategori> · <supplier>" line under the heading.
    expect(screen.getByText("Bahan Kimia · PT Kaca Jaya")).toBeTruthy();
  });
});

describe("component detail: states (FU04, DS-M04)", () => {
  it("shows the loading text while the calculation loads", () => {
    service.componentDetail.mockReturnValueOnce(new Promise(() => {}));

    renderPage();

    expect(screen.getByText("Memuat perhitungan material…")).toBeTruthy();
  });

  it("shows Material tidak ditemukan with a back link when the component is unknown", async () => {
    service.componentDetail.mockRejectedValueOnce(new ApiClientError(404, "Not found"));

    renderPage();

    expect(await screen.findByText("Material tidak ditemukan.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kembali ke Resep" }).getAttribute("href")).toBe("/production/recipe");
  });

  it("shows Coba lagi on a load failure and loads the calculation again", async () => {
    service.componentDetail
      .mockRejectedValueOnce(new ApiClientError(500, "Server error"))
      .mockResolvedValueOnce(component());

    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Coba lagi" }));

    expect(await screen.findByText("GORGEOUS TUBEROSE 30ML")).toBeTruthy();
    expect(service.componentDetail).toHaveBeenCalledTimes(2);
    expect(service.componentDetail.mock.calls[1]).toEqual([ITEM_ID, PERIOD]);
  });
});

describe("component detail: allocation table scroll (DS-O01, narrow width)", () => {
  it("keeps the allocation table inside a horizontal scroll container of its card", async () => {
    service.componentDetail.mockResolvedValueOnce(component());

    renderPage();

    const table = await screen.findByRole("table", { name: "Alokasi material FO-AAA" });
    const scroll = table.closest(".overflow-x-auto");
    expect(scroll).not.toBeNull();
    expect(scroll?.contains(table)).toBe(true);
  });

  it("stacks the summary and the allocation card in one column below lg, so the card cannot widen the page", async () => {
    service.componentDetail.mockResolvedValueOnce(component());

    renderPage();

    const table = await screen.findByRole("table", { name: "Alokasi material FO-AAA" });
    // jsdom has no layout. The one-column track (minmax(0, 1fr)) is the guard against a page-wide overflow.
    expect(table.closest(".grid")?.className).toContain("grid-cols-1");
  });
});
