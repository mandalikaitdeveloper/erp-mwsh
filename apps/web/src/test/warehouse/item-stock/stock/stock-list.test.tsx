/** @vitest-environment jsdom */
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { QueryItemStockDTO, ResponseItemStockItemDTO, ResponseItemStockSummaryItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { StockListScreen } from "@/features/warehouse/item-stock/stock/components/stock-list-screen";
import {
    ItemStockRouteSearchSchema,
    applyStockSearchPatch,
    type ItemStockSearch,
} from "@/features/warehouse/item-stock/stock/stock-state";
import { itemStockQueries } from "@/features/warehouse/item-stock/stock/stock.queries";
import type { ItemStockType } from "@/features/warehouse/item-stock/stock/stock.service";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiOutcomeUnknownError } from "@/lib/api";

// The screen reads the API through the feature hooks. The fakes below answer like the API would for the filters
// and the paging the screen sends, so each test checks what the screen sends and shows.
const api = vi.hoisted(() => ({
    locations: [] as Array<{ slug: string; name: string }>,
    items: [] as ResponseItemStockItemDTO[],
    summaryItems: [] as ResponseItemStockSummaryItemDTO[],
    granted: new Set<string>(),
    // Makes the read of the Daftar fail on its next refetch (the refresh after a saved adjust).
    refreshFails: false,
    // Counts the fetches of the Daftar query, so a test sees the refetch after a saved adjust.
    listReads: 0,
}));

const hooks = vi.hoisted(() => ({
    useItemStockList: vi.fn(),
    useItemStockSummary: vi.fn(),
    useItemStockLocations: vi.fn(),
}));

// The Adjust write runs on the real outcome layer. Only its service call is replaced, so the list keeps the real slot.
const service = vi.hoisted(() => ({ adjust: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/stock/stock.service", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    adjust: service.adjust,
}));

// The Adjust panel guards the close and the navigation with the router blocker (ui.md, DS-O05). Idle in these tests.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useBlocker: () => ({ status: "idle", proceed: () => undefined, reset: () => undefined }),
}));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => api.granted.has(key),
        hasAny: (keys: string[]) => keys.some((key) => api.granted.has(key)),
        hasAll: (keys: string[]) => keys.every((key) => api.granted.has(key)),
        isSuperAdmin: false,
    }),
}));

// Only the three hooks are replaced. The table state hook stays real, so the URL patch logic runs.
vi.mock("@/features/warehouse/item-stock/stock/use.stock", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...hooks,
}));

const GOR_30 = "GOR-30";
const ABC_10 = "ABC-10";
const NEW_01 = "NEW-01";
const SBY = { slug: "gfg-sby", name: "Gudang Surabaya" };
const CBB = { slug: "gfg-cbb", name: "Gudang Cibubur" };

interface BalanceSpec { slug: string; good?: number; reject?: number }

/** One Daftar row. The totals sum the balances, as the API does. */
function stockRow(sku: string, balances: BalanceSpec[], lastBalance: { period_month: string; total: number } | null = null): ResponseItemStockItemDTO {
    const rows = balances.map((balance) => {
        const good = balance.good ?? 0;
        const reject = balance.reject ?? 0;
        return { location_slug: balance.slug, good_qty: good, hold_qty: 0, reject_qty: reject, total_qty: good + reject };
    });
    const good = rows.reduce((sum, row) => sum + row.good_qty, 0);
    const reject = rows.reduce((sum, row) => sum + row.reject_qty, 0);
    return {
        item_id: `id-${sku}`,
        sku,
        name: `Nama ${sku}`,
        balances: rows,
        good_qty: good,
        hold_qty: 0,
        reject_qty: reject,
        total_qty: good + reject,
        last_balance: lastBalance && { period_month: lastBalance.period_month, total_qty: lastBalance.total },
    };
}

/** The API answer for a Daftar query: the filters, then the page window. */
function listAnswer(query: { page?: number; take?: number; location_slug?: string; stock_condition?: string; period_month?: string }) {
    const page = query.page ?? 1;
    const take = query.take ?? 25;
    const matching = api.items
        .map((item) => {
            // With a Warehouse filter the totals are the balance of that Warehouse (AC63).
            const balances = query.location_slug ? item.balances.filter((balance) => balance.location_slug === query.location_slug) : item.balances;
            const good = balances.reduce((sum, balance) => sum + balance.good_qty, 0);
            const reject = balances.reduce((sum, balance) => sum + balance.reject_qty, 0);
            return { ...item, balances, good_qty: good, reject_qty: reject, total_qty: good + reject };
        })
        .filter((item) => {
            if (query.location_slug && item.total_qty <= 0) return false;
            if (query.stock_condition === "GOOD") return item.good_qty > 0;
            if (query.stock_condition === "REJECT") return item.reject_qty > 0;
            return true;
        });
    return {
        items: matching.slice((page - 1) * take, page * take),
        total: matching.length,
        page,
        take,
        locations: api.locations,
        period_month: query.period_month ?? "2026-11",
    };
}

function summaryAnswer(query: { page?: number; take?: number; period_month?: string; period_month_to?: string }) {
    return {
        items: api.summaryItems,
        total: api.summaryItems.length,
        page: query.page ?? 1,
        take: query.take ?? 25,
        period_month: query.period_month ?? "2026-11",
        period_month_to: query.period_month_to ?? "2026-11",
    };
}

/**
 * The fetch of the Daftar query. It counts each call and fails while `api.refreshFails` is set, so the refresh after a
 * saved adjust reports a stale read (FQ08).
 */
function readList(query: QueryItemStockDTO): Promise<ReturnType<typeof listAnswer>> {
    api.listReads += 1;
    if (api.refreshFails) return Promise.reject(new Error("Gagal memuat"));
    return Promise.resolve(listAnswer(query));
}

/** The screen with the URL held in state. Each change writes the URL the way the route does, and reports it. */
function Harness({ type, initial, onSearch }: {
    type: ItemStockType;
    initial: Record<string, unknown>;
    onSearch: (next: ItemStockSearch) => void;
}) {
    const [search, setSearch] = useState<ItemStockSearch>(() => ItemStockRouteSearchSchema.parse(initial));
    // The report buttons of the tabs use a mutation hook, so the screen needs a QueryClient (stock-report-buttons.tsx).
    const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }));
    const change = (patch: Partial<ItemStockSearch>) => {
        const next = applyStockSearchPatch(search, patch);
        onSearch(next);
        setSearch(next);
    };
    return (
        <QueryClientProvider client={client}>
            <StockListScreen type={type} search={search} onSearchChange={change} />
        </QueryClientProvider>
    );
}

function lastSearch(onSearch: ReturnType<typeof vi.fn>): ItemStockSearch {
    const calls = onSearch.mock.calls;
    const last = calls[calls.length - 1]?.[0] as ItemStockSearch | undefined;
    if (!last) throw new Error("the screen did not write the URL");
    return last;
}

/** Picks one option of a Radix Select inside the open filter dialog. */
async function pick(comboboxName: string, optionName: string) {
    const dialog = screen.getByRole("dialog");
    fireEvent.keyDown(within(dialog).getByRole("combobox", { name: comboboxName }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: optionName }));
}

function valueOf(scope: HTMLElement, label: string): string | null {
    return within(scope).getByText(label).nextElementSibling?.textContent ?? null;
}

beforeAll(() => {
    // jsdom lacks the APIs that the Radix Select and the virtual table read.
    vi.stubGlobal("ResizeObserver", class {
        observe() { /* no layout in jsdom */ }
        unobserve() { /* no layout in jsdom */ }
        disconnect() { /* no layout in jsdom */ }
    });
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.releasePointerCapture = () => undefined;
    Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(() => {
    api.locations = [SBY, CBB];
    api.items = [];
    api.summaryItems = [];
    api.granted = new Set([PERMISSIONS.warehouse.itemStockFgRead, PERMISSIONS.warehouse.itemStockFgWrite]);
    api.refreshFails = false;
    api.listReads = 0;
    hooks.useItemStockLocations.mockImplementation(() => ({ data: { locations: api.locations }, isError: false }));
    service.adjust.mockReset();
    service.adjust.mockResolvedValue({ replayed: false });
    hooks.useItemStockList.mockImplementation((type: ItemStockType, query: QueryItemStockDTO) => {
        // The real Daftar key (scope "" as in this test): the refresh after a commit refetches this cached query (FD05).
        useQuery({ ...itemStockQueries.list("", type, query), queryFn: () => readList(query) });
        return { data: listAnswer(query), isLoading: false, isError: false, isFetching: false, refetch: vi.fn() };
    });
    hooks.useItemStockSummary.mockImplementation((_type: ItemStockType, query: Parameters<typeof summaryAnswer>[0]) => ({
        data: summaryAnswer(query), isLoading: false, isError: false, isFetching: false, refetch: vi.fn(),
    }));
});

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("Daftar: one column per Warehouse and the total (AC1, AC8)", () => {
    it("shows a column per Warehouse with its balance, and the total of both", () => {
        api.items = [stockRow(GOR_30, [{ slug: SBY.slug, good: 10 }, { slug: CBB.slug, good: 4 }])];
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        expect(screen.getByText(SBY.name).textContent).toBe(SBY.name);
        expect(screen.getByText(CBB.name).textContent).toBe(CBB.name);
        const row = screen.getByRole("row", { name: new RegExp(GOR_30) });
        expect(within(row).getByTestId(`balance-${SBY.slug}`).textContent).toBe("10");
        expect(within(row).getByTestId(`balance-${CBB.slug}`).textContent).toBe("4");
        expect(within(row).getByTestId("total-qty").textContent).toBe("14");
    });

    it("marks an item with no balance this month with its last balance", () => {
        api.items = [stockRow("LAT-08", [], { period_month: "2026-10", total: 6 })];
        render(<Harness type="fg" initial={{ period_month: "2026-11" }} onSearch={vi.fn()} />);

        const row = screen.getByRole("row", { name: /LAT-08/ });
        expect(within(row).getByText("Belum SO bulan ini")).toBeTruthy();
        expect(within(row).getByText("6", { exact: true })).toBeTruthy();
    });
});

describe("Daftar and Ringkasan tabs (AC36)", () => {
    it("shows the tabs Daftar and Ringkasan, with Daftar active by default", () => {
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        expect(screen.getByRole("tab", { name: "Daftar" }).getAttribute("aria-selected")).toBe("true");
        expect(screen.getByRole("tab", { name: "Ringkasan" }).getAttribute("aria-selected")).toBe("false");
    });

    it("writes the tab to the URL when Ringkasan is chosen", () => {
        const onSearch = vi.fn();
        render(<Harness type="fg" initial={{}} onSearch={onSearch} />);

        fireEvent.mouseDown(screen.getByRole("tab", { name: "Ringkasan" }), { button: 0 });

        expect(lastSearch(onSearch).tab).toBe("ringkasan");
    });

    it("shows page 2 with the last 5 of 30 rows at 25 per page", () => {
        api.items = Array.from({ length: 30 }, (_, index) => stockRow(`ITM-${String(index + 1).padStart(3, "0")}`, [{ slug: SBY.slug, good: 1 }]));
        render(<Harness type="fg" initial={{ page: 2, take: 25 }} onSearch={vi.fn()} />);

        const skus = screen.getAllByText(/^ITM-\d{3}$/).map((node) => node.textContent);
        expect(skus).toEqual(["ITM-026", "ITM-027", "ITM-028", "ITM-029", "ITM-030"]);
    });
});

describe("Daftar: a row with no stock still shows (AC60)", () => {
    beforeEach(() => {
        api.items = [
            stockRow(GOR_30, [{ slug: SBY.slug, good: 12 }]),
            stockRow(NEW_01, []),
        ];
    });

    it("shows both live items, with 12 for GOR-30 and 0 for NEW-01", () => {
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        expect(within(screen.getByRole("row", { name: new RegExp(GOR_30) })).getByTestId("total-qty").textContent).toBe("12");
        expect(within(screen.getByRole("row", { name: new RegExp(NEW_01) })).getByTestId("total-qty").textContent).toBe("0");
    });

    it("gives NEW-01 the action Adjust Stok", () => {
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        const row = screen.getByRole("row", { name: new RegExp(NEW_01) });
        expect(within(row).getByRole("button", { name: "Adjust Stok" })).toBeTruthy();
    });
});

describe("Adjust panel from the list (AC16, AC27)", () => {
    beforeEach(() => {
        api.items = [stockRow(NEW_01, [])];
    });

    it("opens the FG Adjust panel from the row action when the user holds the FG write key", async () => {
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        const row = screen.getByRole("row", { name: new RegExp(NEW_01) });
        fireEvent.click(within(row).getByRole("button", { name: "Adjust Stok" }));
        expect(await screen.findByRole("heading", { name: "Adjust Stok FG" })).toBeTruthy();
    });

    it("shows no FG row action without the FG write key", () => {
        api.granted = new Set([PERMISSIONS.warehouse.itemStockFgRead]);
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        const row = screen.getByRole("row", { name: new RegExp(NEW_01) });
        expect(within(row).queryByRole("button", { name: "Adjust Stok" })).toBeNull();
    });

    it("opens the RM Adjust panel from the row action when the user holds the RM write key", async () => {
        api.granted = new Set([PERMISSIONS.warehouse.itemStockRmRead, PERMISSIONS.warehouse.itemStockRmWrite]);
        render(<Harness type="rm" initial={{}} onSearch={vi.fn()} />);

        const row = screen.getByRole("row", { name: new RegExp(NEW_01) });
        fireEvent.click(within(row).getByRole("button", { name: "Adjust" }));
        expect(await screen.findByRole("heading", { name: "Adjust Stok RM" })).toBeTruthy();
    });
});

describe("Adjust after a lost answer (FS10, FS12)", () => {
    const UNCERTAIN_TITLE = "Status penyimpanan belum pasti";
    // The request schema needs a UUID item id; the fixture row id is not one.
    const NEW_01_ID = "00000000-0000-4000-8000-000000000009";
    const NEW_02 = "NEW-02";

    beforeEach(() => {
        api.items = [{ ...stockRow(NEW_01, []), item_id: NEW_01_ID }];
        api.granted = new Set([PERMISSIONS.warehouse.itemStockFgRead, PERMISSIONS.warehouse.itemStockFgWrite]);
    });

    function openAdjust(sku = NEW_01) {
        const row = screen.getByRole("row", { name: new RegExp(sku) });
        fireEvent.click(within(row).getByRole("button", { name: "Adjust Stok" }));
    }

    /** Picks Gudang Surabaya, types Qty and Alasan, and clicks Simpan. */
    function fillAndSave(qty: string) {
        fireEvent.click(document.getElementById("location_slug") as HTMLElement);
        fireEvent.click(screen.getByRole("option", { name: SBY.name }));
        fireEvent.change(screen.getByLabelText(/^Qty/), { target: { value: qty } });
        fireEvent.change(screen.getByLabelText(/^Alasan/), { target: { value: "Opname" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    }

    /** Closes the panel after a lost answer: Batal, then the confirmation "Tutup". */
    async function closeUncertain() {
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tutup" }));
        expect(screen.queryByRole("heading", { name: "Adjust Stok FG" })).toBeNull();
    }

    const lostAnswer = () => new ApiOutcomeUnknownError("network", new TypeError("fetch failed"));

    it("reopens the panel with the lost answer and resends the same key and body", async () => {
        service.adjust.mockRejectedValueOnce(lostAnswer());
        service.adjust.mockResolvedValueOnce({ replayed: false });
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        openAdjust();
        fillAndSave("2");
        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeTruthy();
        await closeUncertain();

        openAdjust();
        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(service.adjust).toHaveBeenCalledTimes(2));
        expect(service.adjust.mock.calls[1]).toEqual(["fg", service.adjust.mock.calls[0][1], expect.any(Function)]);
    });

    it("clears the lost answer after the resend succeeds, so the next open sends a new key", async () => {
        service.adjust.mockRejectedValueOnce(lostAnswer());
        service.adjust.mockResolvedValueOnce({ replayed: true });
        service.adjust.mockResolvedValueOnce({ replayed: false });
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        openAdjust();
        fillAndSave("2");
        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeTruthy();
        await closeUncertain();

        openAdjust();
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(screen.queryByRole("heading", { name: "Adjust Stok FG" })).toBeNull());

        openAdjust();
        fillAndSave("2");
        await waitFor(() => expect(service.adjust).toHaveBeenCalledTimes(3));
        expect(service.adjust.mock.calls[2][1].idempotency_key).not.toBe(service.adjust.mock.calls[0][1].idempotency_key);
    });

    it("shows the uncertain row as a notice on the list after the panel closes, so the save is not forgotten", async () => {
        service.adjust.mockRejectedValueOnce(lostAnswer());
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        openAdjust();
        fillAndSave("2");
        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeTruthy();
        await closeUncertain();
        expect(screen.getByText(`Adjust ${NEW_01} belum dipastikan. Buka Adjust item itu untuk memastikan.`)).toBeTruthy();
    });

    it("keeps another row's Adjust read-only while the lost answer of a row is open", async () => {
        const NEW_02_ID = "00000000-0000-4000-8000-00000000000a";
        api.items = [{ ...stockRow(NEW_01, []), item_id: NEW_01_ID }, { ...stockRow(NEW_02, []), item_id: NEW_02_ID }];
        service.adjust.mockRejectedValueOnce(lostAnswer());
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        openAdjust();
        fillAndSave("2");
        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeTruthy();
        await closeUncertain();

        openAdjust(NEW_02);
        expect(await screen.findByRole("heading", { name: "Adjust Stok FG" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.getByText(`Adjust ${NEW_01} belum dipastikan. Buka Adjust item itu untuk memastikan lebih dulu.`)).toBeTruthy();
    });

    it("a saved adjust whose refresh fails keeps the saved stock, shows the stale warning, and no error toast", async () => {
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        api.refreshFails = true;
        const readsBeforeSave = api.listReads;

        openAdjust();
        fillAndSave("2");
        expect(await screen.findByText("Stok FG item tersimpan. Data terbaru gagal dimuat.")).toBeTruthy();
        // The stale warning comes from the Daftar query itself: the commit refetched it, and that fetch failed.
        expect(api.listReads).toBeGreaterThan(readsBeforeSave);
        expect(screen.queryByRole("heading", { name: "Adjust Stok FG" })).toBeNull();
        expect(screen.queryByText(UNCERTAIN_TITLE)).toBeNull();
    });

    it("Muat Ulang reads the Daftar again and clears the stale warning once the read is fresh", async () => {
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        api.refreshFails = true;
        openAdjust();
        fillAndSave("2");
        expect(await screen.findByText("Stok FG item tersimpan. Data terbaru gagal dimuat.")).toBeTruthy();

        api.refreshFails = false;
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        await waitFor(() => expect(screen.queryByText("Stok FG item tersimpan. Data terbaru gagal dimuat.")).toBeNull());
    });
});

describe("Ringkasan: the month cell (AC62)", () => {
    it("shows Fisik 11, Tersedia 8, Good 8, and Reject 3 for RM FO-AAA in 2026-11", () => {
        api.summaryItems = [{
            item_id: "id-FO-AAA",
            sku: "FO-AAA",
            name: "Nama FO-AAA",
            months: [{ period_month: "2026-11", total_qty: 11, available_qty: 8, good_qty: 8, hold_qty: 0, reject_qty: 3 }],
        }];
        render(<Harness type="rm" initial={{ tab: "ringkasan", period_month: "2026-11", period_month_to: "2026-11" }} onSearch={vi.fn()} />);

        const row = screen.getByRole("row", { name: /FO-AAA/ });
        expect(valueOf(row, "Fisik")).toBe("11");
        expect(valueOf(row, "Tersedia")).toBe("8");
        expect(valueOf(row, "Good")).toBe("8");
        expect(valueOf(row, "Reject")).toBe("3");
    });
});

describe("Filter dialog (AC63)", () => {
    beforeEach(() => {
        api.items = [
            stockRow(GOR_30, [{ slug: SBY.slug, good: 10 }, { slug: CBB.slug, good: 4 }]),
            stockRow(ABC_10, [{ slug: CBB.slug, reject: 2 }]),
        ];
    });

    it("Lokasi gfg-sby and Terapkan put location_slug in the URL and show only GOR-30 with 10", async () => {
        const onSearch = vi.fn();
        render(<Harness type="fg" initial={{}} onSearch={onSearch} />);

        fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
        await pick("Lokasi", SBY.name);
        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

        expect(lastSearch(onSearch)).toMatchObject({ location_slug: SBY.slug, page: 1 });
        expect(screen.getByRole("row", { name: new RegExp(GOR_30) })).toBeTruthy();
        expect(screen.queryByRole("row", { name: new RegExp(ABC_10) })).toBeNull();
        expect(within(screen.getByRole("row", { name: new RegExp(GOR_30) })).getByTestId("total-qty").textContent).toBe("10");
    });

    it("Kondisi REJECT alone puts stock_condition in the URL with no location_slug and shows only ABC-10", async () => {
        const onSearch = vi.fn();
        render(<Harness type="fg" initial={{}} onSearch={onSearch} />);

        fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
        await pick("Kondisi", "REJECT");
        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

        const next = lastSearch(onSearch);
        expect(next.stock_condition).toBe("REJECT");
        expect(next).not.toHaveProperty("location_slug");
        expect(screen.getByRole("row", { name: new RegExp(ABC_10) })).toBeTruthy();
        expect(screen.queryByRole("row", { name: new RegExp(GOR_30) })).toBeNull();
    });

    it("Reset Semua removes both keys, returns to page 1, and shows every row again", async () => {
        const onSearch = vi.fn();
        render(<Harness type="fg" initial={{ location_slug: SBY.slug, stock_condition: "REJECT", page: 2 }} onSearch={onSearch} />);
        expect(screen.queryByRole("row", { name: new RegExp(GOR_30) })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
        fireEvent.click(screen.getByRole("button", { name: "Reset Semua" }));

        const next = lastSearch(onSearch);
        expect(next).not.toHaveProperty("location_slug");
        expect(next).not.toHaveProperty("stock_condition");
        expect(next.page).toBe(1);
        expect(screen.getByRole("row", { name: new RegExp(GOR_30) })).toBeTruthy();
        expect(screen.getByRole("row", { name: new RegExp(ABC_10) })).toBeTruthy();
    });
});

describe("Empty state: one text per case (DS-G06, ui.md → States)", () => {
    it("shows the filtered text alone on Daftar when the search finds nothing", () => {
        api.items = [];
        render(<Harness type="fg" initial={{ search: "zzz" }} onSearch={vi.fn()} />);

        expect(screen.queryAllByText("Tidak ada item yang cocok. Ubah pencarian atau filter.")).toHaveLength(1);
        expect(screen.queryByText("Tidak ada data ditemukan.")).toBeNull();
    });

    it("shows the no-item text alone on Daftar when the type has no item", () => {
        api.items = [];
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        expect(screen.queryAllByText("Belum ada item FG.")).toHaveLength(1);
        expect(screen.queryByText("Tidak ada data ditemukan.")).toBeNull();
    });

    it("shows the filtered text alone on Ringkasan when the search finds nothing", () => {
        api.summaryItems = [];
        render(<Harness type="fg" initial={{ tab: "ringkasan", search: "zzz" }} onSearch={vi.fn()} />);

        expect(screen.queryAllByText("Tidak ada item yang cocok. Ubah pencarian atau filter.")).toHaveLength(1);
        expect(screen.queryByText("Tidak ada data ditemukan.")).toBeNull();
    });

    it("shows the load error without any empty text on Daftar", () => {
        hooks.useItemStockList.mockImplementation(() => ({
            data: undefined, isLoading: false, isError: true, error: new Error("gagal"), isFetching: false, refetch: vi.fn(),
        }));
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        expect(screen.queryByText("Stok gagal dimuat. Coba lagi.")).not.toBeNull();
        expect(screen.queryByText("Tidak ada data ditemukan.")).toBeNull();
        expect(screen.queryByText("Belum ada item FG.")).toBeNull();
    });
});

describe("Ringkasan: the range limit at the picker (DS-M02, ui.md → Messages)", () => {
    // The clock is pinned: the month pickers cap at the current month (Asia/Jakarta).
    const RANGE = { tab: "ringkasan", period_month: "2025-01", period_month_to: "2025-03" };
    const LIMIT = "Rentang bulan maksimal 12 bulan.";

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-06-15T03:00:00Z"));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("refuses an end month that makes the range longer than 12 months, at the Sampai picker", () => {
        const onSearch = vi.fn();
        render(<Harness type="fg" initial={RANGE} onSearch={onSearch} />);

        fireEvent.click(screen.getByRole("button", { name: "Maret 2025" }));
        fireEvent.click(screen.getByRole("button", { name: "Tahun berikutnya" }));
        fireEvent.click(screen.getByRole("button", { name: "Feb" }));

        expect(onSearch).not.toHaveBeenCalled();
        expect(within(screen.getByText("Sampai").parentElement as HTMLElement).getByText(LIMIT)).toBeTruthy();
        // The last valid range stays on the screen.
        expect(screen.getByRole("button", { name: "Maret 2025" })).toBeTruthy();
    });

    it("refuses a start month that makes the range longer than 12 months, at the Dari picker", () => {
        const onSearch = vi.fn();
        render(<Harness type="fg" initial={RANGE} onSearch={onSearch} />);

        fireEvent.click(screen.getByRole("button", { name: "Januari 2025" }));
        fireEvent.click(screen.getByRole("button", { name: "Tahun sebelumnya" }));
        fireEvent.click(screen.getByRole("button", { name: "Jan" }));

        expect(onSearch).not.toHaveBeenCalled();
        expect(within(screen.getByText("Dari").parentElement as HTMLElement).getByText(LIMIT)).toBeTruthy();
    });

    it("accepts an end month that makes exactly 12 months and clears no message", () => {
        const onSearch = vi.fn();
        render(<Harness type="fg" initial={RANGE} onSearch={onSearch} />);

        fireEvent.click(screen.getByRole("button", { name: "Maret 2025" }));
        fireEvent.click(screen.getByRole("button", { name: "Des" }));

        expect(lastSearch(onSearch)).toMatchObject({ period_month: "2025-01", period_month_to: "2025-12" });
        expect(screen.queryByText(LIMIT)).toBeNull();
    });
});
