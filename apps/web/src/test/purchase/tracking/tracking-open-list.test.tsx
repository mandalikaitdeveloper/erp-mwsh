// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { ResponsePurchaseTrackingListSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { row, total } from "./fixtures";
import { ALL_CATEGORIES_WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

type Feed = {
    data?: { pages: unknown[] };
    isLoading: boolean;
    isError: boolean;
    error?: unknown;
    isFetching: boolean;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: () => Promise<unknown>;
    refetch: () => Promise<unknown>;
};
const fetchNextPage = vi.fn(() => Promise.resolve(undefined));
const refetch = vi.fn(() => Promise.resolve(undefined));
const openFeedMock = vi.fn((_query: unknown) => feed);
let feed: Feed;

const router = vi.hoisted(() => ({ search: {} as Record<string, unknown> }));
let onSearchChange: (search: unknown) => void = () => undefined;

// Only the query hooks are faked: the table state hook and the components are the real ones.
vi.mock("@/features/purchase/tracking/use.tracking", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/tracking/use.tracking")>()),
    useTrackingOpenFeed: (query: unknown) => openFeedMock(query),
    useTrackingHistoryFeed: () => ({ isLoading: true, isError: false, isFetching: true, hasNextPage: false, isFetchingNextPage: false, fetchNextPage, refetch }),
}));
vi.mock("@/features/purchase/tracking/components/tracking-production-list", () => ({
    TrackingProductionList: () => <div data-testid="production-list" />,
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params, search }: { children: ReactNode; to?: string; params?: { poSlug?: string; slug?: string }; search?: unknown }) => (
        <a href="#" data-to={to} data-slug={params?.poSlug ?? params?.slug} data-search={JSON.stringify(search)}>{children}</a>
    ),
    getRouteApi: () => ({
        useSearch: () => router.search,
        useNavigate: () => (options: { search: (previous: Record<string, unknown>) => Record<string, unknown> }) => {
            onSearchChange(options.search(router.search));
            return Promise.resolve();
        },
    }),
    useRouter: () => ({ state: { location: { searchStr: "" } } }),
    useRouterState: ({ select }: { select: (value: { location: { searchStr: string } }) => unknown }) => select({ location: { searchStr: "" } }),
}));

import { TrackingList } from "@/features/purchase/tracking/components/tracking-list";

const CARDS = { open: 3, waiting_shipment: 0, in_transit: 1, upcoming_eta: 1, overdue: 1, partially_received: 1, completed: 1 };

const overdueRow = {
    slug: "po-y",
    po_number: "PO-Y",
    po_date: "2027-01-02T00:00:00.000Z",
    tracking_status: "PARTIALLY_RECEIVED",
    indicators: ["OVERDUE", "PENDING_QC"],
    overdue_days: 2,
    latest_eta_date: "2027-01-18T00:00:00.000Z",
    item_count: 1,
    source: "FORECAST_WORK_ORDER",
    priority: null,
    next_action: "FOLLOW_UP_SUPPLIER",
    totals: [total({ unit: "pcs", ordered_qty: 10000, shipped_qty: 9000, received_qty: 5000, supplier_open_qty: 5000, in_transit_qty: 4000, remaining_to_ship_qty: 1000 })],
};

const parsePage = (overrides: Record<string, unknown>[] = [overdueRow], extra: Record<string, unknown> = {}) =>
    ResponsePurchaseTrackingListSchema.parse({
        items: overrides.map((entry) => row(entry)),
        total: overrides.length,
        page: 1,
        take: 50,
        query: { tab: "active", page: 1, take: 50 },
        summary: { cards: CARDS },
        ...extra,
    });
const feedOf = (...pages: ReturnType<typeof parsePage>[]): Feed => ({
    data: { pages },
    isLoading: false,
    isError: false,
    isFetching: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage,
    refetch,
});

class FakeObserver {
    static instances: FakeObserver[] = [];
    disconnected = false;
    constructor(public callback: IntersectionObserverCallback) { FakeObserver.instances.push(this); }
    observe() {}
    unobserve() {}
    disconnect() { this.disconnected = true; }
    takeRecords(): IntersectionObserverEntry[] { return []; }
    fire(isIntersecting = true) { this.callback([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
}
const liveObserver = () => FakeObserver.instances.filter((instance) => !instance.disconnected).at(-1);

function renderList(search: Record<string, unknown>) {
    const spy = vi.fn();
    onSearchChange = spy;
    router.search = { ...search };
    render(<TrackingList />, { store: signInWith(ALL_CATEGORIES_WRITER_PERMISSIONS) });
    return spy;
}

beforeEach(() => {
    onSearchChange = () => undefined;
    for (const mock of [fetchNextPage, refetch, openFeedMock]) mock.mockClear();
    feed = feedOf(parsePage());
    FakeObserver.instances = [];
    vi.stubGlobal("IntersectionObserver", FakeObserver);
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("PO Terbuka tabs and infinite list (AC30)", () => {
    test("AC30: the tabs are PO Terbuka, Produksi, Riwayat in that order, and PO Terbuka is selected without a tab", () => {
        renderList({});
        expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["PO Terbuka", "Produksi", "Riwayat"]);
        expect(screen.getByRole("tab", { name: "PO Terbuka" }).getAttribute("aria-selected")).toBe("true");
    });

    test("AC30: reads the open feed with the filters of the URL and loads the next page on scroll without a click", () => {
        feed = { ...feedOf(parsePage([overdueRow], { total: 120 })), hasNextPage: true };
        renderList({ tab: "open", category: "IMPORT", tracking_status: "IN_TRANSIT", indicator: "OVERDUE", search: "PO" });
        expect(openFeedMock).toHaveBeenCalledWith({ tab: "active", category: "IMPORT", tracking_status: "IN_TRANSIT", indicator: "OVERDUE", search: "PO" });
        expect(screen.queryByRole("button", { name: /Halaman (berikutnya|sebelumnya)/ })).toBeNull();
        act(() => liveObserver()?.fire(true));
        expect(fetchNextPage).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("heading", { name: "PO Terbuka · Terlambat (120)" })).toBeTruthy();
    });

    test("the open tab search is over the PO number and the reference", () => {
        renderList({ tab: "open" });
        expect(screen.getByLabelText("Cari nomor PO / No. Referensi / BL")).toBeTruthy();
    });
});

describe("PO Terbuka table (AC35)", () => {
    test("AC35: the headers are the sixteen columns in order", () => {
        renderList({ tab: "open" });
        expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
            "Nomor PO", "Supplier", "ETA Terbaru", "Status Tracking", "Indikator", "Dipesan", "Dikirim", "Diterima", "Outstanding",
            "Progres Pengiriman", "Sumber", "Prioritas", "Tanggal PO", "Total Item", "Keterangan", "Tindakan",
        ]);
    });

    test("shows the row values, and - for a null Prioritas and a missing ETA", () => {
        renderList({ tab: "open", category: "IMPORT" });
        const cells = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell");
        expect(within(cells[0] as HTMLElement).getByRole("link", { name: "PO-Y" }).getAttribute("data-to")).toBe("/purchase/tracking/$poSlug");
        expect(cells[10]?.textContent).toBe("Forecast");
        expect(cells[11]?.textContent).toBe("-");
        expect(cells[12]?.textContent).toBe("02/01/2027");
        expect(cells[2]?.textContent).toBe("18/01/2027");
        expect(cells[13]?.textContent).toBe("1");
        expect(cells[5]?.textContent).toContain("10.000");
        expect(cells[3]?.textContent).toBe("Diterima Sebagian");
        expect(cells[4]?.textContent).toContain("Terlambat 2 hari");
        expect(cells[4]?.textContent).toContain("Menunggu QC");
        cleanup();
        feed = feedOf(parsePage([{ ...overdueRow, latest_eta_date: null, priority: "Tinggi" }]));
        renderList({ tab: "open" });
        const next = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell");
        expect([next[11]?.textContent, next[2]?.textContent]).toEqual(["Tinggi", "-"]);
    });

    test("shows one line per unit in each quantity cell", () => {
        feed = feedOf(parsePage([{ ...overdueRow, totals: [total({ unit: "KG", ordered_qty: 100 }), total({ unit: "PCS", ordered_qty: 20 })] }]));
        renderList({ tab: "open" });
        const cell = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell")[5] as HTMLElement;
        expect(cell.querySelectorAll("p")).toHaveLength(2);
        expect(cell.textContent).toContain("KG");
        expect(cell.textContent).toContain("PCS");
    });

    test.each([
        ["FOLLOW_UP_SUPPLIER", "Follow-up Supplier", "/purchase/tracking/$poSlug"],
        ["COMPLETE_PACKING_LIST", "Lengkapi PL", "/purchase/delivery/$poSlug"],
        ["DECIDE_REJECT_FOLLOWUP", "Putuskan REJECT", "/purchase/po/$slug"],
        ["CREATE_DELIVERY", "Buat Pengiriman", "/purchase/delivery/$poSlug"],
        ["MONITOR_QC", "Pantau QC", "/purchase/tracking/$poSlug"],
        ["MONITOR", "Lihat", "/purchase/tracking/$poSlug"],
    ])("Tindakan: %s is one button %s that opens %s", (next_action, label, to) => {
        feed = feedOf(parsePage([{ ...overdueRow, next_action }]));
        renderList({ tab: "open" });
        const cell = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell")[15] as HTMLElement;
        const links = within(cell).getAllByRole("link");
        expect(links).toHaveLength(1);
        expect(links[0]?.textContent).toBe(label);
        expect(links[0]?.getAttribute("data-to")).toBe(to);
        expect(links[0]?.getAttribute("data-slug")).toBe("po-y");
    });
});

describe("Responsive tracking", () => {
    test("keeps the filtered PO, unit lines and action when switching from a table to cards", () => {
        feed = { ...feedOf(parsePage([{ ...overdueRow, totals: [total({ unit: "KG" }), total({ unit: "PCS" })] }], { total: 120 })), hasNextPage: true };
        renderList({ tab: "open", indicator: "OVERDUE" });
        expect(screen.getByRole("button", { name: "Kolom" })).toBeTruthy();
        vi.stubGlobal("innerWidth", 390);
        fireEvent(window, new Event("resize"));
        expect(screen.queryByRole("table")).toBeNull();
        const card = within(screen.getByRole("article"));
        expect(card.getByRole("link", { name: "PO-Y" }).getAttribute("data-slug")).toBe("po-y");
        expect(card.getByRole("link", { name: "Follow-up Supplier" }).getAttribute("data-to")).toBe("/purchase/tracking/$poSlug");
        expect(card.getByText("Terlambat 2 hari")).toBeTruthy();
        expect(card.getByText("Menunggu QC")).toBeTruthy();
        expect(card.getByText("18/01/2027")).toBeTruthy();
        expect(card.getAllByText(/KG/).length).toBeGreaterThanOrEqual(3);
        expect(card.getAllByText(/PCS/).length).toBeGreaterThanOrEqual(3);
        fireEvent.click(card.getByRole("button", { name: "Rincian PO-Y" }));
        expect(card.getByText("Forecast")).toBeTruthy();
        expect(card.getByText("Outstanding")).toBeTruthy();
        expect(card.getAllByRole("img")).toHaveLength(2);
        expect(screen.getByRole("button", { name: "Terlambat 1" }).getAttribute("aria-pressed")).toBe("true");
        act(() => liveObserver()?.fire());
        expect(fetchNextPage).toHaveBeenCalledTimes(1);
        vi.stubGlobal("innerWidth", 1024);
        fireEvent(window, new Event("resize"));
        expect(screen.getByRole("table")).toBeTruthy();
        expect(screen.queryByRole("article")).toBeNull();
        act(() => liveObserver()?.fire());
        expect(fetchNextPage).toHaveBeenCalledTimes(2);
    });

    test.each([390, 1440])("hides cached POs and counts after access loss at %i px", (width) => {
        vi.stubGlobal("innerWidth", width);
        feed = { ...feed, isError: true, error: new ApiClientError(403, "private", null) };
        renderList({ tab: "open" });
        expect(screen.getByRole("alert").textContent).toContain("akses dicabut");
        expect(screen.queryByText("PO-Y")).toBeNull();
        expect(screen.queryByRole("button", { name: "Total PO Terbuka 3" })).toBeNull();
        expect(screen.queryByRole("link")).toBeNull();
    });
});

describe("PO Terbuka cards (AC8)", () => {
    test("formats large counts in full and puts overdue second in the narrow keyboard order", () => {
        vi.stubGlobal("innerWidth", 390);
        feed = feedOf(parsePage([overdueRow], { total: 12450, summary: { cards: { ...CARDS, open: 12450, completed: 25890 } } }));
        renderList({ tab: "open" });
        const group = within(screen.getByRole("group", { name: "Ringkasan PO terbuka" }));
        const buttons = group.getAllByRole("button");
        expect(buttons[0]).toBe(group.getByRole("button", { name: "Total PO Terbuka 12.450" }));
        expect(buttons[1]).toBe(group.getByRole("button", { name: "Terlambat 1" }));
        expect(buttons[6]).toBe(group.getByRole("button", { name: "Selesai 25.890" }));
    });

    test("AC8: the seven cards show their counts", () => {
        renderList({ tab: "open" });
        const names = ["Total PO Terbuka 3", "Menunggu Pengiriman 0", "Dalam Perjalanan 1", "ETA Mendekati 1", "Terlambat 1", "Diterima Sebagian 1", "Selesai 1"];
        for (const name of names) expect(screen.getByRole("button", { name })).toBeTruthy();
    });

    test("AC8: a click on Terlambat sets the card filter and keeps tab and category", () => {
        const onChange = renderList({ tab: "open", category: "IMPORT" });
        fireEvent.click(screen.getByRole("button", { name: "Terlambat 1" }));
        expect(onChange).toHaveBeenCalledWith({ tab: "open", category: "IMPORT", indicator: "OVERDUE", tracking_status: undefined });
    });

    test("a status card sets tracking_status and clears the indicator", () => {
        const onChange = renderList({ tab: "open", indicator: "OVERDUE" });
        fireEvent.click(screen.getByRole("button", { name: "Dalam Perjalanan 1" }));
        expect(onChange).toHaveBeenCalledWith({ tab: "open", indicator: undefined, tracking_status: "IN_TRANSIT" });
    });

    test("the active card is pressed; a second click clears the filter; Total PO Terbuka clears it", () => {
        const onChange = renderList({ tab: "open", indicator: "OVERDUE" });
        expect(screen.getByRole("button", { name: "Terlambat 1" }).getAttribute("aria-pressed")).toBe("true");
        expect(screen.getByRole("button", { name: "ETA Mendekati 1" }).getAttribute("aria-pressed")).toBe("false");
        fireEvent.click(screen.getByRole("button", { name: "Terlambat 1" }));
        expect(onChange).toHaveBeenLastCalledWith({ tab: "open", indicator: undefined, tracking_status: undefined });
        fireEvent.click(screen.getByRole("button", { name: "Total PO Terbuka 3" }));
        expect(onChange).toHaveBeenLastCalledWith({ tab: "open", indicator: undefined, tracking_status: undefined });
    });

    test("AC8: the Selesai card opens Riwayat filtered to COMPLETED", () => {
        const onChange = renderList({ tab: "open", category: "IMPORT", indicator: "OVERDUE" });
        fireEvent.click(screen.getByRole("button", { name: "Selesai 1" }));
        expect(onChange).toHaveBeenCalledWith({ tab: "history", category: "IMPORT", indicator: undefined, tracking_status: "COMPLETED" });
    });

    test("a card with count 0 stays clickable", () => {
        const onChange = renderList({ tab: "open" });
        const card = screen.getByRole("button", { name: "Menunggu Pengiriman 0" });
        expect((card as HTMLButtonElement).disabled).toBe(false);
        fireEvent.click(card);
        expect(onChange).toHaveBeenCalledWith({ tab: "open", tracking_status: "WAITING_SHIPMENT", indicator: undefined });
    });

    test("shows skeleton cards while loading and hides the cards with a list error", () => {
        feed = { ...feed, data: undefined, isLoading: true };
        renderList({ tab: "open" });
        expect(screen.getByRole("status", { name: "Memuat kartu ringkasan" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: /^Terlambat/ })).toBeNull();
        cleanup();
        feed = { ...feed, data: undefined, isLoading: false, isError: true, error: new ApiClientError(500, "x", null) };
        renderList({ tab: "open" });
        expect(screen.queryByRole("button", { name: /^Terlambat/ })).toBeNull();
    });
});

describe("PO Terbuka states (DS-G06)", () => {
    test.each([
        ["no row", { tab: "open" }, "Belum ada PO terbuka."],
        ["a card filter", { tab: "open", indicator: "OVERDUE" }, "Tidak ada PO yang cocok dengan filter."],
        ["a status card filter", { tab: "open", tracking_status: "IN_TRANSIT" }, "Tidak ada PO yang cocok dengan filter."],
        ["a search", { tab: "open", search: "XYZ" }, "Tidak ada hasil untuk pencarian ini."],
    ])("explains an empty list for %s", (_name, search, text) => {
        feed = feedOf(parsePage([], { total: 0 }));
        renderList(search);
        expect(screen.getByText(text)).toBeTruthy();
    });

    test("shows the load failure with a retry action", () => {
        feed = { ...feed, data: undefined, isError: true, error: new ApiClientError(500, "x", null) };
        renderList({ tab: "open" });
        const alert = screen.getByRole("alert");
        expect(within(alert).getByText("Daftar PO gagal dimuat")).toBeTruthy();
        fireEvent.click(within(alert).getByRole("button", { name: "Coba lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });

    test("Reset shows while a card filter is active", () => {
        renderList({ tab: "open" });
        expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
        cleanup();
        const onChange = renderList({ tab: "open", category: "IMPORT", indicator: "OVERDUE" });
        fireEvent.click(screen.getByRole("button", { name: "Reset" }));
        expect(onChange).toHaveBeenCalledWith({ tab: "open", category: "IMPORT" });
    });
});
