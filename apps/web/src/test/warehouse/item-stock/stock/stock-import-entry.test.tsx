/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ResponseItemStockCardDTO,
  ResponseItemStockItemDTO,
  ResponseItemStockSummaryItemDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import type { ResponseItemStockTabDTO } from "@erp/shared/warehouse/item-stock/tab/tab.schema";
import { KartuStokScreen } from "@/features/warehouse/item-stock/card/components/card-screen";
import { validateItemStockCardSearch } from "@/features/warehouse/item-stock/card/card-state";
import { StockDaftar } from "@/features/warehouse/item-stock/stock/components/stock-daftar";
import { StockRingkasan } from "@/features/warehouse/item-stock/stock/components/stock-ringkasan";
import { validateItemStockSearch } from "@/features/warehouse/item-stock/stock/stock-state";
import { WarehouseItemStockTabSection } from "@/features/warehouse/item-stock/tab/components/tab-section";
import { PERMISSIONS } from "@/shared/permissions";

// AC85: the entry "Import Saldo Awal" sits in the menu "Lainnya" of Daftar and Ringkasan, for the write key only.
const hooks = vi.hoisted(() => ({
  useItemStockList: vi.fn(),
  useItemStockSummary: vi.fn(),
  useItemStockLocations: vi.fn(),
  useItemStockCard: vi.fn(),
  useWarehouseItemStockTab: vi.fn(),
}));
const auth = vi.hoisted(() => ({ granted: new Set<string>() }));

vi.mock("@/features/warehouse/item-stock/stock/use.stock", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useItemStockList: hooks.useItemStockList,
  useItemStockSummary: hooks.useItemStockSummary,
  useItemStockLocations: hooks.useItemStockLocations,
}));
vi.mock("@/features/warehouse/item-stock/card/use.card", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useItemStockCard: hooks.useItemStockCard,
}));
vi.mock("@/features/warehouse/item-stock/tab/use.tab", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useWarehouseItemStockTab: hooks.useWarehouseItemStockTab,
}));
// The screens render without a router, so `Link` is a plain anchor that builds the same href.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Link: (await import("../card/link-mock")).MockLink,
}));
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({
    has: (key: string) => auth.granted.has(key),
    hasAny: (keys: string[]) => keys.some((key) => auth.granted.has(key)),
    hasAll: (keys: string[]) => keys.every((key) => auth.granted.has(key)),
    isSuperAdmin: false,
  }),
}));

const { itemStockFgRead, itemStockFgWrite, itemStockRmRead, itemStockRmWrite, stockRead } = PERMISSIONS.warehouse;
const ITEM_ID = "6f9619ff-8b86-4d11-b42d-00c04fc964ff";
const GUDANG = { slug: "gfg-sby", name: "Gudang Surabaya" };

const STOCK_ROW: ResponseItemStockItemDTO = {
  item_id: ITEM_ID,
  sku: "GOR-30",
  name: "Nama GOR-30",
  balances: [{ location_slug: GUDANG.slug, good_qty: 5, hold_qty: 0, reject_qty: 0, total_qty: 5 }],
  good_qty: 5,
  hold_qty: 0,
  reject_qty: 0,
  total_qty: 5,
};
const SUMMARY_ROW: ResponseItemStockSummaryItemDTO = {
  item_id: ITEM_ID,
  sku: "GOR-30",
  name: "Nama GOR-30",
  opening_qty: 0,
  in_qty: 5,
  out_qty: 0,
  closing_qty: 5,
  available_qty: 5,
};
const CARD: ResponseItemStockCardDTO = {
  item: { id: ITEM_ID, sku: "GOR-30", name: "Nama GOR-30" },
  locations: [GUDANG],
  location: GUDANG,
  stock_condition: "GOOD",
  period_month: "2026-12",
  period_month_to: "2026-12",
  items: [],
  total: 0,
  page: 1,
  take: 25,
  summary: { opening_qty: 0, in_qty: 0, out_qty: 0, closing_qty: 0 },
};
const TAB: ResponseItemStockTabDTO = {
  warehouse: { slug: "gudang-fg", name: "Gudang FG" },
  items: [],
  total: 0,
  page: 1,
  take: 25,
  totals: { total_good: 0, total_hold: 0, total_reject: 0 },
};

const query = { isLoading: false, isError: false, isFetching: false, error: null, refetch: vi.fn() };

beforeAll(() => {
  // jsdom lacks the APIs that the Radix primitives and the table read.
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
  // The screen of AC85 is the one at 1280 px (the `xl` breakpoint). jsdom has no layout, so this is a label only.
  window.innerWidth = 1280;
});

beforeEach(() => {
  auth.granted = new Set();
  hooks.useItemStockLocations.mockReturnValue({ ...query, data: { locations: [GUDANG] } });
  hooks.useItemStockList.mockReturnValue({
    ...query,
    data: { items: [STOCK_ROW], total: 1, page: 1, take: 25, locations: [GUDANG] },
  });
  hooks.useItemStockSummary.mockReturnValue({
    ...query,
    data: { items: [SUMMARY_ROW], total: 1, page: 1, take: 25, period_month: "2026-12", period_month_to: "2026-12" },
  });
  hooks.useItemStockCard.mockReturnValue({ ...query, data: CARD });
  hooks.useWarehouseItemStockTab.mockReturnValue({ ...query, data: TAB });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

type Type = "fg" | "rm";
type Tab = "Daftar" | "Ringkasan";

function renderTab(tab: Tab, type: Type) {
  const search = validateItemStockSearch({ tab: tab === "Daftar" ? "daftar" : "ringkasan" });
  const props = { type, search, onSearchChange: vi.fn() };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      {tab === "Daftar" ? <StockDaftar {...props} /> : <StockRingkasan {...props} />}
    </QueryClientProvider>,
  );
}

function openLainnya(): HTMLElement {
  fireEvent.click(screen.getByRole("button", { name: "Lainnya" }));
  return screen.getByRole("dialog", { name: "Aksi Lainnya" });
}

describe.each<[Tab, Type, string, string]>([
  ["Daftar", "fg", itemStockFgRead, itemStockFgWrite],
  ["Ringkasan", "fg", itemStockFgRead, itemStockFgWrite],
  ["Daftar", "rm", itemStockRmRead, itemStockRmWrite],
  ["Ringkasan", "rm", itemStockRmRead, itemStockRmWrite],
])("%s of %s: the entry Import Saldo Awal (AC85)", (tab, type, readKey, writeKey) => {
  it("shows the group Kelola Data with a link to the import page for the write key", () => {
    auth.granted = new Set([readKey, writeKey]);
    renderTab(tab, type);

    // The button shows at every width, so it also shows at 1280 px.
    expect(screen.getByRole("button", { name: "Lainnya" }).className).not.toContain("xl:hidden");
    const menu = openLainnya();
    expect(within(menu).getByText("Kelola Data")).toBeTruthy();
    const link = within(menu).getByRole("link", { name: "Import Saldo Awal" });
    expect(link.getAttribute("href")).toBe(`/warehouse/item-stock/${type}/import`);
  });

  it("shows no import item for a user with only the read key", () => {
    auth.granted = new Set([readKey]);
    renderTab(tab, type);

    // The S7a behavior stays: the button shows below xl only and holds the reload.
    expect(screen.getByRole("button", { name: "Lainnya" }).className).toContain("xl:hidden");
    const menu = openLainnya();
    expect(within(menu).queryByText("Kelola Data")).toBeNull();
    expect(screen.queryByText("Import Saldo Awal")).toBeNull();
  });
});

it("shows no import item on FG for a user with only the write key of RM", () => {
  auth.granted = new Set([itemStockFgRead, itemStockRmRead, itemStockRmWrite]);
  renderTab("Daftar", "fg");

  const menu = openLainnya();
  expect(within(menu).queryByText("Kelola Data")).toBeNull();
  expect(screen.queryByText("Import Saldo Awal")).toBeNull();
});

describe("the entry is only on Daftar and Ringkasan (AC85)", () => {
  beforeEach(() => {
    auth.granted = new Set([itemStockFgRead, itemStockFgWrite, stockRead]);
  });

  /** Opens every "Lainnya" menu. It fails when the screen shows none, so the checks below never pass vacuously. */
  function openEveryLainnya(): HTMLElement[] {
    const buttons = screen.getAllByRole("button", { name: "Lainnya" });
    for (const button of buttons) fireEvent.click(button);
    return screen.getAllByRole("dialog", { name: "Aksi Lainnya" });
  }

  it("is not on the Kartu Stok page", () => {
    const search = validateItemStockCardSearch({});
    render(<KartuStokScreen type="fg" itemId={ITEM_ID} search={search} onSearchChange={vi.fn()} />);
    const menus = openEveryLainnya();
    expect(menus.length).toBeGreaterThan(0);
    expect(screen.queryByText("Import Saldo Awal")).toBeNull();
    expect(screen.queryByText("Kelola Data")).toBeNull();
  });

  it("is not on the tab Stok of Detail Gudang", () => {
    const query = { include_zero: false, page: 1, take: 25, sortBy: "sku", sortOrder: "asc" } as const;
    render(<WarehouseItemStockTabSection slug="gudang-fg" query={query} navigate={vi.fn()} />);
    const menus = openEveryLainnya();
    expect(menus.length).toBeGreaterThan(0);
    expect(screen.queryByText("Import Saldo Awal")).toBeNull();
    expect(screen.queryByText("Kelola Data")).toBeNull();
  });
});
