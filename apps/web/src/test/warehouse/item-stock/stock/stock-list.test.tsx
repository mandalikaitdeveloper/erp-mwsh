/** @vitest-environment jsdom */
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { getDefaultStore } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ResponseItemStockConditionSchema } from "@erp/shared/warehouse/item-stock/condition/condition.schema";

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

const rejectService = vi.hoisted(() => ({ create: vi.fn(), upload: vi.fn(), navigate: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/condition/condition.service", async (original) => ({
    ...(await original<object>()),
    create: rejectService.create,
    upload: rejectService.upload,
}));

// The Adjust write runs on the real outcome layer. Only its service call is replaced, so the list keeps the real slot.
const service = vi.hoisted(() => ({ adjust: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/stock/stock.service", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    adjust: service.adjust,
}));

// The Adjust panel guards the close and the navigation with the router blocker (ui.md, DS-O05). Idle in these tests.
// The SKU link is the router Link. The screen renders without a router here, so `Link` is a plain anchor with the same href.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useNavigate: () => rejectService.navigate,
    useBlocker: () => ({ status: "idle", proceed: () => undefined, reset: () => undefined }),
    Link: (await import("../card/link-mock")).MockLink,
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
function stockRow(sku: string, balances: BalanceSpec[]): ResponseItemStockItemDTO {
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
    };
}

/** The API answer for a Daftar query: the filters, then the page window. */
function listAnswer(query: { page?: number; take?: number; location_slug?: string; stock_condition?: string }) {
    const page = query.page ?? 1;
    const take = query.take ?? 25;
    const matching = api.items
        .map((item) => {
            // With a Warehouse filter the totals are the balance of that Warehouse (AC63).
            const balances = query.location_slug ? item.balances.filter((balance) => balance.location_slug === query.location_slug) : item.balances;
            const good = balances.reduce((sum, balance) => sum + balance.good_qty, 0);
            const reject = balances.reduce((sum, balance) => sum + balance.reject_qty, 0);
            return { ...item, balances, good_qty: good, reject_qty: reject, total_qty: good + reject + (item.return_qty ?? 0) };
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
    getDefaultStore().set(errorAtom, { message: "" });
    getDefaultStore().set(notificationAtom, { title: "", message: "" });
    api.locations = [SBY, CBB];
    api.items = [];
    api.summaryItems = [];
    api.granted = new Set([PERMISSIONS.warehouse.itemStockFgRead, PERMISSIONS.warehouse.itemStockFgWrite]);
    api.refreshFails = false;
    api.listReads = 0;
    hooks.useItemStockLocations.mockImplementation(() => ({ data: { locations: api.locations }, isError: false }));
    rejectService.create.mockReset();
    rejectService.upload.mockReset();
    rejectService.navigate.mockReset();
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
    getDefaultStore().set(errorAtom, { message: "" });
    getDefaultStore().set(notificationAtom, { title: "", message: "" });
    vi.clearAllMocks();
    vi.useRealTimers();
});

describe("Dokumen menu (S7e)", () => {
    const READ = PERMISSIONS.warehouse.itemStockFgRead;
    const KEYS = PERMISSIONS.warehouse;
    async function openMenu() {
        fireEvent.keyDown(screen.getByRole("button", { name: "Dokumen" }), { key: "Enter" });
        return (await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim());
    }
    it("lists every document for a user with every key, and links to its list", async () => {
        api.granted = new Set([READ, KEYS.itemStockFgReject, KEYS.itemStockFgOutletReturn, KEYS.itemStockFgDispose]);
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        expect(await openMenu()).toEqual(["Riwayat Kondisi", "Retur Outlet", "Pemusnahan"]);
        expect(screen.getByRole("menuitem", { name: "Riwayat Kondisi" }).getAttribute("href")).toMatch(/^\/warehouse\/item-stock\/fg\/condition(\?|$)/);
        expect(screen.getByRole("menuitem", { name: "Retur Outlet" }).getAttribute("href")).toMatch(/^\/warehouse\/item-stock\/fg\/outlet-return(\?|$)/);
        expect(screen.getByRole("menuitem", { name: "Pemusnahan" }).getAttribute("href")).toMatch(/^\/warehouse\/item-stock\/fg\/disposal\?page=1&take=25/);
    });
    it.each([
        ["the reject key", [KEYS.itemStockFgReject], ["Riwayat Kondisi"]],
        ["the return key", [KEYS.itemStockFgReturn], ["Riwayat Kondisi"]],
        ["the outlet return key", [KEYS.itemStockFgOutletReturn], ["Retur Outlet"]],
        ["the dispose key", [KEYS.itemStockFgDispose], ["Pemusnahan"]],
        ["the approve key", [KEYS.itemStockFgApproveDispose], ["Pemusnahan"]],
    ])("shows only the items of %s", async (_name, keys, expected) => {
        api.granted = new Set([READ, ...keys]);
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        expect(await openMenu()).toEqual(expected);
    });
    it("hides the button with the reversal key alone, and without the FG read key", () => {
        api.granted = new Set([READ, KEYS.itemStockFgReverseReject]);
        const view = render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Dokumen" })).toBeNull();
        api.granted = new Set([KEYS.itemStockFgReject, KEYS.itemStockFgOutletReturn, KEYS.itemStockFgDispose]);
        view.rerender(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Dokumen" })).toBeNull();
        expect(screen.queryByRole("link", { name: "Riwayat Reject" })).toBeNull();
    });
    it("has no Dokumen button on the RM screen", () => {
        api.granted = new Set([PERMISSIONS.warehouse.itemStockRmRead]);
        render(<Harness type="rm" initial={{}} onSearch={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Dokumen" })).toBeNull();
    });
});

describe("Row action Ubah Kondisi (S7e)", () => {
    const KEYS = PERMISSIONS.warehouse;
    it("offers Adjust Stok and Ubah Kondisi for the return key, and no Reject Stok", async () => {
        api.granted = new Set([KEYS.itemStockFgRead, KEYS.itemStockFgWrite, KEYS.itemStockFgReturn]);
        api.items = [stockRow(GOR_30, [{ slug: SBY.slug, good: 7 }])];
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        fireEvent.keyDown(screen.getByRole("button", { name: "Pilih aksi" }), { key: "Enter" });
        expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim())).toEqual(["Adjust Stok", "Ubah Kondisi"]);
    });
    it("shows a direct Ubah Kondisi button with the return key alone", () => {
        api.granted = new Set([KEYS.itemStockFgRead, KEYS.itemStockFgReturn]);
        api.items = [stockRow(GOR_30, [{ slug: SBY.slug, good: 7 }])];
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Pilih aksi" })).toBeNull();
        expect(screen.getByRole("button", { name: "Ubah Kondisi" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Reject Stok" })).toBeNull();
    });
    it("opens the panel with Perpindahan from the row action", async () => {
        api.granted = new Set([KEYS.itemStockFgRead, KEYS.itemStockFgReturn]);
        api.items = [stockRow(GOR_30, [{ slug: SBY.slug, good: 7 }])];
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        fireEvent.click(screen.getByRole("button", { name: "Ubah Kondisi" }));
        expect(await screen.findByText("Ubah Kondisi FG")).toBeTruthy();
        expect(screen.getByRole("combobox", { name: /Perpindahan/ }).textContent).toContain("Good → Return");
    });
});

describe("Gudang Reject and Gudang Return columns (AC142)", () => {
    // GOR-30: Good 7 (Dipesan 4, Tersedia 3), Reject 4 (Dipesan 3), Return 1 (Dipesan 0), Total 12.
    const aco = (): ResponseItemStockItemDTO => ({
        ...stockRow(GOR_30, [{ slug: SBY.slug, good: 7, reject: 4 }]),
        good_reserved_qty: 4, good_available_qty: 3, good_shortage_qty: 0,
        return_qty: 1, reject_reserved_qty: 3, return_reserved_qty: 0, total_qty: 12,
    });
    it("shows the two groups with Saldo and Dipesan after Good", () => {
        api.items = [aco()];
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        const groups = screen.getAllByRole("columnheader").map((header) => header.textContent?.trim());
        expect(groups).toEqual(expect.arrayContaining(["Good", "Gudang Reject", "Gudang Return"]));
        expect(groups.indexOf("Gudang Reject")).toBeGreaterThan(groups.indexOf("Good"));
        expect(groups.indexOf("Gudang Return")).toBeGreaterThan(groups.indexOf("Gudang Reject"));
        expect(groups).not.toContain("Reject");
        const row = within(screen.getByRole("row", { name: /GOR-30/ }));
        // After SKU, Nama, and the two Warehouse columns: Good (Saldo, Dipesan, Tersedia), Reject (Saldo, Dipesan), Return (Saldo, Dipesan).
        const cells = row.getAllByRole("cell").map((cell) => cell.textContent);
        expect(cells.slice(4, 11)).toEqual(["7", "4", "3", "4", "3", "1", "0"]);
        expect(row.getByTestId("total-qty").textContent).toBe("12");
    });
    it("shows 0 when the optional Return fields are missing", () => {
        api.items = [stockRow(GOR_30, [{ slug: SBY.slug, good: 7, reject: 4 }])];
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        const cells = within(screen.getByRole("row", { name: /GOR-30/ })).getAllByRole("cell").map((cell) => cell.textContent);
        expect(cells.slice(8, 11)).toEqual(["0", "0", "0"]);
        expect(cells[7]).toBe("4");
    });
    it("offers Return in the filter Kondisi", async () => {
        api.items = [aco()];
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
        fireEvent.keyDown(within(screen.getByRole("dialog")).getByRole("combobox", { name: "Kondisi" }), { key: "ArrowDown" });
        expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual(["Semua Kondisi", "GOOD", "REJECT", "RETURN"]);
    });
});

describe("Condition save with attachment", () => {
    it.each([[[]], [[PERMISSIONS.warehouse.itemStockFgReverseReject]]])("hides row actions without write or reject permission: %s", (permissions) => {
        api.granted = new Set(permissions);
        api.items = [stockRow(GOR_30, [{ slug: SBY.slug, good: 10 }])];
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        expect(screen.queryByRole("button", { name: /Pilih aksi|Ubah Kondisi|Adjust Stok/ })).toBeNull();
    });
    it("opens Adjust Stok from the menu and focuses its first field", async () => {
        api.granted.add(PERMISSIONS.warehouse.itemStockFgReject);
        api.items = [stockRow(GOR_30, [{ slug: SBY.slug, good: 10 }])];
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        fireEvent.keyDown(screen.getByRole("button", { name: "Pilih aksi" }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("menuitem", { name: "Adjust Stok" }));
        await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/Qty/)));
    });

    it("does not navigate or update notifications after unmount during upload", async () => {
        vi.setSystemTime(new Date("2026-12-02T05:00:00Z"));
        api.granted.add(PERMISSIONS.warehouse.itemStockFgReject);
        api.items = [stockRow(GOR_30, [{ slug: SBY.slug, good: 10 }])];
        rejectService.create.mockResolvedValue(ResponseItemStockConditionSchema.parse({ document: {
            slug: "reject-1", document_number: "IRJ-202612-00001", status: "POSTED", operation: "RECLASSIFY", version: 1,
            from_condition: "GOOD", to_condition: "REJECT",
            item: { id: "item-1", sku: "SKU", name: "Item" }, location: SBY, occurred_on: "2026-12-02", posted_at: "2026-12-02T05:00:00Z", qty: 2, reason: "Rusak", notes: null, created_by: "Operator", balances: [{ condition: "GOOD", before: 10, after: 8 }, { condition: "REJECT", before: 0, after: 2 }], reversal_of: null, reversed_by: null, attachments: [],
        }, replayed: false }));
        let finish: () => void = () => undefined;
        rejectService.upload.mockImplementation(() => new Promise((resolve) => { finish = () => resolve({}); }));
        const view = render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        fireEvent.keyDown(screen.getByRole("button", { name: "Pilih aksi" }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("menuitem", { name: "Ubah Kondisi" }));
        fireEvent.click(await screen.findByRole("combobox", { name: /Lokasi/ }));
        fireEvent.click(await screen.findByRole("option", { name: SBY.name }));
        fireEvent.change(screen.getByLabelText(/Jumlah/), { target: { value: "2" } });
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
        fireEvent.change(screen.getByLabelText("Lampiran"), { target: { files: [new File(["pdf"], "file.pdf", { type: "application/pdf" })] } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(rejectService.upload).toHaveBeenCalledOnce());
        view.unmount();
        await act(async () => finish());
        expect(rejectService.navigate).not.toHaveBeenCalled();
        expect(getDefaultStore().get(notificationAtom).message).toBe("");
        expect(getDefaultStore().get(errorAtom).message).toBe("");
    });

    it.each(["file", "no file", "failure", "429"])("saves with %s and opens the document with one toast", async (scenario) => {
        vi.setSystemTime(new Date("2026-12-02T05:00:00Z"));
        api.granted.add(PERMISSIONS.warehouse.itemStockFgReject);
        api.items = [stockRow(GOR_30, [{ slug: SBY.slug, good: 10 }])];
        rejectService.create.mockResolvedValue(ResponseItemStockConditionSchema.parse({
            document: {
                slug: "reject-1", document_number: "IRJ-202612-00001", status: "POSTED", operation: "RECLASSIFY",
                version: 1, from_condition: "GOOD", to_condition: "REJECT", item: { id: "item-1", sku: "SKU", name: "Item" }, location: SBY,
                occurred_on: "2026-12-02", posted_at: "2026-12-02T05:00:00Z", qty: 2, reason: "Rusak",
                notes: null, created_by: "Operator", balances: [{ condition: "GOOD", before: 10, after: 8 }, { condition: "REJECT", before: 0, after: 2 }],
                reversal_of: null, reversed_by: null, attachments: [],
            }, replayed: false,
        }));
        if (scenario === "failure") rejectService.upload.mockRejectedValue(new Error("Upload failed"));
        else if (scenario === "429") rejectService.upload.mockRejectedValue(new ApiClientError(429, "rate"));
        else rejectService.upload.mockResolvedValue({});
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        fireEvent.keyDown(screen.getByRole("button", { name: "Pilih aksi" }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("menuitem", { name: "Ubah Kondisi" }));
        await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/Jumlah/)));
        fireEvent.click(screen.getByRole("combobox", { name: /Lokasi/ }));
        fireEvent.click(await screen.findByRole("option", { name: SBY.name }));
        fireEvent.change(screen.getByLabelText(/Jumlah/), { target: { value: "2" } });
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
        const file = new File(["pdf"], `${"a".repeat(120)}.pdf`, { type: "application/pdf" });
        if (scenario !== "no file") fireEvent.change(screen.getByLabelText("Lampiran"), { target: { files: [file] } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(rejectService.navigate).toHaveBeenCalledWith({ to: "/warehouse/item-stock/fg/condition/$slug", params: { slug: "reject-1" } }));
        if (scenario === "no file") expect(rejectService.upload).not.toHaveBeenCalled();
        else {
            expect(rejectService.upload).toHaveBeenCalledOnce();
            expect(rejectService.upload.mock.calls[0][1]).toMatchObject({ file, title: file.name.slice(0, 120) });
        }
        expect(getDefaultStore().get(notificationAtom).message).toBe(scenario === "file" || scenario === "no file" ? "Kondisi stok diubah" : "");
        expect(getDefaultStore().get(errorAtom).message).toBe(scenario === "failure" ? "Kondisi stok diubah, tetapi lampiran gagal diunggah." : scenario === "429" ? "Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi." : "");
    });
});

describe("Condition after a lost answer", () => {
    it("keeps the uncertain notice above the tabs after closing", async () => {
        vi.setSystemTime(new Date("2026-12-02T05:00:00Z"));
        api.granted.add(PERMISSIONS.warehouse.itemStockFgReject);
        api.items = [stockRow(GOR_30, [{ slug: SBY.slug, good: 10 }])];
        rejectService.create.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("fetch failed")));
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        fireEvent.keyDown(screen.getByRole("button", { name: "Pilih aksi" }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("menuitem", { name: "Ubah Kondisi" }));
        fireEvent.click(await screen.findByRole("combobox", { name: /Lokasi/ }));
        fireEvent.click(await screen.findByRole("option", { name: SBY.name }));
        fireEvent.change(screen.getByLabelText(/Jumlah/), { target: { value: "2" } });
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await screen.findByText("Status penyimpanan belum pasti");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tutup" }));
        const notice = await screen.findByText(`Ubah Kondisi ${GOR_30} belum dipastikan. Periksa Riwayat Kondisi untuk memastikan.`);
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(notice.compareDocumentPosition(screen.getByRole("tablist")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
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

});

describe("Daftar: the live balance with no month (AC6, BR5)", () => {
    it("shows 15 for FO-AAA at grm-prd with no month picker and no 'Belum SO bulan ini' text (AC6)", () => {
        api.locations = [{ slug: "grm-prd", name: "Gudang Produksi" }];
        api.items = [stockRow("FO-AAA", [{ slug: "grm-prd", good: 15 }])];
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        const row = screen.getByRole("row", { name: /FO-AAA/ });
        expect(within(row).getByTestId("balance-grm-prd").textContent).toBe("15");
        expect(within(row).getByTestId("total-qty").textContent).toBe("15");
        expect(screen.queryByText(/Belum SO bulan ini/)).toBeNull();
        expect(screen.queryByText(/Saldo terakhir/)).toBeNull();
        // The old month picker was a button named by the month. The filter row has only the search box and the Filter button.
        expect(within(screen.getByRole("group", { name: "Cari dan Filter Stok" })).getAllByRole("button").map((button) => button.textContent?.trim())).toEqual(["Filter"]);
    });

    it("links the SKU to the Kartu Stok of the item by its id, not its SKU (AC19)", () => {
        api.items = [{ ...stockRow(GOR_30, [{ slug: SBY.slug, good: 1 }]), item_id: "6f9619ff-8b86-4d11-b42d-00c04fc964ff" }];
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        expect(screen.getByRole("link", { name: GOR_30 }).getAttribute("href"))
            .toBe("/warehouse/item-stock/fg/6f9619ff-8b86-4d11-b42d-00c04fc964ff/kartu-stok");
    });

    it("links the SKU of the RM screen to the RM Kartu Stok", () => {
        api.granted = new Set([PERMISSIONS.warehouse.itemStockRmRead]);
        api.items = [stockRow(GOR_30, [{ slug: SBY.slug, good: 1 }])];
        render(<Harness type="rm" initial={{}} onSearch={vi.fn()} />);

        expect(screen.getByRole("link", { name: GOR_30 }).getAttribute("href")).toBe(`/warehouse/item-stock/rm/id-${GOR_30}/kartu-stok`);
    });
});

describe("Screen title and filter row (AC23, AC24, BR20, BR21)", () => {
    it("titles the FG screen Stok Finish Goods (AC23)", () => {
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Stok Finish Goods");
    });

    it("titles the RM screen Stok Raw Material (AC23)", () => {
        api.granted = new Set([PERMISSIONS.warehouse.itemStockRmRead]);
        render(<Harness type="rm" initial={{}} onSearch={vi.fn()} />);

        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Stok Raw Material");
    });

    it("keeps the search box with its placeholder and the Filter button in the Daftar row, both inside one wrapping row (AC24)", () => {
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);

        const row = screen.getByRole("group", { name: "Cari dan Filter Stok" });
        expect(row.className).toContain("flex-wrap");
        expect(within(row).getByPlaceholderText("Cari SKU atau nama")).toBeTruthy();
        expect(within(row).getByRole("button", { name: /Filter/ })).toBeTruthy();
    });

    it("keeps the search box, and one month range picker of fixed width, in the Ringkasan row (AC24, L388)", () => {
        render(<Harness type="fg" initial={{ tab: "ringkasan", period_month: "2026-11", period_month_to: "2026-11" }} onSearch={vi.fn()} />);

        const row = screen.getByRole("group", { name: "Cari dan Filter Stok" });
        expect(within(row).getByPlaceholderText("Cari SKU atau nama")).toBeTruthy();
        // One picker for the range: "Dari" and "Sampai" are gone.
        expect(screen.queryByText("Dari")).toBeNull();
        expect(screen.queryByText("Sampai")).toBeNull();
        const picker = within(row).getByRole("button", { name: /Nov 2026 - Nov 2026/i });
        expect(picker.className).toContain("w-56");
        expect(picker.className).not.toContain("w-full");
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

describe("Ringkasan: the stock movement report (AC14, BR7)", () => {
    const FO_AAA: ResponseItemStockSummaryItemDTO = {
        item_id: "id-FO-AAA",
        sku: "FO-AAA",
        name: "Nama FO-AAA",
        opening_qty: 0,
        in_qty: 11,
        out_qty: 0,
        closing_qty: 11,
        available_qty: 8,
    };

    it("shows the columns Saldo Awal, Masuk, Keluar, Saldo Akhir, and Tersedia, and no month column", () => {
        api.summaryItems = [FO_AAA];
        render(<Harness type="fg" initial={{ tab: "ringkasan", period_month: "2026-11", period_month_to: "2026-11" }} onSearch={vi.fn()} />);

        const headers = screen.getAllByRole("columnheader").map((header) => header.textContent?.trim());
        expect(headers).toEqual(["SKU", "Nama", "Saldo Awal", "Masuk", "Keluar", "Saldo Akhir", "Tersedia"]);
    });

    it("shows Saldo Akhir 11 and Tersedia 8 for FO-AAA with GOOD 8 and REJECT 3 (AC14)", () => {
        api.summaryItems = [FO_AAA];
        render(<Harness type="fg" initial={{ tab: "ringkasan", period_month: "2026-11", period_month_to: "2026-11" }} onSearch={vi.fn()} />);

        const row = screen.getByRole("row", { name: /FO-AAA/ });
        expect(within(row).getByTestId("ringkasan-closing").textContent).toBe("11");
        expect(within(row).getByTestId("ringkasan-available").textContent).toBe("8");
    });

    it("shows each row as Saldo Awal + Masuk - Keluar = Saldo Akhir, RM with two decimals", () => {
        api.granted = new Set([PERMISSIONS.warehouse.itemStockRmRead]);
        api.summaryItems = [{ ...FO_AAA, opening_qty: 10, in_qty: 6.5, out_qty: 4, closing_qty: 12.5, available_qty: 12.5 }];
        render(<Harness type="rm" initial={{ tab: "ringkasan" }} onSearch={vi.fn()} />);

        const row = screen.getByRole("row", { name: /FO-AAA/ });
        expect(["opening", "in", "out", "closing", "available"].map((id) => within(row).getByTestId(`ringkasan-${id}`).textContent))
            .toEqual(["10", "6,5", "4", "12,5", "12,5"]);
    });

    it("links the SKU of a Ringkasan row to the Kartu Stok (AC19)", () => {
        api.summaryItems = [FO_AAA];
        render(<Harness type="fg" initial={{ tab: "ringkasan" }} onSearch={vi.fn()} />);

        expect(screen.getByRole("link", { name: "FO-AAA" }).getAttribute("href")).toBe("/warehouse/item-stock/fg/id-FO-AAA/kartu-stok");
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

    const openPicker = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
    /** The year chevrons of the picker have no label: they sit on both sides of the year text. */
    const clickYear = (year: string, side: "previousElementSibling" | "nextElementSibling") =>
        fireEvent.click(screen.getByText(year)[side] as HTMLElement);

    it("refuses an end month that makes the range longer than 12 months, with one field message", () => {
        const onSearch = vi.fn();
        render(<Harness type="fg" initial={{ tab: "ringkasan", period_month: "2025-06", period_month_to: "2025-06" }} onSearch={onSearch} />);

        openPicker(/Jun 2025 - Jun 2025/i);
        clickYear("2025", "nextElementSibling");
        fireEvent.click(screen.getByRole("button", { name: "Jul" }));

        expect(onSearch).not.toHaveBeenCalled();
        expect(screen.getAllByText(LIMIT)).toHaveLength(1);
        expect(screen.getByRole("alert").textContent).toBe(LIMIT);
    });

    it("keeps the refused pick in the picker, so the next click can fix the range, and then clears the message", () => {
        const onSearch = vi.fn();
        render(<Harness type="fg" initial={{ tab: "ringkasan", period_month: "2025-06", period_month_to: "2025-06" }} onSearch={onSearch} />);

        openPicker(/Jun 2025 - Jun 2025/i);
        clickYear("2025", "nextElementSibling");
        fireEvent.click(screen.getByRole("button", { name: "Jul" }));
        // The picker closes after the second click. It keeps the refused pick, so the user opens it and picks the start again.
        openPicker(/Jun 2025 - Jul 2026/i);
        fireEvent.click(screen.getByRole("button", { name: "Mar" }));

        expect(lastSearch(onSearch)).toMatchObject({ period_month: "2026-03", period_month_to: "2026-07" });
        expect(screen.queryByText(LIMIT)).toBeNull();
    });

    it("refuses a start month that makes the range longer than 12 months", () => {
        const onSearch = vi.fn();
        render(<Harness type="fg" initial={{ tab: "ringkasan", period_month: "2026-06", period_month_to: "2026-06" }} onSearch={onSearch} />);

        openPicker(/Jun 2026 - Jun 2026/i);
        fireEvent.click(screen.getByRole("button", { name: "Jun" }));
        const writes = onSearch.mock.calls.length;
        openPicker(/Jun 2026 - Jun 2026/i);
        clickYear("2026", "previousElementSibling");
        fireEvent.click(screen.getByRole("button", { name: "Mar" }));

        expect(onSearch.mock.calls.length).toBe(writes);
        expect(screen.getByRole("alert").textContent).toBe(LIMIT);
    });

    it("accepts an end month that makes exactly 12 months and shows no message", () => {
        const onSearch = vi.fn();
        render(<Harness type="fg" initial={RANGE} onSearch={onSearch} />);

        openPicker(/Jan 2025 - Mar 2025/i);
        fireEvent.click(screen.getByRole("button", { name: "Des" }));

        expect(lastSearch(onSearch)).toMatchObject({ period_month: "2025-01", period_month_to: "2025-12", page: 1 });
        expect(screen.queryByText(LIMIT)).toBeNull();
    });

    it("returns to the current month when the picker is reset", () => {
        const onSearch = vi.fn();
        render(<Harness type="fg" initial={RANGE} onSearch={onSearch} />);

        openPicker(/Jan 2025 - Mar 2025/i);
        fireEvent.click(screen.getByRole("button", { name: "Reset" }));

        const next = lastSearch(onSearch);
        expect(next).not.toHaveProperty("period_month");
        expect(next).not.toHaveProperty("period_month_to");
        expect(screen.getByRole("button", { name: /Jun 2026 - Jun 2026/i })).toBeTruthy();
    });
});


describe("S7c1 rendered quantities", () => {
    it.each([0, 2])("renders GOOD and shortage %s in Daftar", (shortage) => {
        api.items = [{ ...stockRow(GOR_30, [{ slug: SBY.slug, good: 10, reject: 3 }]), good_reserved_qty: 8, good_available_qty: 2, good_shortage_qty: shortage }];
        render(<Harness type="fg" initial={{}} onSearch={vi.fn()} />);
        expect(screen.getByRole("columnheader", { name: "Good" })).toBeTruthy();
        const cells = within(screen.getByRole("row", { name: /GOR-30/ })).getAllByRole("cell");
        for (const label of ["Saldo", "Dipesan", "Tersedia", "Gudang Reject", "Gudang Return"]) expect(screen.getAllByRole("columnheader", { name: label }).length).toBeGreaterThan(0);
        expect(cells.slice(4, 8).map((cell) => cell.textContent)).toEqual(["10", "8", shortage ? "2Kurang 2" : "2", "3"]);
        const warning = within(screen.getByRole("row", { name: /GOR-30/ })).queryByText("Kurang 2");
        if (shortage) expect(warning?.classList.contains("text-destructive")).toBe(true);
        else expect(warning).toBeNull();
    });
    it("renders a dash for null Ringkasan availability", () => {
        api.summaryItems = [{ item_id: "id", sku: "SKU", name: "Item", opening_qty: 0, in_qty: 0, out_qty: 0, closing_qty: 0, available_qty: null }];
        render(<Harness type="fg" initial={{ tab: "ringkasan" }} onSearch={vi.fn()} />);
        expect(screen.getByTestId("ringkasan-available").textContent).toBe("–");
    });
});
