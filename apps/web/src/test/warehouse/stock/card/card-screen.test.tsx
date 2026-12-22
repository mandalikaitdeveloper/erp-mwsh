/** @vitest-environment jsdom */
import { useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { QueryItemStockCardDTO, ResponseItemStockCardDTO } from "@erp/shared/warehouse/stock/stock/stock.schema";
import { ApiClientError } from "@/lib/api";
import { KartuStokScreen } from "@/features/warehouse/stock/card/components/card-screen";
import { validateItemStockCardSearch, type ItemStockCardSearch } from "@/features/warehouse/stock/card/card-state";
import type { ItemStockCardType } from "@/features/warehouse/stock/card/card.service";

// The screen reads the Kartu Stok through `useItemStockCard`. The fake below answers like the API: it filters by the
// Warehouse, the condition, and the range, computes Saldo awal and the running balance, and pages the movements.
const hooks = vi.hoisted(() => ({ useItemStockCard: vi.fn(), refetch: vi.fn() }));
vi.mock("@/features/warehouse/stock/card/use.card", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useItemStockCard: hooks.useItemStockCard,
}));
// The page renders without a router, so `Link` is a plain anchor that builds the same href (the factory loads the stand-in lazily).
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    Link: (await import("./link-mock")).MockLink,
}));

const ITEM_ID = "6f9619ff-8b86-4d11-b42d-00c04fc964ff";
const SBY = { slug: "gfg-sby", name: "Gudang Surabaya" };
const CBB = { slug: "gfg-cbb", name: "Gudang Cibubur" };
const PRD = { slug: "grm-prd", name: "Gudang Produksi" };

const api = vi.hoisted(() => ({
    item: { id: "", sku: "", name: "" },
    // The Warehouses with a balance row of the item, by name.
    locations: [] as Array<{ slug: string; name: string }>,
    // The balance before the first movement, and the signed movements (IN positive, OUT negative), per Warehouse.
    base: {} as Record<string, number>,
    moves: {} as Record<string, Array<{ at: string; qty: number; reason?: string; actor?: string }>>,
}));

/** The first and the last instant of a `YYYY-MM` range, as ISO strings that compare in UTC. */
function rangeBounds(from: string, to: string): { start: string; end: string } {
    const [year, month] = to.split("-").map(Number);
    const next = new Date(Date.UTC(year ?? 0, month ?? 1, 1)).toISOString();
    return { start: `${from}-01T00:00:00.000Z`, end: next };
}

function cardAnswer(itemId: string, query: QueryItemStockCardDTO): ResponseItemStockCardDTO {
    if (itemId !== api.item.id) {
        throw new ApiClientError(404, "Item tidak ditemukan", { success: false, code: "STOCK_ITEM_NOT_FOUND", message: "Item tidak ditemukan" });
    }
    const common = { item: api.item, locations: api.locations, stock_condition: query.stock_condition, period_month: query.period_month, period_month_to: query.period_month_to };
    if (query.location_slug && !api.locations.some((location) => location.slug === query.location_slug)) {
        throw new ApiClientError(404, "Gudang tidak ditemukan", { success: false, code: "STOCK_LOCATION_NOT_FOUND", message: "Gudang tidak ditemukan" });
    }
    const location = query.location_slug ? api.locations.find((item) => item.slug === query.location_slug) : api.locations[0];
    if (!location) {
        return { ...common, location: null, items: [], total: 0, page: query.page, take: query.take, summary: { opening_qty: 0, in_qty: 0, out_qty: 0, closing_qty: 0 } };
    }
    const { start, end } = rangeBounds(query.period_month, query.period_month_to);
    const all = api.moves[location.slug] ?? [];
    const opening = (api.base[location.slug] ?? 0) + all.filter((move) => move.at < start).reduce((sum, move) => sum + move.qty, 0);
    const inRange = all.filter((move) => move.at >= start && move.at < end);
    let running = opening;
    const rows = inRange.map((move, index) => {
        running += move.qty;
        return {
            id: index + 1,
            created_at: new Date(move.at),
            movement_type: move.qty >= 0 ? ("IN" as const) : ("OUT" as const),
            reason: move.reason ?? "Penyesuaian stok",
            actor: move.actor ?? "gudang@contoh.id",
            in_qty: Math.max(move.qty, 0),
            out_qty: Math.max(-move.qty, 0),
            balance_qty: running,
        };
    });
    const inQty = rows.reduce((sum, row) => sum + row.in_qty, 0);
    const outQty = rows.reduce((sum, row) => sum + row.out_qty, 0);
    return {
        ...common,
        location,
        items: rows.slice((query.page - 1) * query.take, query.page * query.take),
        total: rows.length,
        page: query.page,
        take: query.take,
        summary: { opening_qty: opening, in_qty: inQty, out_qty: outQty, closing_qty: opening + inQty - outQty },
    };
}

function readResult(itemId: string, query: QueryItemStockCardDTO) {
    try {
        return { data: cardAnswer(itemId, query), isLoading: false, isError: false, error: null, isFetching: false, refetch: hooks.refetch };
    } catch (error) {
        return { data: undefined, isLoading: false, isError: true, error, isFetching: false, refetch: hooks.refetch };
    }
}

/** The screen with the URL held in state. Each change writes the URL as the route does, and reports it. */
function Harness({ type = "fg", itemId = ITEM_ID, initial, onSearch }: {
    type?: ItemStockCardType;
    itemId?: string;
    initial: Record<string, unknown>;
    onSearch?: (next: ItemStockCardSearch) => void;
}) {
    const [search, setSearch] = useState<ItemStockCardSearch>(() => validateItemStockCardSearch(initial));
    return (
        <KartuStokScreen
            type={type}
            itemId={itemId}
            search={search}
            onSearchChange={(next) => {
                onSearch?.(next);
                setSearch(next);
            }}
        />
    );
}

function lastSearch(onSearch: ReturnType<typeof vi.fn>): ItemStockCardSearch {
    const last = onSearch.mock.calls.at(-1)?.[0] as ItemStockCardSearch | undefined;
    if (!last) throw new Error("the screen did not write the URL");
    return last;
}

/** The query that the screen asked for in its last read. */
function lastQuery(): QueryItemStockCardDTO {
    const call = hooks.useItemStockCard.mock.calls.at(-1);
    if (!call) throw new Error("the screen did not read the Kartu Stok");
    return call[2] as QueryItemStockCardDTO;
}

async function pick(comboboxName: string, optionName: string) {
    fireEvent.keyDown(screen.getByRole("combobox", { name: comboboxName }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: optionName }));
}

/** The body rows of the movement table, oldest first: the row of each running balance cell. */
function movementRows(): HTMLElement[] {
    return screen.getAllByTestId("card-balance").map((cell) => {
        const row = cell.closest("tr");
        if (!row) throw new Error("a balance cell has no table row");
        return row;
    });
}

const SUMMARY = (opening: number | string, masuk: number | string, keluar: number | string, akhir: number | string) =>
    `Saldo awal ${opening} · Masuk ${masuk} · Keluar ${keluar} · Saldo akhir ${akhir}`;

beforeAll(() => {
    // jsdom lacks the APIs that the Radix Select and the table read.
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
    // The clock is pinned: the default range is the current month (Asia/Jakarta).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T03:00:00Z"));
    api.item = { id: ITEM_ID, sku: "FO-AAA", name: "Fragrance Oil AAA" };
    api.locations = [PRD];
    api.base = { [PRD.slug]: 10 };
    api.moves = {
        [PRD.slug]: [
            { at: "2026-11-20T03:00:00Z", qty: -4, reason: "Pemakaian produksi", actor: "gudang@contoh.id" },
            { at: "2026-12-01T05:30:00Z", qty: 6, reason: "Penerimaan transfer", actor: "admin@contoh.id" },
        ],
    };
    hooks.useItemStockCard.mockImplementation((_type: ItemStockCardType, itemId: string, query: QueryItemStockCardDTO) => readResult(itemId, query));
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
});

describe("Kartu Stok: the movements of one key (AC19, BR16)", () => {
    const AC19_URL = { location_slug: PRD.slug, stock_condition: "GOOD", period_month: "2026-11", period_month_to: "2026-12" };

    it("shows Saldo awal 10, then Keluar 4 with Saldo 6 on 2026-11-20, then Masuk 6 with Saldo 12 on 2026-12-01 (AC19)", () => {
        render(<Harness initial={AC19_URL} />);

        expect(screen.getByTestId("card-summary").textContent).toBe(SUMMARY(10, 6, 4, 12));
        const rows = movementRows();
        expect(rows).toHaveLength(2);
        expect(within(rows[0]!).getByText(/20 Nov 2026/)).toBeTruthy();
        expect(within(rows[0]!).getByTestId("card-out").textContent).toBe("4");
        expect(within(rows[0]!).getByTestId("card-in").textContent).toBe("—");
        expect(within(rows[0]!).getByTestId("card-balance").textContent).toBe("6");
        expect(within(rows[1]!).getByText(/01 Des 2026/)).toBeTruthy();
        expect(within(rows[1]!).getByTestId("card-in").textContent).toBe("6");
        expect(within(rows[1]!).getByTestId("card-out").textContent).toBe("—");
        expect(within(rows[1]!).getByTestId("card-balance").textContent).toBe("12");
    });

    it("shows the posting time in Asia/Jakarta, the type, the reason, and the actor of each row", () => {
        render(<Harness initial={AC19_URL} />);

        const [first, second] = movementRows();
        expect(within(first!).getByText("20 Nov 2026, 10.00 WIB")).toBeTruthy();
        expect(within(first!).getByText("Keluar")).toBeTruthy();
        expect(within(first!).getByText("Pemakaian produksi")).toBeTruthy();
        expect(within(first!).getByText("gudang@contoh.id")).toBeTruthy();
        expect(within(second!).getByText("01 Des 2026, 12.30 WIB")).toBeTruthy();
        expect(within(second!).getByText("Masuk")).toBeTruthy();
        expect(within(second!).getByText("admin@contoh.id")).toBeTruthy();
    });

    it("has the columns Waktu, Jenis, Keterangan, Oleh, Masuk, Keluar, and Saldo, with no selection and no action column", () => {
        render(<Harness initial={AC19_URL} />);

        const headers = screen.getAllByRole("columnheader").map((header) => header.textContent?.trim());
        expect(headers).toEqual(["Waktu", "Jenis", "Keterangan", "Oleh", "Masuk", "Keluar", "Saldo"]);
        expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    });

    it("titles the page Kartu Stok with the SKU and the name under it, and links back to the FG list", () => {
        render(<Harness initial={AC19_URL} />);

        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Kartu Stok");
        expect(screen.getByText("FO-AAA · Fragrance Oil AAA")).toBeTruthy();
        const back = screen.getByRole("link", { name: "Kembali ke Stok Finish Goods" });
        // The typed link names the defaults of the list search, so the href carries them after the path.
        expect(back.getAttribute("href")).toMatch(/^\/warehouse\/stock\/fg(\?|$)/);
    });

    it("links back to the RM list on the RM page", () => {
        render(<Harness type="rm" initial={AC19_URL} />);

        expect(screen.getByRole("link", { name: "Kembali ke Stok Raw Material" }).getAttribute("href")).toMatch(/^\/warehouse\/stock\/rm(\?|$)/);
    });

    it("asks the API for the type, the item, both months, the first page, and 25 rows", () => {
        render(<Harness initial={AC19_URL} />);

        expect(hooks.useItemStockCard.mock.calls.at(-1)?.slice(0, 2)).toEqual(["fg", ITEM_ID]);
        expect(lastQuery()).toEqual({ location_slug: PRD.slug, stock_condition: "GOOD", period_month: "2026-11", period_month_to: "2026-12", page: 1, take: 25 });
    });

    it("uses the current month for both months when the URL has no range (BR17)", () => {
        render(<Harness initial={{}} />);

        expect(lastQuery()).toMatchObject({ period_month: "2026-12", period_month_to: "2026-12", stock_condition: "GOOD" });
        expect(screen.getByRole("button", { name: /Des 2026 - Des 2026/i })).toBeTruthy();
    });

    it("shows FG quantities whole and RM quantities with up to two decimals", () => {
        api.item = { id: ITEM_ID, sku: "RM-001", name: "Alkohol" };
        api.base = { [PRD.slug]: 10.5 };
        api.moves = { [PRD.slug]: [{ at: "2026-12-02T03:00:00Z", qty: 1.256 }] };
        render(<Harness type="rm" initial={{ location_slug: PRD.slug }} />);

        expect(screen.getByTestId("card-summary").textContent).toBe(SUMMARY("10,5", "1,26", 0, "11,76"));
        expect(screen.getByTestId("card-in").textContent).toBe("1,26");
        expect(screen.getByTestId("card-balance").textContent).toBe("11,76");
    });
});

describe("Kartu Stok: the empty states (AC20, DS-G06)", () => {
    it("shows Saldo awal 0 and the empty text when the item has no movement at the Warehouse (AC20)", () => {
        api.base = { [PRD.slug]: 0 };
        api.moves = {};
        render(<Harness initial={{ location_slug: PRD.slug }} />);

        expect(screen.getByTestId("card-summary").textContent).toBe(SUMMARY(0, 0, 0, 0));
        expect(screen.getByText("Belum ada mutasi pada rentang ini.")).toBeTruthy();
        expect(screen.queryAllByRole("columnheader")).toHaveLength(0);
    });

    it("keeps Saldo awal and Saldo akhir in the summary when the range has no movement but the Warehouse has a balance", () => {
        render(<Harness initial={{ location_slug: PRD.slug, period_month: "2026-10", period_month_to: "2026-10" }} />);

        expect(screen.getByTestId("card-summary").textContent).toBe(SUMMARY(10, 0, 0, 10));
        expect(screen.getByText("Belum ada mutasi pada rentang ini.")).toBeTruthy();
    });

    it("shows the no-stock text and no table or summary when the item has no balance row at any Warehouse", () => {
        api.locations = [];
        render(<Harness initial={{}} />);

        expect(screen.getByText("Item ini belum punya stok di gudang mana pun.")).toBeTruthy();
        expect(screen.queryByTestId("card-summary")).toBeNull();
        expect(screen.queryAllByRole("columnheader")).toHaveLength(0);
        expect(screen.queryByText("Belum ada mutasi pada rentang ini.")).toBeNull();
    });
});

describe("Kartu Stok: the pager (AC21, BR17)", () => {
    beforeEach(() => {
        api.base = { [PRD.slug]: 0 };
        api.moves = {
            [PRD.slug]: Array.from({ length: 30 }, (_, index) => ({
                at: `2026-12-${String(index + 1).padStart(2, "0")}T03:00:00Z`,
                qty: 1,
                reason: `Mutasi ${String(index + 1).padStart(2, "0")}`,
            })),
        };
    });

    it("shows Saldo awal and the 25 oldest movements on page 1", () => {
        render(<Harness initial={{ location_slug: PRD.slug }} />);

        expect(screen.getByTestId("card-summary").textContent).toBe(SUMMARY(0, 30, 0, 30));
        const balances = screen.getAllByTestId("card-balance").map((node) => node.textContent);
        expect(balances).toHaveLength(25);
        expect(balances[0]).toBe("1");
        expect(balances[24]).toBe("25");
    });

    it("shows Saldo awal and the last 5 movements on page 2, with the running balance 26 to 30", () => {
        render(<Harness initial={{ location_slug: PRD.slug, page: 2 }} />);

        expect(screen.getByTestId("card-summary").textContent).toBe(SUMMARY(0, 30, 0, 30));
        expect(screen.getAllByTestId("card-balance").map((node) => node.textContent)).toEqual(["26", "27", "28", "29", "30"]);
    });

    it("offers the page sizes 10, 25, 50, and 100 only; the API caps take at 100 (AC10, BR6)", () => {
        render(<Harness initial={{ location_slug: PRD.slug }} />);

        const trigger = screen.getByText("Baris").parentElement?.querySelector("button[role='combobox']");
        if (!trigger) throw new Error("the page size select is missing");
        fireEvent.keyDown(trigger, { key: "ArrowDown" });

        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["10", "25", "50", "100"]);
    });

    it("writes page 2 to the URL when the next page is chosen, and keeps the other keys", () => {
        const onSearch = vi.fn();
        render(<Harness initial={{ location_slug: PRD.slug }} onSearch={onSearch} />);

        fireEvent.click(screen.getByRole("button", { name: "Halaman berikutnya" }));

        expect(lastSearch(onSearch)).toMatchObject({ location_slug: PRD.slug, page: 2, stock_condition: "GOOD" });
        expect(screen.getAllByTestId("card-balance")).toHaveLength(5);
    });
});

describe("Kartu Stok: the range at the picker (AC21, DS-M02)", () => {
    const LIMIT = "Rentang bulan maksimal 12 bulan.";
    const openPicker = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
    /** The year chevrons of the picker have no label: they sit on both sides of the year text. */
    const clickYear = (year: string, side: "previousElementSibling" | "nextElementSibling") =>
        fireEvent.click(screen.getByText(year)[side] as HTMLElement);

    it("refuses a range of 13 months with the field message of the picker and writes nothing", () => {
        const onSearch = vi.fn();
        render(<Harness initial={{ location_slug: PRD.slug, period_month: "2025-12", period_month_to: "2025-12" }} onSearch={onSearch} />);

        // Des 2025 to Des 2026 is 13 months.
        openPicker(/Des 2025 - Des 2025/i);
        clickYear("2025", "nextElementSibling");
        fireEvent.click(screen.getByRole("button", { name: "Des" }));

        expect(onSearch).not.toHaveBeenCalled();
        expect(screen.getByRole("alert").textContent).toBe(LIMIT);
    });

    it("writes a valid range with page 1", () => {
        const onSearch = vi.fn();
        render(<Harness initial={{ location_slug: PRD.slug, page: 2, period_month: "2026-01", period_month_to: "2026-03" }} onSearch={onSearch} />);

        openPicker(/Jan 2026 - Mar 2026/i);
        fireEvent.click(screen.getByRole("button", { name: "Des" }));

        expect(lastSearch(onSearch)).toMatchObject({ period_month: "2026-01", period_month_to: "2026-12", page: 1 });
        expect(screen.queryByRole("alert")).toBeNull();
    });
});

describe("Kartu Stok: the Warehouse and the condition (AC22, BR18)", () => {
    beforeEach(() => {
        api.item = { id: ITEM_ID, sku: "GOR-30", name: "GORGEOUS 30ML" };
        api.locations = [CBB, SBY];
        api.base = { [CBB.slug]: 3, [SBY.slug]: 9 };
        api.moves = { [CBB.slug]: [{ at: "2026-12-03T03:00:00Z", qty: 2 }], [SBY.slug]: [] };
    });

    it("lists the Warehouses with a balance row by name, and shows the Warehouse that the server chose", () => {
        render(<Harness initial={{}} />);

        const select = screen.getByRole("combobox", { name: "Gudang" });
        expect(select.textContent).toContain(CBB.name);
        fireEvent.keyDown(select, { key: "ArrowDown" });
        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([CBB.name, SBY.name]);
    });

    it("loads gfg-cbb when it is chosen and writes it to the URL with page 1 (AC22)", async () => {
        const onSearch = vi.fn();
        render(<Harness initial={{ location_slug: SBY.slug, page: 3 }} onSearch={onSearch} />);

        await pick("Gudang", CBB.name);

        expect(lastSearch(onSearch)).toMatchObject({ location_slug: "gfg-cbb", page: 1 });
        expect(lastQuery()).toMatchObject({ location_slug: "gfg-cbb" });
        expect(screen.getByTestId("card-summary").textContent).toBe(SUMMARY(3, 2, 0, 5));
    });

    it("offers GOOD, REJECT, Return, and HOLD, opens with GOOD, and writes REJECT with page 1", async () => {
        const onSearch = vi.fn();
        render(<Harness initial={{ page: 2 }} onSearch={onSearch} />);

        expect(screen.getByRole("combobox", { name: "Kondisi" }).textContent).toContain("GOOD");
        fireEvent.keyDown(screen.getByRole("combobox", { name: "Kondisi" }), { key: "ArrowDown" });
        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["GOOD", "REJECT", "Return", "HOLD"]);
        fireEvent.click(screen.getByRole("option", { name: "REJECT" }));

        expect(lastSearch(onSearch)).toMatchObject({ stock_condition: "REJECT", page: 1 });
    });

    it("offers HOLD although the URL does not hold it, and writes HOLD with page 1", () => {
        const onSearch = vi.fn();
        render(<Harness initial={{ page: 2 }} onSearch={onSearch} />);

        fireEvent.keyDown(screen.getByRole("combobox", { name: "Kondisi" }), { key: "ArrowDown" });
        fireEvent.click(screen.getByRole("option", { name: "HOLD" }));

        expect(lastSearch(onSearch)).toMatchObject({ stock_condition: "HOLD", page: 1 });
    });

    it("offers the same four conditions when the URL holds HOLD", () => {
        render(<Harness initial={{ stock_condition: "HOLD" }} />);

        fireEvent.keyDown(screen.getByRole("combobox", { name: "Kondisi" }), { key: "ArrowDown" });
        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["GOOD", "REJECT", "Return", "HOLD"]);
    });

    it("keeps the filter controls in one labelled group", () => {
        render(<Harness initial={{}} />);

        const group = screen.getByRole("group", { name: "Filter Kartu Stok" });
        expect(within(group).getByRole("combobox", { name: "Gudang" })).toBeTruthy();
        expect(within(group).getByRole("combobox", { name: "Kondisi" })).toBeTruthy();
        expect(within(group).getByRole("button", { name: /Des 2026 - Des 2026/i })).toBeTruthy();
    });
});

describe("Kartu Stok: the 404 states (AC22, ui.md → States)", () => {
    beforeEach(() => {
        api.item = { id: ITEM_ID, sku: "GOR-30", name: "GORGEOUS 30ML" };
        api.locations = [CBB, SBY];
        api.base = {};
        api.moves = {};
    });

    it("shows Item tidak ditemukan with the link back and no filter or table when the item answers 404", () => {
        render(<Harness itemId="6f9619ff-8b86-4d11-b42d-000000000000" initial={{}} />);

        expect(screen.getByText("Item tidak ditemukan.")).toBeTruthy();
        expect(screen.getByRole("link", { name: "Kembali ke Stok Finish Goods" }).getAttribute("href")).toMatch(/^\/warehouse\/stock\/fg(\?|$)/);
        expect(screen.queryByRole("combobox", { name: "Gudang" })).toBeNull();
        expect(screen.queryAllByRole("columnheader")).toHaveLength(0);
    });

    it("shows Gudang tidak ditemukan with the Warehouse choice when the Warehouse has no balance row of the item (AC22)", async () => {
        const onSearch = vi.fn();
        render(<Harness initial={{ location_slug: PRD.slug }} onSearch={onSearch} />);

        expect(screen.getByText("Gudang tidak ditemukan.")).toBeTruthy();
        expect(screen.queryAllByRole("columnheader")).toHaveLength(0);
        fireEvent.keyDown(screen.getByRole("combobox", { name: "Gudang" }), { key: "ArrowDown" });
        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([CBB.name, SBY.name]);
        fireEvent.click(screen.getByRole("option", { name: SBY.name }));

        expect(lastSearch(onSearch)).toMatchObject({ location_slug: SBY.slug, page: 1 });
    });

    it("reads the Warehouse choice without the refused Warehouse", () => {
        render(<Harness initial={{ location_slug: PRD.slug }} />);

        const withoutLocation = hooks.useItemStockCard.mock.calls.map((call) => call[2] as QueryItemStockCardDTO).filter((query) => query.location_slug === undefined);
        expect(withoutLocation.length).toBeGreaterThan(0);
        expect(withoutLocation[0]).toMatchObject({ stock_condition: "GOOD", period_month: "2026-12", period_month_to: "2026-12", page: 1 });
    });
});

describe("Kartu Stok: the load error and the loading state (FU04, DS-M04)", () => {
    it("shows the Alert with Coba Lagi, and no empty text, when the load fails", () => {
        hooks.useItemStockCard.mockImplementation(() => ({
            data: undefined, isLoading: false, isError: true, error: new ApiClientError(500, "Error"), isFetching: false, refetch: hooks.refetch,
        }));
        render(<Harness initial={{}} />);

        expect(screen.getByText("Kartu stok gagal dimuat. Coba lagi.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(hooks.refetch).toHaveBeenCalledTimes(1);
        expect(screen.queryByText("Belum ada mutasi pada rentang ini.")).toBeNull();
        expect(screen.queryByText("Item tidak ditemukan.")).toBeNull();
    });

    it("keeps the header and the filters while the table loads, with a skeleton for the summary and the table", () => {
        hooks.useItemStockCard.mockImplementation(() => ({
            data: undefined, isLoading: true, isError: false, error: null, isFetching: true, refetch: hooks.refetch,
        }));
        render(<Harness initial={{}} />);

        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Kartu Stok");
        expect(screen.getByRole("status", { name: "Memuat ringkasan saldo" })).toBeTruthy();
        expect(screen.getByRole("group", { name: "Filter Kartu Stok" })).toBeTruthy();
        expect(screen.queryByTestId("card-summary")).toBeNull();
        expect(screen.queryByText("Belum ada mutasi pada rentang ini.")).toBeNull();
    });
});
