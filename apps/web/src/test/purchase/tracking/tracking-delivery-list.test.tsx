// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { ResponsePurchaseTrackingDeliveryListSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { PageTitleProvider } from "@/components/providers/page-title";
import { brand } from "@/lib/brand";
import { appEnv } from "@/lib/app-env";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { delivery, deliveryList } from "./fixtures";
import { ALL_CATEGORIES_READER_PERMISSIONS, READER_PERMISSIONS, render, signInWith } from "./render-with-store";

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
const feedMock = vi.fn((_query: unknown) => feed);
let feed: Feed;

// The router is a double: the route API serves the URL search and a navigation runs its updater against it, so the
// URL-state hook (debounced search, tab change) is the real one.
const router = vi.hoisted(() => ({ search: {} as Record<string, unknown> }));
let onSearchChange: (search: unknown) => void = () => undefined;

vi.mock("@/features/purchase/tracking/use.tracking", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/tracking/use.tracking")>()),
    useTrackingDeliveryFeed: (query: unknown) => feedMock(query),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params, search }: { children: ReactNode; to?: string; params?: { poSlug?: string }; search?: unknown }) => (
        <a href="#" data-to={to} data-slug={params?.poSlug} data-search={JSON.stringify(search)}>{children}</a>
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

import { TrackingDeliveryList } from "@/features/purchase/tracking/components/tracking-delivery-list";

const parseList = (items: Record<string, unknown>[] = [delivery()], overrides: Record<string, unknown> = {}) =>
    ResponsePurchaseTrackingDeliveryListSchema.parse(deliveryList(items, overrides));
const feedOf = (...pages: ReturnType<typeof parseList>[]): Feed => ({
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

function renderList(search: Record<string, unknown> = { tab: "in_transit" }) {
    const spy = vi.fn();
    onSearchChange = spy;
    router.search = { ...search };
    render(<TrackingDeliveryList />, { store: signInWith(ALL_CATEGORIES_READER_PERMISSIONS) });
    return spy;
}
const cellsOfRow = (index: number) => within(screen.getAllByRole("row")[index] as HTMLElement).getAllByRole("cell");

beforeEach(() => {
    onSearchChange = () => undefined;
    for (const mock of [fetchNextPage, refetch, feedMock]) mock.mockClear();
    feed = feedOf(parseList());
    FakeObserver.instances = [];
    vi.stubGlobal("IntersectionObserver", FakeObserver);
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("PO Delivery: query and tabs (AC44, BR25)", () => {
    test("reads the tab Dalam Perjalanan by default, with the category and the search of the URL", () => {
        renderList({ tab: "in_transit", category: "LOCAL", search: "BL" });
        expect(feedMock).toHaveBeenCalledWith({ tab: "in_transit", category: "LOCAL", search: "BL" });
    });

    test("AC44: the tab Semua reads every shipment", () => {
        renderList({ tab: "all" });
        // No category in the URL: the first readable category applies, like the PO list.
        expect(feedMock).toHaveBeenCalledWith({ tab: "all", category: "FRAGRANCE" });
        expect(screen.getByRole("tab", { name: "Semua" }).getAttribute("aria-selected")).toBe("true");
        expect(screen.getByRole("tab", { name: "Dalam Perjalanan" }).getAttribute("aria-selected")).toBe("false");
    });

    test("AC44: Dalam Perjalanan lists the shipped shipment A only, Semua lists A and the arrived B", () => {
        const a = delivery({ slug: "ship-a", reference: "BL-A", status: "IN_TRANSIT", arrived_on: null });
        const b = delivery({ slug: "ship-b", reference: "BL-B", status: "ARRIVED", arrived_on: "2027-04-05T00:00:00.000Z" });
        feedMock.mockImplementation((query) => ((query as { tab: string }).tab === "all" ? feedOf(parseList([a, b])) : feedOf(parseList([a]))));
        try {
            renderList({ tab: "in_transit" });
            expect(screen.getAllByRole("row")).toHaveLength(2);
            expect(cellsOfRow(1)[2]?.textContent).toBe("BL-A");
            expect(cellsOfRow(1)[3]?.textContent).toBe("Dalam Perjalanan");
            expect(screen.queryByText("BL-B")).toBeNull();
            cleanup();
            renderList({ tab: "all" });
            expect(screen.getAllByRole("row")).toHaveLength(3);
            expect([cellsOfRow(1)[2]?.textContent, cellsOfRow(1)[3]?.textContent]).toEqual(["BL-A", "Dalam Perjalanan"]);
            expect([cellsOfRow(2)[2]?.textContent, cellsOfRow(2)[3]?.textContent]).toEqual(["BL-B", "Tiba"]);
            expect(cellsOfRow(2)[6]?.textContent).toBe("05/04/2027");
        } finally {
            feedMock.mockImplementation(() => feed);
        }
    });

    test("picking a tab writes it to the URL and keeps the filters, with no page", () => {
        const onChange = renderList({ tab: "in_transit", category: "LOCAL", search: "BL" });
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Semua" }), { button: 0 });
        expect(onChange).toHaveBeenCalledWith({ tab: "all", category: "LOCAL", search: "BL" });
    });
});

describe("PO Delivery: filters (DS-G01)", () => {
    test("has a search over PO number and reference, and the category radio of the PO list", () => {
        renderList();
        expect(screen.getByLabelText("Cari nomor PO / No. Referensi / BL")).toBeTruthy();
        const radios = within(screen.getByRole("radiogroup", { name: "Kategori PO" })).getAllByRole("radio");
        expect(radios.map((radio) => radio.getAttribute("aria-label"))).toEqual(["Fragrance", "Impor", "Lokal"]);
        expect(screen.queryByRole("combobox", { name: "Kategori" })).toBeNull();
        expect(radios[0]?.getAttribute("aria-checked")).toBe("true");
    });

    test("picking a category writes it to the URL and keeps the tab and the search", () => {
        const onChange = renderList({ tab: "all", search: "BL" });
        fireEvent.click(screen.getByRole("radio", { name: "Lokal" }));
        expect(onChange).toHaveBeenCalledWith({ tab: "all", search: "BL", category: "LOCAL" });
    });

    test("a user who may read one category sees no radio choice and reads that category only", () => {
        onSearchChange = vi.fn();
        router.search = { tab: "in_transit", category: "LOCAL" };
        render(<TrackingDeliveryList />, { store: signInWith([READER_PERMISSIONS[0] as string, poPermission("IMPORT", "read")]) });
        expect(screen.queryByRole("radiogroup", { name: "Kategori PO" })).toBeNull();
        expect(feedMock).toHaveBeenCalledWith({ tab: "in_transit", category: "IMPORT" });
    });

    test("typing is debounced into the URL as the trimmed search", async () => {
        const onChange = renderList({ tab: "all" });
        fireEvent.change(screen.getByLabelText("Cari nomor PO / No. Referensi / BL"), { target: { value: "  BL-778  " } });
        expect(onChange).not.toHaveBeenCalled();
        await waitFor(() => expect(onChange).toHaveBeenCalledWith({ tab: "all", search: "BL-778" }), { timeout: 2000 });
    });

    test("Reset shows only while a filter is active and keeps the tab", () => {
        renderList({ tab: "all" });
        expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
        cleanup();
        const onChange = renderList({ tab: "all", category: "LOCAL", search: "BL" });
        fireEvent.click(screen.getByRole("button", { name: "Reset" }));
        expect(onChange).toHaveBeenCalledWith({ tab: "all", category: "LOCAL" });
    });

    test("the category is a view, not a filter: it alone shows no Reset", () => {
        renderList({ tab: "all", category: "LOCAL" });
        expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
    });
});

describe("PO Delivery: rows (BR25, AC33)", () => {
    const headers = () => screen.getAllByRole("columnheader").map((header) => header.textContent);

    test.each([320, 768])("keeps shipments distinct with their return context at %i px", (width) => {
        vi.stubGlobal("innerWidth", width);
        feed = feedOf(parseList([
            delivery({ slug: "ship-a", status: "LATE", late_days: 2, quantity_flags: ["SHORTAGE"] }),
            delivery({ slug: "ship-b", reference: "BL-779", arrived_on: "2027-04-08T00:00:00.000Z", status: "ARRIVED" }),
        ]));
        const search = { tab: "all", category: "LOCAL", search: "BL" };
        renderList(search);
        const cards = screen.getAllByRole("article");
        expect(cards).toHaveLength(2);
        const first = within(cards[0]!);
        expect(first.getByText("BL-778")).toBeTruthy();
        expect(first.getByText("Terlambat 2 hari")).toBeTruthy();
        expect(first.getByText("Ada kekurangan")).toBeTruthy();
        expect(first.getByText("05/04/2027")).toBeTruthy();
        expect(JSON.parse(first.getByRole("link").getAttribute("data-search") ?? "null")).toEqual(search);
        expect(within(cards[1]!).getByText("BL-779")).toBeTruthy();
        expect(within(cards[1]!).getByText("08/04/2027")).toBeTruthy();
        expect(screen.queryByRole("table")).toBeNull();
    });

    test("shows the columns of ui.md, the PO number first", () => {
        renderList();
        expect(headers()).toEqual(["Nomor PO", "Supplier", "No. Referensi / BL", "Status", "ETA", "Ketepatan", "ATA", "Metode", "Tanggal Kirim", "Lama Kirim", "Hasil QC"]);
    });

    test("AC33: shows a row with ship date, transit days, ETA, no ATA, and the status", () => {
        renderList();
        const cells = cellsOfRow(1);
        expect(cells[0]?.textContent).toBe("PO-202611-0001");
        expect(cells[1]?.textContent).toBe("Supplier A");
        expect(cells[7]?.textContent).toBe("Laut (SEA)");
        expect(cells[2]?.textContent).toBe("BL-778");
        expect(cells[8]?.textContent).toBe("01/03/2027");
        expect(cells[9]?.textContent).toBe("35 hari");
        expect(cells[4]?.textContent).toBe("05/04/2027");
        expect(cells[6]?.textContent).toBe("-");
        expect(cells[5]?.textContent).toBe("-");
        expect(cells[3]?.textContent).toBe("Dalam Perjalanan");
        expect(cells[10]?.textContent).toBe("-");
    });

    test("AC33: two shipments of one PO show as two rows with their ETA, ATA, and late days", () => {
        feed = feedOf(parseList([
            delivery({ slug: "ship-a", status: "LATE", late_days: 2 }),
            delivery({ slug: "ship-b", reference: "BL-779", arrived_on: "2027-04-08T00:00:00.000Z", status: "ARRIVED", late_days: 3, arrival_status: "LATE", arrival_deviation_days: 3 }),
        ]));
        renderList({ tab: "all" });
        expect(screen.getAllByRole("link", { name: "PO-202611-0001" })).toHaveLength(2);
        expect(cellsOfRow(1)[5]?.textContent).toBe("Terlambat 2 hari");
        expect(cellsOfRow(2)[4]?.textContent).toBe("05/04/2027");
        expect(cellsOfRow(2)[6]?.textContent).toBe("08/04/2027");
        expect(cellsOfRow(2)[5]?.textContent).toBe("Terlambat 3 hari");
    });

    // AC47, AC48 (BR34): one case per outcome of the column Ketepatan, text and tone.
    test.each([
        ["AC47 arrival 2027-04-03 for ETA 04-05", { arrived_on: "2027-04-03T00:00:00.000Z", arrival_status: "EARLY", arrival_deviation_days: -2 }, "Lebih cepat 2 hari", "bg-success/10"],
        ["AC47 arrival 2027-04-08 for ETA 04-05", { arrived_on: "2027-04-08T00:00:00.000Z", arrival_status: "LATE", arrival_deviation_days: 3 }, "Terlambat 3 hari", "bg-warning/10"],
        ["AC47 arrival 2027-04-05 for ETA 04-05", { arrived_on: "2027-04-05T00:00:00.000Z", arrival_status: "ON_TIME", arrival_deviation_days: 0 }, "Tepat waktu", "bg-success/10"],
        [
            "AC48 a legacy row (ETA, no transit days) arrived one day earlier",
            { transit_days: null, shipped_on: "2027-01-01T00:00:00.000Z", eta_date: "2027-01-11T00:00:00.000Z", arrived_on: "2027-01-10T00:00:00.000Z", arrival_status: "EARLY", arrival_deviation_days: -1 },
            "Lebih cepat 1 hari",
            "bg-success/10",
        ],
    ])("%s shows %s", (_name, overrides, text, tone) => {
        feed = feedOf(parseList([delivery({ status: "ARRIVED", late_days: 0, ...overrides })]));
        renderList({ tab: "all" });
        const pill = within(cellsOfRow(1)[5] as HTMLElement).getByText(text);
        expect(pill.className).toContain(tone);
    });

    test("a shipment in transit past its ETA shows Terlambat N hari from late_days, in the warning tone", () => {
        feed = feedOf(parseList([delivery({ status: "LATE", late_days: 4, arrived_on: null })]));
        renderList();
        const pill = within(cellsOfRow(1)[5] as HTMLElement).getByText("Terlambat 4 hari");
        expect(pill.className).toContain("bg-warning/10");
    });

    test("shows - without an ATA and within the ETA, and for an arrived row without an arrival status", () => {
        feed = feedOf(parseList([
            delivery({ slug: "a", status: "IN_TRANSIT", late_days: 0, arrived_on: null }),
            delivery({ slug: "b", status: "ARRIVED", arrived_on: "2027-04-05T00:00:00.000Z", eta_date: null, late_days: null, arrival_status: null, arrival_deviation_days: null }),
        ]));
        renderList({ tab: "all" });
        expect(cellsOfRow(1)[5]?.textContent).toBe("-");
        expect(cellsOfRow(2)[5]?.textContent).toBe("-");
    });

    test("the PO number is the PO Delivery detail link", () => {
        renderList();
        const link = screen.getByRole("link", { name: "PO-202611-0001" });
        expect(link.getAttribute("data-to")).toBe("/purchase/delivery/$poSlug");
        expect(link.getAttribute("data-slug")).toBe("po-a");
    });

    test("the PO number link carries this list with its tab, category and search, for the back button", () => {
        renderList({ tab: "all", category: "LOCAL", search: "BL" });
        const link = screen.getByRole("link", { name: "PO-202611-0001" });
        expect(JSON.parse(link.getAttribute("data-search") ?? "null")).toEqual({ tab: "all", category: "LOCAL", search: "BL" });
    });

    test("the link of a list without filters carries the default tab and the category in use", () => {
        renderList({ tab: "in_transit" });
        expect(JSON.parse(screen.getByRole("link", { name: "PO-202611-0001" }).getAttribute("data-search") ?? "null")).toEqual({ tab: "in_transit", category: "FRAGRANCE" });
    });

    test("shows - for transit days and the ship date that are empty, and ETA belum diisi without an ETA", () => {
        feed = feedOf(parseList([delivery({ transit_days: null, shipped_on: null, eta_date: null, late_days: null, status: "NOT_SHIPPED", reference: null })]));
        renderList({ tab: "all" });
        const cells = cellsOfRow(1);
        expect([cells[2]?.textContent, cells[8]?.textContent, cells[9]?.textContent, cells[4]?.textContent, cells[5]?.textContent]).toEqual(["-", "-", "-", "ETA belum diisi", "-"]);
    });

    test.each([
        ["NOT_SHIPPED", "Belum Dikirim", "bg-muted"],
        ["IN_TRANSIT", "Dalam Perjalanan", "bg-info/10"],
        ["LATE", "Terlambat", "bg-warning/10"],
        ["ARRIVED", "Tiba", "bg-success/10"],
    ])("status %s shows %s in its tone", (status, label, tone) => {
        feed = feedOf(parseList([delivery({ status })]));
        renderList({ tab: "all" });
        const pill = within(cellsOfRow(1)[3] as HTMLElement).getByText(label);
        expect(pill.className).toContain(tone);
    });
});

describe("PO Delivery: shipment number (shipment-eta-list BR5)", () => {
    test("AC10: on tab Semua the second shipment row shows Kirim 2 dari 3, outside the PO link", () => {
        feed = feedOf(parseList([
            delivery({ slug: "ship-a", shipment_no: 1, shipment_count: 3 }),
            delivery({ slug: "ship-b", reference: "BL-779", shipment_no: 2, shipment_count: 3 }),
        ]));
        renderList({ tab: "all" });
        expect(cellsOfRow(2)[0]?.textContent).toBe("PO-202611-0001Kirim 2 dari 3");
        const links = screen.getAllByRole("link", { name: "PO-202611-0001" });
        expect(links[1]?.textContent).toBe("PO-202611-0001");
    });

    test("AC10: on Dalam Perjalanan with only shipment 3, its row shows Kirim 3 dari 3", () => {
        feed = feedOf(parseList([delivery({ shipment_no: 3, shipment_count: 3 })]));
        renderList({ tab: "in_transit" });
        expect(cellsOfRow(1)[0]?.textContent).toBe("PO-202611-0001Kirim 3 dari 3");
    });

    test("a phone card shows the number under the PO number", () => {
        vi.stubGlobal("innerWidth", 390);
        feed = feedOf(parseList([delivery({ shipment_no: 2, shipment_count: 2 })]));
        renderList({ tab: "all" });
        expect(within(screen.getByRole("article")).getByText("Kirim 2 dari 2")).toBeTruthy();
    });

    test("a row of an old response shows no shipment number", () => {
        renderList({ tab: "all" });
        expect(screen.queryByText(/^Kirim \d/)).toBeNull();
        expect(cellsOfRow(1)[0]?.textContent).toBe("PO-202611-0001");
    });
});

describe("PO Delivery: infinite loading (BR28)", () => {
    test("the sentinel loads the next page without a click, and there is no pager", () => {
        feed = { ...feedOf(parseList([delivery()], { total: 120 })), hasNextPage: true };
        renderList();
        expect(screen.queryByRole("button", { name: /Halaman (berikutnya|sebelumnya)/ })).toBeNull();
        act(() => liveObserver()?.fire(true));
        expect(fetchNextPage).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("heading", { name: "Pengiriman (120)" })).toBeTruthy();
    });
});

describe("PO Delivery: states (DS-G06)", () => {
    test("shows a skeleton while the first page loads", () => {
        feed = { ...feed, data: undefined, isLoading: true };
        renderList();
        expect(screen.getByRole("status", { name: "Memuat daftar pengiriman" })).toBeTruthy();
    });

    test.each([
        ["Dalam Perjalanan", { tab: "in_transit" }, "Tidak ada pengiriman dalam perjalanan."],
        ["Semua", { tab: "all" }, "Belum ada pengiriman."],
        ["a category", { tab: "all", category: "LOCAL" }, "Belum ada pengiriman."],
        ["a search", { tab: "in_transit", search: "XYZ" }, "Tidak ada pengiriman yang cocok dengan filter."],
    ])("explains an empty list on the tab/case %s", (_name, search, text) => {
        feed = feedOf(parseList([], { total: 0 }));
        renderList(search);
        expect(screen.getByText(text)).toBeTruthy();
    });

    test("a failed first load shows the error text with Coba lagi", () => {
        feed = { ...feed, data: undefined, isError: true, error: new ApiClientError(500, "x", null) };
        renderList();
        const alert = screen.getByRole("alert");
        expect(within(alert).getByText("Daftar pengiriman gagal dimuat.")).toBeTruthy();
        fireEvent.click(within(alert).getByRole("button", { name: "Coba lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });

    test.each([401, 403, 404])("a terminal %i hides the rows and offers no retry", (status) => {
        feed = { ...feedOf(parseList()), isError: true, error: new ApiClientError(status, "x", null) };
        renderList();
        expect(screen.queryByRole("link", { name: "PO-202611-0001" })).toBeNull();
        expect(screen.queryByRole("heading", { name: /Pengiriman \(/ })).toBeNull();
        expect(screen.getByRole("alert").textContent).toContain("Daftar pengiriman tidak tersedia");
        expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
    });
});

describe("PO Delivery: page", () => {
    test("has one h1 PO Delivery, no primary action, and the browser title", () => {
        router.search = { tab: "in_transit" };
        render(<PageTitleProvider><TrackingDeliveryList /></PageTitleProvider>, { store: signInWith(ALL_CATEGORIES_READER_PERMISSIONS) });
        expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("PO Delivery");
        expect(document.title).toBe(`${appEnv.titlePrefix}${brand.name} — PO Delivery`);
        expect(screen.queryByRole("button", { name: /Tambah|Buat/ })).toBeNull();
    });
});

describe("PO Delivery: column Hasil QC (lot-inspection BR31)", () => {
    test.each([
        ["AC31, AC35, AC55: a surplus", ["SURPLUS"], "Ada kelebihan"],
        ["AC32: a surplus above 10%", ["SURPLUS_OVER_TOLERANCE"], "Kelebihan lebih dari 10%"],
        ["AC33: a shortage", ["SHORTAGE"], "Ada kekurangan"],
        ["two items with different flags", ["SURPLUS", "SHORTAGE"], "Ada kelebihanAda kekurangan"],
        ["AC34, AC36: no flag", [], "-"],
    ])("%s", (_name, quantity_flags, text) => {
        feed = feedOf(parseList([delivery({ quantity_flags })]));
        renderList({ tab: "all" });
        expect(cellsOfRow(1)[10]?.textContent).toBe(text);
    });
});
