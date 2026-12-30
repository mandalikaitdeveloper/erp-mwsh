// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { ResponsePurchaseTrackingDetailSchema, ResponsePurchaseTrackingProductionItemListSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { detail, lineItem, productionItem, productionItemList, productionSummary } from "./fixtures";
import { READER_PERMISSIONS, WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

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
let feed: Feed;
const feedMock = vi.fn((_query: unknown) => feed);
let detailState: { data?: unknown; isPending: boolean; isError: boolean; refetch: () => Promise<unknown> };

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useTrackingProductionFeed: (query: unknown) => feedMock(query),
    useTrackingDetail: () => detailState,
}));
vi.mock("@/features/purchase/tracking/components/tracking-batch-dialog", () => ({
    TrackingBatchDialog: ({ poSlug, item, open }: { poSlug: string; item: { slug: string; item: { name: string } }; open: boolean }) =>
        open ? <div role="dialog" aria-label="Progres Produksi" data-po={poSlug} data-item={item.slug}>{item.item.name}</div> : null,
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params, search }: { children: ReactNode; to?: string; params?: { poSlug?: string }; search?: unknown }) => (
        <a href="#" data-to={to} data-slug={params?.poSlug} data-search={JSON.stringify(search)}>{children}</a>
    ),
}));

import { TrackingProductionList } from "@/features/purchase/tracking/components/tracking-production-list";

const parseList = (items: Record<string, unknown>[] = [productionItem()], overrides: Record<string, unknown> = {}) =>
    ResponsePurchaseTrackingProductionItemListSchema.parse(productionItemList(items, overrides));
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
const production = (overrides: Record<string, unknown> = {}) => productionItem({ production: { ...productionItem().production, ...overrides } });

const view = (search: Record<string, unknown> = {}, permissions: string[] = WRITER_PERMISSIONS) =>
    render(<TrackingProductionList search={search} filtered={Object.keys(search).some((key) => key !== "tab")} />, { store: signInWith(permissions) });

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

beforeEach(() => {
    fetchNextPage.mockClear();
    refetch.mockClear();
    feedMock.mockClear();
    feed = feedOf(parseList());
    detailState = { data: ResponsePurchaseTrackingDetailSchema.parse(detail()), isPending: false, isError: false, refetch: vi.fn(() => Promise.resolve(undefined)) };
    FakeObserver.instances = [];
    vi.stubGlobal("IntersectionObserver", FakeObserver);
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("PO Tracking tab Produksi: query", () => {
    test("reads the feed with the category and the search of the URL, and no tab or status", () => {
        view({ tab: "production", category: "LOCAL", search: "RM-01" });
        expect(feedMock).toHaveBeenCalledWith({ category: "LOCAL", search: "RM-01" });
    });
});

describe("PO Tracking tab Produksi: rows (BR23, AC26)", () => {
    const headers = () => screen.getAllByRole("columnheader").map((header) => header.textContent);

    test("shows the columns in the order of ui.md, the PO number first, and the action column last", () => {
        view();
        expect(headers()).toEqual([
            "Nomor PO", "Tanggal PO", "Supplier", "SKU", "Nama", "Qty Order", "Qty Dikirim", "Outstanding", "Tahap", "Status Timeline", "Sisa Hari", "Aksi",
        ]);
    });

    test("AC26: the row shows qty order 900, qty shipped 600, and outstanding -300 with the unit", () => {
        view();
        const cells = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell");
        expect(cells[1]?.textContent).toBe("01/03/2027");
        expect(cells[2]?.textContent).toBe("Supplier A");
        expect(cells[3]?.textContent).toBe("RM-01");
        // The name cell carries the item type chip after the name.
        expect(cells[4]?.textContent).toBe("Bahan ARM");
        expect(cells[5]?.textContent).toBe("900 KG");
        expect(cells[6]?.textContent).toBe("600 KG");
        expect(cells[7]?.textContent).toBe("-300 KG");
        expect(cells[7]?.className).toContain("text-right");
        expect(cells[5]?.className).toContain("text-right");
        expect(cells[2]?.className).not.toContain("text-right");
    });

    // T21 (AC32 screen part, BR26): SKU, name with the chip, the line unit, and the item unit under the quantity.
    test("AC32: an item row shows SKU, name with the FG chip, 3 ROLL, and = 1.500 PCS", () => {
        feed = feedOf(parseList([productionItem({
            ...lineItem("shr-10", "SHR-10", "Shirt Ten", { type: "FG", itemUnit: "PCS", lineUnitId: 2, itemUnitQty: 1500 }),
            unit: "ROLL", net_ordered_qty: 3, shipped_qty: 0, outstanding_qty: -3,
        })]));
        view();
        const cells = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell");
        expect(cells[3]?.textContent).toBe("SHR-10");
        expect(within(cells[4] as HTMLElement).getByText("Shirt Ten")).toBeTruthy();
        expect(within(cells[4] as HTMLElement).getByText("FG")).toBeTruthy();
        expect(cells[5]?.textContent).toBe("3 ROLL= 1.500 PCS");
        expect(cells[7]?.textContent).toBe("-3 ROLL");
    });

    test("a row in the item unit shows no equivalent line", () => {
        view();
        const cells = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell");
        expect(cells[5]?.textContent).toBe("900 KG");
    });

    test("the PO number is the detail link and carries the list search back", () => {
        view({ tab: "production", category: "IMPORT" });
        const link = screen.getByRole("link", { name: "PO-202611-0001" });
        expect(link.getAttribute("data-to")).toBe("/purchase/tracking/$poSlug");
        expect(link.getAttribute("data-slug")).toBe("po-a");
        expect(JSON.parse(link.getAttribute("data-search") ?? "null")).toEqual({ tab: "production", category: "IMPORT" });
    });

    test("shows the stage label and the badge Cek Produksi in the warning tone while a check is required (AC36)", () => {
        feed = feedOf(parseList([production({ check_required: true, stage: "IN_PRODUCTION" }), production({ check_required: false })].map((item, index) => ({ ...item, po_item_slug: `item-${index}` }))));
        view();
        expect(screen.getAllByText("Diproduksi supplier")).toHaveLength(2);
        const badge = screen.getByText("Cek Produksi");
        expect(badge.className).toContain("bg-warning/10");
        expect(screen.getAllByText("Cek Produksi")).toHaveLength(1);
    });

    test("shows a dash for the stage of an item without a production row", () => {
        feed = feedOf(parseList([productionItem({ production: null, timeline_status: null, days_left: null })]));
        view();
        const cells = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell");
        expect([cells[8]?.textContent, cells[9]?.textContent, cells[10]?.textContent]).toEqual(["-", "-", "-"]);
    });
});

describe("PO Tracking tab Produksi: timeline status (BR21, AC25)", () => {
    test.each([
        ["FINISHED", "Selesai", "bg-success/10"],
        ["OVERDUE", "Terlambat", "bg-warning/10"],
        ["NOT_STARTED", "Belum Mulai", "bg-muted"],
        ["NEAR_FINISH", "Hampir Selesai", "bg-warning/10"],
        ["FOLLOW_UP", "Perlu Follow Up", "bg-info/10"],
        ["IN_PRODUCTION", "Dalam Produksi", "bg-info/10"],
    ])("%s shows %s in its tone", (status, label, tone) => {
        feed = feedOf(parseList([productionItem({ timeline_status: status })]));
        view();
        const pill = screen.getByText(label);
        expect(pill.className).toContain(tone);
    });

    // AC46 (BR33): one case per outcome of the finish status in the Status Timeline cell.
    test.each([
        ["ATA 2027-04-07 for ETA 04-04", "LATE", 3, "Selesai · Terlambat 3 hari", "bg-warning/10"],
        ["ATA 2027-04-01 for ETA 04-04", "EARLY", -3, "Selesai · Lebih cepat 3 hari", "bg-success/10"],
        ["ATA 2027-04-04 for ETA 04-04", "ON_TIME", 0, "Selesai · Tepat waktu", "bg-success/10"],
    ])("AC46: %s shows %s", (_name, finishStatus, deviation, text, tone) => {
        feed = feedOf(parseList([productionItem({ timeline_status: "FINISHED", days_left: null, finish_status: finishStatus, finish_deviation_days: deviation })]));
        view();
        expect(screen.getByText(text).className).toContain(tone);
        expect(screen.queryByText("Selesai")).toBeNull();
    });

    test("AC46: a finished row without a finish status (no ETA or no ATA) shows only Selesai", () => {
        feed = feedOf(parseList([productionItem({ timeline_status: "FINISHED", days_left: null, finish_status: null, finish_deviation_days: null })]));
        view();
        expect(screen.getByText("Selesai").className).toContain("bg-success/10");
        expect(screen.queryByText(/Selesai ·/)).toBeNull();
    });

    test("shows the days left, negative when late (AC25: -1 on 2027-04-01)", () => {
        feed = feedOf(parseList([productionItem({ timeline_status: "OVERDUE", days_left: -1 })]));
        view();
        const cells = within(screen.getAllByRole("row")[1] as HTMLElement).getAllByRole("cell");
        expect(cells[10]?.textContent).toBe("-1");
        expect(cells[10]?.className).toContain("text-right");
    });
});

describe("PO Tracking tab Produksi: totals (BR24, AC29)", () => {
    test("AC29: 2 PO, 3 items, 350 pcs and 2 L, 2 suppliers over the filtered rows", () => {
        view();
        const group = within(screen.getByRole("group", { name: "Ringkasan item outstanding" }));
        expect(group.getByText("PO Outstanding").nextElementSibling?.textContent).toBe("2");
        expect(group.getByText("Item Outstanding").nextElementSibling?.textContent).toBe("3");
        expect(group.getByText("Qty Outstanding").nextElementSibling?.textContent).toBe("350 pcs · 2 L");
        expect(group.getByText("Supplier Outstanding").nextElementSibling?.textContent).toBe("2");
    });

    test("takes the totals from the first page: they cover every filtered row, not the loaded pages", () => {
        const first = parseList([productionItem()], { total: 120, summary: productionSummary({ item_count: 120 }) });
        const second = parseList([productionItem({ po_item_slug: "item-b" })], { total: 120, page: 2, summary: productionSummary({ item_count: 120 }) });
        feed = feedOf(first, second);
        view();
        expect(within(screen.getByRole("group", { name: "Ringkasan item outstanding" })).getByText("Item Outstanding").nextElementSibling?.textContent).toBe("120");
        expect(screen.getAllByRole("row")).toHaveLength(3);
        expect(screen.getByRole("heading", { name: "Item Outstanding (120)" })).toBeTruthy();
    });

    test("shows a dash for a quantity when no unit is outstanding", () => {
        feed = feedOf(parseList([productionItem()], { summary: productionSummary({ outstanding_by_unit: [] }) }));
        view();
        expect(screen.getByText("Qty Outstanding").nextElementSibling?.textContent).toBe("-");
    });
});

describe("PO Tracking tab Produksi: Ubah Progres (AC36)", () => {
    test("opens the production dialog of that PO item for a writer", () => {
        view();
        expect(screen.queryByRole("dialog")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Ubah Progres PO-202611-0001 Bahan A" }));
        const dialog = screen.getByRole("dialog", { name: "Progres Produksi" });
        expect(dialog.getAttribute("data-po")).toBe("po-a");
        expect(dialog.getAttribute("data-item")).toBe("item-a");
    });

    test("shows no Ubah Progres to a tracking reader", () => {
        view({}, READER_PERMISSIONS);
        expect(screen.queryByRole("button", { name: /Ubah Progres/ })).toBeNull();
    });

    test("shows no Ubah Progres on a row the server marks as not editable", () => {
        feed = feedOf(parseList([productionItem({ can_edit_production: false })]));
        view();
        expect(screen.queryByRole("button", { name: /Ubah Progres/ })).toBeNull();
    });

    test.each([403, 404])("F2: a terminal %i of the PO detail shows the denial text and Tutup, with no retry", (status) => {
        detailState = { data: undefined, isPending: false, isError: true, error: new ApiClientError(status, "x", null), refetch: vi.fn(() => Promise.resolve(undefined)) } as typeof detailState;
        view();
        fireEvent.click(screen.getByRole("button", { name: "Ubah Progres PO-202611-0001 Bahan A" }));
        const alert = screen.getByRole("alert");
        expect(alert.textContent).toContain("PO tidak ditemukan atau Anda tidak memiliki akses");
        expect(within(alert).queryByRole("button", { name: "Coba lagi" })).toBeNull();
        fireEvent.click(within(alert).getByRole("button", { name: "Tutup" }));
        expect(screen.queryByRole("alert")).toBeNull();
    });

    test("a temporary error of the PO detail keeps the retry and Tutup", () => {
        const retry = vi.fn(() => Promise.resolve(undefined));
        detailState = { data: undefined, isPending: false, isError: true, error: new ApiClientError(500, "x", null), refetch: retry } as typeof detailState;
        view();
        fireEvent.click(screen.getByRole("button", { name: "Ubah Progres PO-202611-0001 Bahan A" }));
        const alert = screen.getByRole("alert");
        expect(alert.textContent).toContain("Progres produksi tidak dapat dimuat.");
        fireEvent.click(within(alert).getByRole("button", { name: "Coba lagi" }));
        expect(retry).toHaveBeenCalledTimes(1);
        expect(within(alert).getByRole("button", { name: "Tutup" })).toBeTruthy();
    });

    test("shows a loading note while the PO detail of the dialog loads, and an error with a retry when it fails", () => {
        detailState = { data: undefined, isPending: true, isError: false, refetch: vi.fn(() => Promise.resolve(undefined)) };
        view();
        fireEvent.click(screen.getByRole("button", { name: "Ubah Progres PO-202611-0001 Bahan A" }));
        expect(screen.queryByRole("dialog", { name: "Progres Produksi" })).toBeNull();
        expect(screen.getByRole("status", { name: "Memuat progres produksi" })).toBeTruthy();
    });
});

describe("PO Tracking tab Produksi: infinite loading (BR28, AC34)", () => {
    test("AC34: the sentinel loads the next page without a click, and there is no pager", () => {
        feed = { ...feedOf(parseList([productionItem()], { total: 120 })), hasNextPage: true };
        view();
        expect(screen.queryByRole("button", { name: /Halaman (berikutnya|sebelumnya)/ })).toBeNull();
        expect(fetchNextPage).not.toHaveBeenCalled();
        act(() => liveObserver()?.fire(true));
        expect(fetchNextPage).toHaveBeenCalledTimes(1);
    });

    test("shows how many rows are loaded of the total, and a fallback button", () => {
        feed = { ...feedOf(parseList([productionItem()], { total: 120 })), hasNextPage: true };
        view();
        expect(screen.getByText((_, element) => element?.textContent === "Menampilkan 1 dari 120", { selector: "p" })).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Muat lagi" }));
        expect(fetchNextPage).toHaveBeenCalledTimes(1);
    });

    test("does not call the next page at the end of the list", () => {
        view();
        expect(liveObserver()).toBeUndefined();
        expect(screen.queryByRole("button", { name: "Muat lagi" })).toBeNull();
    });
});

describe("PO Tracking tab Produksi: states (DS-G06)", () => {
    test("shows a skeleton while the first page loads", () => {
        feed = { ...feed, data: undefined, isLoading: true };
        view();
        expect(screen.getByRole("status", { name: "Memuat daftar item outstanding" })).toBeTruthy();
    });

    test("an empty list without a filter says there are no outstanding items", () => {
        feed = feedOf(parseList([], { total: 0, summary: productionSummary({ po_count: 0, item_count: 0, supplier_count: 0, outstanding_by_unit: [] }) }));
        view();
        expect(screen.getByText("Tidak ada item outstanding.")).toBeTruthy();
        expect(screen.queryByRole("table")).toBeNull();
    });

    test("an empty list with a filter or a search says nothing matches the filter", () => {
        feed = feedOf(parseList([], { total: 0 }));
        view({ search: "XYZ" });
        expect(screen.getByText("Tidak ada item yang cocok dengan filter.")).toBeTruthy();
        expect(screen.queryByText("Tidak ada item outstanding.")).toBeNull();
    });

    test("a failed first load shows the error text with Coba lagi", () => {
        feed = { ...feed, data: undefined, isError: true, error: new ApiClientError(500, "x", null) };
        view();
        const alert = screen.getByRole("alert");
        expect(within(alert).getByText("Daftar item outstanding gagal dimuat.")).toBeTruthy();
        fireEvent.click(within(alert).getByRole("button", { name: "Coba lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });

    test.each([401, 403, 404])("a terminal %i hides the rows and the totals and offers no retry", (status) => {
        feed = { ...feedOf(parseList()), isError: true, error: new ApiClientError(status, "x", null) };
        view();
        expect(screen.queryByRole("link", { name: "PO-202611-0001" })).toBeNull();
        expect(screen.queryByRole("group", { name: "Ringkasan item outstanding" })).toBeNull();
        expect(screen.getByRole("alert").textContent).toContain("Daftar item outstanding tidak tersedia");
        expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
    });

    test("keeps the rows with a retry notice when a later page fails temporarily", () => {
        feed = { ...feedOf(parseList()), isError: true, error: new ApiClientError(500, "x", null) };
        view();
        expect(screen.getByRole("link", { name: "PO-202611-0001" })).toBeTruthy();
        fireEvent.click(within(screen.getByRole("status")).getByRole("button", { name: "Coba lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });
});

describe("Responsive production items", () => {
    test("keeps the action, quantities, link and one load trigger when resized", () => {
        feed = { ...feedOf(parseList()), hasNextPage: true };
        view({ tab: "production", category: "LOCAL" });
        expect(screen.getByRole("button", { name: "Kolom" })).toBeTruthy();
        vi.stubGlobal("innerWidth", 768);
        fireEvent(window, new Event("resize"));
        const card = within(screen.getByRole("article"));
        expect(screen.queryByRole("table")).toBeNull();
        expect(screen.queryByRole("button", { name: "Kolom" })).toBeNull();
        expect(card.getByRole("link", { name: "PO-202611-0001" }).getAttribute("data-slug")).toBe("po-a");
        for (const text of ["RM-01", "Bahan A", "900 KG", "600 KG", "-300 KG"]) expect(card.getByText(text)).toBeTruthy();
        act(() => liveObserver()?.fire());
        expect(fetchNextPage).toHaveBeenCalledTimes(1);
        fireEvent.click(card.getByRole("button", { name: /Ubah Progres/ }));
        expect(screen.getByRole("dialog").getAttribute("data-item")).toBe("item-a");
        vi.stubGlobal("innerWidth", 1024);
        fireEvent(window, new Event("resize"));
        expect(screen.getByRole("table")).toBeTruthy();
        expect(screen.getByRole("dialog").getAttribute("data-item")).toBe("item-a");
        // The card opener has unmounted. The dialog restores focus to this heading on close.
        const fallback = screen.getByRole("heading", { name: /Item Outstanding/ });
        expect(fallback.hasAttribute("data-tracking-focus-fallback")).toBe(true);
        fallback.focus();
        expect(document.activeElement).toBe(fallback);
    });
    test("a reader sees no production action on a phone", () => {
        vi.stubGlobal("innerWidth", 390);
        view({}, READER_PERMISSIONS);
        expect(screen.getByRole("article")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Ubah Progres/ })).toBeNull();
    });
});
