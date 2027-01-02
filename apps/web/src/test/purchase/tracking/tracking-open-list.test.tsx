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
    Link: ({ children, to, params, search, "aria-label": ariaLabel }: { children: ReactNode; to?: string; params?: { poSlug?: string; slug?: string }; search?: unknown; "aria-label"?: string }) => (
        <a href="#" aria-label={ariaLabel} data-to={to} data-slug={params?.poSlug ?? params?.slug} data-search={JSON.stringify(search)}>{children}</a>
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
    shipment_count: 1,
    shipment_etas: [{ no: 1, eta_date: "2027-01-18T00:00:00.000Z", arrived_on: null }],
    unshipped_eta: null,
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
    test("AC35, BR1: the headers are the eighteen columns in order, with ETA 1 to ETA 3", () => {
        renderList({ tab: "open" });
        expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
            "Nomor PO", "Supplier", "ETA 1", "ETA 2", "ETA 3", "Status Tracking", "Indikator", "Dipesan", "Dikirim", "Diterima", "Outstanding",
            "Progres Pengiriman", "Sumber", "Prioritas", "Tanggal PO", "Total Item", "Keterangan", "Tindakan",
        ]);
    });

    test("shows the row values, and - for a null Prioritas and a missing ETA", () => {
        renderList({ tab: "open", category: "IMPORT" });
        const cells = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell");
        expect(within(cells[0] as HTMLElement).getByRole("link", { name: "PO-Y" }).getAttribute("data-to")).toBe("/purchase/tracking/$poSlug");
        expect(cells[12]?.textContent).toBe("Forecast");
        expect(cells[13]?.textContent).toBe("-");
        expect(cells[14]?.textContent).toBe("02/01/2027");
        expect(cells[2]?.textContent).toBe("18/01/2027");
        expect(cells[15]?.textContent).toBe("1");
        expect(cells[7]?.textContent).toContain("10.000");
        expect(cells[5]?.textContent).toBe("Diterima Sebagian");
        expect(cells[6]?.textContent).toContain("Terlambat 2 hari");
        expect(cells[6]?.textContent).toContain("Menunggu QC");
        cleanup();
        feed = feedOf(parsePage([{ ...overdueRow, shipment_count: 0, shipment_etas: [], priority: "Tinggi" }]));
        renderList({ tab: "open" });
        const next = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell");
        expect([next[13]?.textContent, next[2]?.textContent]).toEqual(["Tinggi", "-"]);
    });

    test("shows one line per unit in each quantity cell", () => {
        feed = feedOf(parsePage([{ ...overdueRow, totals: [total({ unit: "KG", ordered_qty: 100 }), total({ unit: "PCS", ordered_qty: 20 })] }]));
        renderList({ tab: "open" });
        const cell = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell")[7] as HTMLElement;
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
        const cell = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell")[17] as HTMLElement;
        const links = within(cell).getAllByRole("link");
        expect(links).toHaveLength(1);
        expect(links[0]?.textContent).toBe(label);
        expect(links[0]?.getAttribute("data-to")).toBe(to);
        expect(links[0]?.getAttribute("data-slug")).toBe("po-y");
    });
});

describe("PO Terbuka: columns ETA 1 to ETA 3 (shipment-eta-list BR1 to BR4)", () => {
    const shipment = (no: number, eta: string | null, arrived: string | null = null) => ({
        no,
        eta_date: eta === null ? null : `${eta}T00:00:00.000Z`,
        arrived_on: arrived === null ? null : `${arrived}T00:00:00.000Z`,
    });
    const unshipped = (eta: string | null) => ({ eta_date: eta === null ? null : `${eta}T00:00:00.000Z` });
    const showRow = (fields: Record<string, unknown>) => {
        feed = feedOf(parsePage([{ ...overdueRow, ...fields }]));
        renderList({ tab: "open", category: "IMPORT" });
        return within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell").slice(2, 5);
    };
    const texts = (cells: HTMLElement[]) => cells.map((cell) => cell.textContent);

    test("AC1: ETA and Tiba of shipment 1, ETA of shipment 2, - in ETA 3", () => {
        const cells = showRow({ shipment_count: 2, shipment_etas: [shipment(1, "2026-03-14", "2026-04-20"), shipment(2, "2026-07-16")] });
        expect(texts(cells)).toEqual(["14/03/2026Tiba 20/04/2026", "16/07/2026", "-"]);
    });

    test("AC2: the entry order stays when shipment 2 has the earlier ETA", () => {
        const cells = showRow({ shipment_count: 2, shipment_etas: [shipment(1, "2027-01-05"), shipment(2, "2026-12-21")] });
        expect(texts(cells).slice(0, 2)).toEqual(["05/01/2027", "21/12/2026"]);
    });

    test("AC3: the quantity not shipped shows muted in ETA 2 with Belum dikirim", () => {
        const cells = showRow({ shipment_count: 1, shipment_etas: [shipment(1, "2026-03-14")], unshipped_eta: unshipped("2026-07-20") });
        expect(texts(cells)).toEqual(["14/03/2026", "20/07/2026Belum dikirim", "-"]);
        expect(within(cells[1] as HTMLElement).getByText("20/07/2026").className).toContain("text-muted-foreground");
    });

    test("AC4: a PO without a shipment shows the PO ETA in ETA 1", () => {
        const cells = showRow({ shipment_count: 0, shipment_etas: [], unshipped_eta: unshipped("2026-07-20") });
        expect(texts(cells)).toEqual(["20/07/2026Belum dikirim", "-", "-"]);
    });

    test("BR3: a PO ETA that is not set shows ETA belum diisi", () => {
        const cells = showRow({ shipment_count: 0, shipment_etas: [], unshipped_eta: unshipped(null) });
        expect(texts(cells)[0]).toBe("ETA belum diisiBelum dikirim");
    });

    test("AC5: with every quantity shipped no cell shows Belum dikirim", () => {
        const cells = showRow({ shipment_count: 1, shipment_etas: [shipment(1, "2026-03-14")], unshipped_eta: null });
        expect(texts(cells)).toEqual(["14/03/2026", "-", "-"]);
        for (const cell of cells) expect(cell.textContent).not.toContain("Belum dikirim");
    });

    test("AC6: with 3 shipments ETA 3 shows shipment 3 and the line Belum dikirim <date>", () => {
        const cells = showRow({ shipment_count: 3, shipment_etas: [shipment(1, "2026-03-14"), shipment(2, "2026-04-14"), shipment(3, "2026-05-14")], unshipped_eta: unshipped("2026-07-30") });
        expect(texts(cells)[2]).toBe("14/05/2026Belum dikirim 30/07/2026");
    });

    test("AC8: a shipment without a ship date shows ETA belum diisi", () => {
        const cells = showRow({ shipment_count: 1, shipment_etas: [shipment(1, null)] });
        expect(texts(cells)[0]).toBe("ETA belum diisi");
    });

    test("AC9: 8 shipments show 1 to 3 and +5 lainnya, which opens PO Delivery of the PO", () => {
        const cells = showRow({ shipment_count: 8, shipment_etas: [shipment(1, "2026-03-14"), shipment(2, "2026-04-14"), shipment(3, "2026-05-14")] });
        expect(texts(cells).slice(0, 2)).toEqual(["14/03/2026", "14/04/2026"]);
        const link = within(cells[2] as HTMLElement).getByRole("link", { name: "Lihat 5 pengiriman lain PO PO-Y" });
        expect(link.textContent).toBe("+5 lainnya");
        expect(link.getAttribute("data-to")).toBe("/purchase/delivery/$poSlug");
        expect(link.getAttribute("data-slug")).toBe("po-y");
    });

    test("a phone card shows the ETA pairs, and leaves out an empty ETA 2 and ETA 3", () => {
        vi.stubGlobal("innerWidth", 390);
        feed = feedOf(parsePage([{ ...overdueRow, shipment_count: 0, shipment_etas: [], unshipped_eta: unshipped("2026-07-20") }]));
        renderList({ tab: "open" });
        const card = within(screen.getByRole("article"));
        expect(card.getByText("ETA 1").nextSibling?.textContent).toBe("20/07/2026Belum dikirim");
        expect(card.queryByText("ETA 2")).toBeNull();
        expect(card.queryByText("ETA 3")).toBeNull();
        expect(card.queryByText("ETA terbaru")).toBeNull();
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
