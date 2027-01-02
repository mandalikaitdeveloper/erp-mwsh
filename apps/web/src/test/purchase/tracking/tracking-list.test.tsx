// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { ResponsePurchaseTrackingListSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { PageTitleProvider } from "@/components/providers/page-title";
import { appEnv } from "@/lib/app-env";
import { brand } from "@/lib/brand";
import { row } from "./fixtures";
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
const historyFeedMock = vi.fn((_query: unknown) => feed);
const openFeedMock = vi.fn((_query: unknown) => ({ ...feed, data: { pages: [{ items: [], total: 0, page: 1, take: 50, summary: undefined }] } }));
let feed: Feed;

// The router is a double: the route API serves the URL search and a navigation runs its updater against it, so the
// URL-state hook (debounced search, tab change) is the real one. `onSearchChange` records the resulting search.
const router = vi.hoisted(() => ({ search: {} as Record<string, unknown> }));
let onSearchChange: (search: unknown) => void = () => undefined;

// Only the query hooks are faked: the table state hook is the real one.
vi.mock("@/features/purchase/tracking/use.tracking", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/tracking/use.tracking")>()),
    useTrackingHistoryFeed: (query: unknown) => historyFeedMock(query),
    // The tab `PO Terbuka` is covered by tracking-open-list.test.tsx; here it only has to render.
    useTrackingOpenFeed: (query: unknown) => openFeedMock(query),
}));
vi.mock("@/features/purchase/tracking/components/tracking-production-list", () => ({
    TrackingProductionList: ({ search, filtered, controls }: { search: unknown; filtered: boolean; controls: ReactNode }) => (
        <div data-testid="production-list" data-filtered={String(filtered)} data-search={JSON.stringify(search)}>{controls}</div>
    ),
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

import { TrackingList } from "@/features/purchase/tracking/components/tracking-list";

const parsePage = (overrides: Record<string, unknown>[] = [{}], extra: Record<string, unknown> = {}) =>
    ResponsePurchaseTrackingListSchema.parse({ items: overrides.map((entry) => row(entry)), total: overrides.length, page: 1, take: 50, query: { tab: "history", page: 1, take: 50 }, ...extra });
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
    for (const mock of [fetchNextPage, refetch, historyFeedMock]) mock.mockClear();
    feed = feedOf(parsePage([{ status: "RECEIVED", follow_up: [] }]));
    FakeObserver.instances = [];
    vi.stubGlobal("IntersectionObserver", FakeObserver);
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("TrackingList tabs (S3)", () => {
    test("opens on the tab PO Terbuka when the URL has no tab, and offers PO Terbuka, Produksi and Riwayat only", () => {
        renderList({});
        expect(screen.getByRole("tab", { name: "PO Terbuka" }).getAttribute("aria-selected")).toBe("true");
        expect(screen.getByRole("tab", { name: "Produksi" }).getAttribute("aria-selected")).toBe("false");
        expect(screen.getByRole("tab", { name: "Riwayat" }).getAttribute("aria-selected")).toBe("false");
        expect(screen.queryByRole("tab", { name: "Aktif" })).toBeNull();
        expect(screen.queryByTestId("production-list")).toBeNull();
        expect(openFeedMock).toHaveBeenCalled();
        expect(historyFeedMock).not.toHaveBeenCalled();
    });

    test("shows the production list on the tab Produksi", () => {
        renderList({ tab: "production" });
        expect(screen.getByRole("tab", { name: "Produksi" }).getAttribute("aria-selected")).toBe("true");
        expect(screen.getByTestId("production-list")).toBeTruthy();
        expect(historyFeedMock).not.toHaveBeenCalled();
    });

    test("shows the history list on the tab Riwayat", () => {
        renderList({ tab: "history" });
        expect(screen.getByRole("tab", { name: "Riwayat" }).getAttribute("aria-selected")).toBe("true");
        expect(screen.queryByTestId("production-list")).toBeNull();
        expect(screen.getByRole("link", { name: "PO-202611-0001" })).toBeTruthy();
    });

    test("switching to Riwayat clears nothing but the production-only state, and never writes a page", () => {
        const onChange = renderList({ tab: "production", category: "LOCAL", search: "PO" });
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Riwayat" }), { button: 0 });
        expect(onChange).toHaveBeenCalledWith({ tab: "history", category: "LOCAL", search: "PO" });
    });

    test("switching away from Riwayat clears its status", () => {
        const onChange = renderList({ tab: "history", status: "CANCELLED", category: "LOCAL" });
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Produksi" }), { button: 0 });
        expect(onChange).toHaveBeenCalledWith({ tab: "production", category: "LOCAL" });
    });
});

describe("TrackingList filters (DS-G01, FD04)", () => {
    test("the production tab has a search over PO number, RM code and RM name, the category radio of the PO list, and no status filter", () => {
        renderList({ tab: "production" });
        expect(screen.getByLabelText("Cari nomor PO / kode RM / nama RM")).toBeTruthy();
        const radios = within(screen.getByRole("radiogroup", { name: "Kategori PO" })).getAllByRole("radio");
        expect(radios.map((radio) => radio.getAttribute("aria-label"))).toEqual(["Fragrance", "Impor", "Lokal"]);
        expect(screen.queryByRole("combobox", { name: "Kategori" })).toBeNull();
        expect(screen.queryByRole("combobox", { name: "Status" })).toBeNull();
    });

    test("the history tab has a PO number search, the category radio, and a status filter", () => {
        renderList({ tab: "history" });
        expect(screen.getByLabelText("Cari nomor PO")).toBeTruthy();
        expect(screen.getByRole("radiogroup", { name: "Kategori PO" })).toBeTruthy();
        expect(screen.getByRole("combobox", { name: "Status" })).toBeTruthy();
    });

    test("typing is debounced into the URL as the trimmed search, without a page", async () => {
        const onChange = renderList({ tab: "production" });
        fireEvent.change(screen.getByLabelText("Cari nomor PO / kode RM / nama RM"), { target: { value: "  RM-9  " } });
        expect(onChange).not.toHaveBeenCalled();
        await waitFor(() => expect(onChange).toHaveBeenCalledWith({ tab: "production", search: "RM-9" }), { timeout: 2000 });
        expect(onChange).toHaveBeenCalledTimes(1);
    });

    test("the search input follows the URL when the user navigates back or forward", () => {
        router.search = { tab: "history", search: "lama" };
        const view = render(<TrackingList />, { store: signInWith(ALL_CATEGORIES_WRITER_PERMISSIONS) });
        expect((screen.getByLabelText("Cari nomor PO") as HTMLInputElement).value).toBe("lama");
        router.search = { tab: "history", search: "baru" };
        view.rerender(<TrackingList />);
        expect((screen.getByLabelText("Cari nomor PO") as HTMLInputElement).value).toBe("baru");
    });

    test("the production list gets the URL search, and the filtered flag while a search is active; the category alone is not a filter", () => {
        renderList({ tab: "production", category: "LOCAL", search: "PO" });
        const list = screen.getByTestId("production-list");
        expect(JSON.parse(list.getAttribute("data-search") ?? "null")).toEqual({ tab: "production", category: "LOCAL", search: "PO" });
        expect(list.getAttribute("data-filtered")).toBe("true");
        cleanup();
        renderList({ tab: "production", category: "LOCAL" });
        expect(screen.getByTestId("production-list").getAttribute("data-filtered")).toBe("false");
        cleanup();
        // No category in the URL: the first readable category applies, like the PO list.
        renderList({ tab: "production" });
        expect(JSON.parse(screen.getByTestId("production-list").getAttribute("data-search") ?? "null")).toEqual({ tab: "production", category: "FRAGRANCE" });
    });

    test("picking a category writes it to the URL and keeps the tab and the search", () => {
        const onChange = renderList({ tab: "history", search: "PO" });
        fireEvent.click(screen.getByRole("radio", { name: "Lokal" }));
        expect(onChange).toHaveBeenCalledWith({ tab: "history", search: "PO", category: "LOCAL" });
    });

    test("Reset shows only while a filter is active and clears every filter but keeps the tab and the category", () => {
        renderList({ tab: "history" });
        expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
        cleanup();
        const onChange = renderList({ tab: "history", category: "LOCAL", status: "CANCELLED", search: "PO" });
        fireEvent.click(screen.getByRole("button", { name: "Reset" }));
        expect(onChange).toHaveBeenCalledWith({ tab: "history", category: "LOCAL" });
    });

    test("has no separate search button because typing already updates the list", () => {
        renderList({});
        expect(screen.queryByRole("button", { name: "Cari" })).toBeNull();
    });
});

describe("TrackingList tab Riwayat (BR28)", () => {
    const headers = () => screen.getAllByRole("columnheader").map((header) => header.textContent);

    test("reads the history feed with the filters of the URL", () => {
        renderList({ tab: "history", category: "LOCAL", status: "CANCELLED", search: "PO" });
        expect(historyFeedMock).toHaveBeenCalledWith({ tab: "history", category: "LOCAL", status: "CANCELLED", search: "PO" });
    });

    test("keeps the history columns: PO, supplier, category, statuses, ETA, ATA, remark, and no follow-up (AC27)", () => {
        renderList({ tab: "history" });
        expect(headers()).toEqual(["Nomor PO", "Supplier", "Kategori", "Status Tracking", "Status Pembayaran", "ETA 1", "ETA 2", "ETA 3", "ATA", "Keterangan"]);
        expect(screen.getByText("Diterima")).toBeTruthy();
    });

    test("a detail link carries the list search so the list can be restored", () => {
        renderList({ tab: "history", category: "LOCAL" });
        const link = screen.getByRole("link", { name: "PO-202611-0001" });
        expect(link.getAttribute("data-to")).toBe("/purchase/tracking/$poSlug");
        expect(link.getAttribute("data-slug")).toBe("po-a");
        expect(JSON.parse(link.getAttribute("data-search") ?? "null")).toEqual({ tab: "history", category: "LOCAL" });
    });

    test("marks a PO completed before rollout as tracking unavailable (AC36)", () => {
        feed = feedOf(parsePage([{ status: "CANCELLED", tracking_available: false }]));
        renderList({ tab: "history" });
        expect(screen.getByText("Riwayat tracking belum tersedia")).toBeTruthy();
    });

    test("shows the shipment ETA, the latest ATA, and - for a missing value", () => {
        feed = feedOf(parsePage([{ shipment_count: 1, shipment_etas: [{ no: 1, eta_date: "2026-12-18T00:00:00.000Z", arrived_on: null }], ata_date: "2026-12-10T00:00:00.000Z" }, { slug: "po-b", po_number: "PO-2", ata_date: null, remark: null }]));
        renderList({ tab: "history" });
        const first = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell");
        expect([first[5]?.textContent, first[8]?.textContent]).toEqual(["18/12/2026", "10 Des 2026"]);
        const second = within(screen.getAllByRole("row")[2] as HTMLElement).getAllByRole("cell");
        expect([second[5]?.textContent, second[6]?.textContent, second[7]?.textContent, second[8]?.textContent, second[9]?.textContent]).toEqual(["-", "-", "-", "-", "-"]);
    });

    test("shows the remark in one line and opens the full text in a popover on click", async () => {
        const long = `Supplier minta DP 30% sebelum kirim. ${"Tambahan ".repeat(30)}`.trim();
        feed = feedOf(parsePage([{ remark: { text: long, version: 1, updated_by: "rina@test.local", updated_at: "2026-12-14T03:00:00.000Z" } }]));
        renderList({ tab: "history" });
        const trigger = screen.getByRole("button", { name: "Keterangan PO-202611-0001" });
        expect(trigger.className).toContain("truncate");
        expect(trigger.getAttribute("title")).toBeNull();
        fireEvent.click(trigger);
        expect((await screen.findByRole("dialog")).textContent).toContain(long);
    });

    test("loads the next page when the sentinel shows, without a pager and without a page in the URL (BR28)", () => {
        feed = { ...feedOf(parsePage([{}], { total: 120 })), hasNextPage: true };
        renderList({ tab: "history" });
        expect(screen.queryByRole("button", { name: /Halaman (berikutnya|sebelumnya)/ })).toBeNull();
        act(() => liveObserver()?.fire(true));
        expect(fetchNextPage).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("heading", { name: "Daftar PO (120)" })).toBeTruthy();
    });

    test("formats a large result count with the shared number format", () => {
        feed = feedOf(parsePage([{}], { total: 1250 }));
        renderList({ tab: "history" });
        expect(screen.getByRole("heading", { name: "Daftar PO (1.250)" })).toBeTruthy();
    });

    test("shows a skeleton while loading", () => {
        feed = { ...feed, data: undefined, isLoading: true };
        renderList({ tab: "history" });
        expect(screen.getByRole("status", { name: "Memuat daftar PO" })).toBeTruthy();
    });

    test("shows the load failure with a retry action", () => {
        feed = { ...feed, data: undefined, isError: true, error: new ApiClientError(500, "x", null) };
        renderList({ tab: "history" });
        const alert = screen.getByRole("alert");
        expect(within(alert).getByText("Daftar PO gagal dimuat")).toBeTruthy();
        fireEvent.click(within(alert).getByRole("button", { name: "Coba lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });

    test.each([401, 403, 404])("hides the cached rows and the count after a terminal %i", (status) => {
        feed = { ...feedOf(parsePage()), isError: true, error: new ApiClientError(status, "x", null) };
        renderList({ tab: "history" });
        expect(screen.queryByRole("link", { name: "PO-202611-0001" })).toBeNull();
        expect(screen.getByRole("heading", { name: "Daftar PO" }).textContent?.trim()).toBe("Daftar PO");
        expect(screen.getByRole("alert").textContent).toContain("Daftar PO tidak tersedia");
    });

    test.each([
        ["no history", { tab: "history" }, "Belum ada riwayat PO"],
        ["a status", { tab: "history", status: "CANCELLED" }, "Tidak ada PO yang cocok dengan filter"],
        ["a search", { tab: "history", search: "XYZ" }, "Tidak ada hasil untuk pencarian ini"],
    ])("explains an empty list for %s", (_name, search, text) => {
        feed = feedOf(parsePage([], { total: 0 }));
        renderList(search);
        expect(screen.getByText(text)).toBeTruthy();
    });
});

describe("TrackingList browser title (AC22)", () => {
    test("AC22: the browser title of the PO Tracking list contains PO Tracking", () => {
        router.search = {};
        render(<PageTitleProvider><TrackingList /></PageTitleProvider>, { store: signInWith(ALL_CATEGORIES_WRITER_PERMISSIONS) });
        expect(document.title).toBe(`${appEnv.titlePrefix}${brand.name} — PO Tracking`);
    });
});

describe("Riwayat: quantity flags under Status PO (lot-inspection BR31)", () => {
    const statusCell = () => within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell")[3] as HTMLElement;

    test.each([
        ["AC31", ["SURPLUS"], "Ada kelebihan"],
        ["AC32", ["SURPLUS_OVER_TOLERANCE"], "Kelebihan lebih dari 10%"],
        ["AC33", ["SHORTAGE"], "Ada kekurangan"],
    ])("%s: %s", (_name, quantity_flags, text) => {
        feed = feedOf(parsePage([{ status: "RECEIVED", quantity_flags }]));
        renderList({ tab: "history" });
        expect(within(statusCell()).getByText(text)).toBeTruthy();
    });

    test("AC36: a cancelled PO shows no flag", () => {
        feed = feedOf(parsePage([{ status: "CANCELLED", quantity_flags: [] }]));
        renderList({ tab: "history" });
        expect(statusCell().textContent).not.toMatch(/kelebihan|kekurangan/i);
    });
});

test("history uses the same column menu and keeps status, remark and filters in a phone card", () => {
    feed = { ...feedOf(parsePage([{ status: "RECEIVED", tracking_status: "COMPLETED", remark: {
        text: "Sudah lengkap", version: 1, updated_by: "rina@test.local", updated_at: "2026-12-14T03:00:00.000Z",
    } }])), hasNextPage: true };
    const search = { tab: "history", category: "LOCAL", tracking_status: "COMPLETED" };
    renderList(search);
    expect(screen.getByRole("button", { name: "Kolom" })).toBeTruthy();
    vi.stubGlobal("innerWidth", 390);
    fireEvent(window, new Event("resize"));
    expect(screen.queryByRole("table")).toBeNull();
    const card = within(screen.getByRole("article"));
    expect(card.getByText("Selesai")).toBeTruthy();
    expect(card.getByRole("button", { name: /Keterangan PO/ }).textContent).toBe("Sudah lengkap");
    expect(JSON.parse(card.getByRole("link").getAttribute("data-search")!)).toEqual(search);
    act(() => liveObserver()?.fire());
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
});
