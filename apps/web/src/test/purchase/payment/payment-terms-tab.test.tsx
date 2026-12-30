// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render as baseRender, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ResponsePurchasePaymentTermSchema, ResponsePurchasePaymentTermListSchema } from "@erp/shared/purchase/payment/payment.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { PURCHASE_PAYMENT_KEY } from "@/features/purchase/payment/payment.queries";
import { testUser } from "../tracking/render-with-store";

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
const feedMock = vi.fn((_query: unknown, _active?: boolean) => feed);
const summaryHook = vi.fn();
const detailMock = vi.fn((_slug: string | null) => ({ data: undefined as unknown, isError: false, isLoading: false }));
let feed: Feed;

vi.mock("@/features/purchase/payment/use.payment", () => ({
    usePaymentTermsFeed: (query: unknown, active?: boolean) => feedMock(query, active),
    usePaymentSummary: () => summaryHook(),
}));
vi.mock("@/features/purchase/po/use.po", () => ({ usePurchaseOrderDetail: (slug: string | null) => detailMock(slug) }));
vi.mock("@/features/purchase/po/components/payment/record-payment-dialog", () => ({
    RecordPaymentDialog: ({ open, onOpenChange, po, onRecorded }: { open: boolean; onOpenChange: (open: boolean) => void; po: { slug: string }; onRecorded?: () => void }) =>
        open ? (
            <div role="dialog" aria-label="Catat Pembayaran" data-po={po.slug}>
                <button type="button" onClick={() => onRecorded?.()}>Simpan dummy</button>
                <button type="button" onClick={() => onOpenChange(false)}>Tutup dummy</button>
            </div>
        ) : null,
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params }: { children: ReactNode; to?: string; params?: { slug?: string } }) => (
        <a href="#" data-to={to} data-slug={params?.slug}>{children}</a>
    ),
}));

import { PaymentTermsTab } from "@/features/purchase/payment/components/payment-terms-tab";

const term = (overrides: Record<string, unknown> = {}) =>
    ResponsePurchasePaymentTermSchema.parse({
        po: { slug: "po-a", po_number: "PO-A" },
        supplier: { slug: "sup-a", name: "PT Aroma" },
        category: "LOCAL",
        currency: "IDR",
        po_remaining_amount: 40_000_000,
        term_slug: "term-2",
        term_number: 2,
        term_count: 3,
        due_date: "2027-01-15",
        days_to_due: 0,
        amount: 40_000_000,
        paid_amount: 0,
        remaining_amount: 40_000_000,
        remaining_amount_idr: 40_000_000,
        status: "DUE_TODAY",
        flags: { partially_paid: false, missing_invoice: false },
        invoices: [],
        ...overrides,
    });
const page = (items: ReturnType<typeof term>[], total = items.length, n = 1) => ResponsePurchasePaymentTermListSchema.parse({ items, total, page: n, take: 50 });
const feedOf = (...pages: ReturnType<typeof page>[]): Feed => ({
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

const READ = [PERMISSIONS.purchase.paymentRead, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.importRead];
let client: QueryClient;

function renderTab({ permissions = READ, filtered = false, onReset = vi.fn() }: { permissions?: string[]; filtered?: boolean; onReset?: () => void } = {}) {
    const store = createStore();
    store.set(currentUserAtom, testUser(permissions));
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}><Provider store={store}>{children}</Provider></QueryClientProvider>
    );
    return baseRender(<PaymentTermsTab query={{ set: "open" }} filtered={filtered} onReset={onReset} />, { wrapper: Wrapper });
}
const cellsOfRow = (index: number) => within(screen.getAllByRole("row")[index] as HTMLElement).getAllByRole("cell");

beforeEach(() => {
    for (const mock of [fetchNextPage, refetch, feedMock, summaryHook, detailMock]) mock.mockClear();
    feed = feedOf(page([term()]));
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    FakeObserver.instances = [];
    vi.stubGlobal("IntersectionObserver", FakeObserver);
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("tab Termin: rows and labels (BR24, AC36)", () => {
    test("one feed and one action per eligible term across tablet and desktop layouts", () => {
        vi.stubGlobal("innerWidth", 390);
        feed = { ...feedOf(page([term(), term({ term_slug: "term-3", term_number: 3 })], 80)), hasNextPage: true };
        renderTab({ permissions: [...READ, poPermission("LOCAL", "pay")] });
        const cards = screen.getAllByRole("article");
        expect(cards).toHaveLength(2);
        expect(cards[0]?.textContent).toContain("2 / 3");
        expect(cards[1]?.textContent).toContain("3 / 3");
        expect(cards[1]?.textContent).toContain("Hari ini");
        expect(cards[1]?.textContent).toContain("Rp40.000.000");
        expect(screen.queryByRole("table")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Muat lagi" }));
        expect(fetchNextPage).toHaveBeenCalledTimes(1);
        for (const width of [1024, 1023]) {
            act(() => {
                vi.stubGlobal("innerWidth", width);
                window.dispatchEvent(new Event("resize"));
            });
            expect(screen.queryAllByRole("article")).toHaveLength(width === 1024 ? 0 : 2);
            expect(screen.getAllByRole("button", { name: "Catat Pembayaran" })).toHaveLength(2);
            expect(FakeObserver.instances.filter((observer) => !observer.disconnected)).toHaveLength(1);
        }
        fireEvent.click(screen.getAllByRole("button", { name: "Catat Pembayaran" })[1]!);
        expect(detailMock).toHaveBeenLastCalledWith("po-a");
    });

    test("a phone shows an unscheduled PO without exposing payment to a reader", () => {
        vi.stubGlobal("innerWidth", 320);
        feed = feedOf(page([term({ status: "NOT_SCHEDULED", term_slug: null, term_number: null, term_count: 0, due_date: null, days_to_due: null })]));
        renderTab();
        expect(screen.getByRole("article").textContent).toContain("Belum Dijadwalkan");
        expect(screen.queryByRole("button", { name: "Catat Pembayaran" })).toBeNull();
    });

    test("reads the feed with the query of the page", () => {
        renderTab();
        expect(feedMock).toHaveBeenCalledWith({ set: "open" }, undefined);
    });

    test("AC36: an Overdue term with a missing invoice shows 'Lewat Jatuh Tempo' and 'Invoice Belum Ada', never 'Terlambat'", () => {
        feed = feedOf(page([term({ status: "OVERDUE", days_to_due: -1, flags: { partially_paid: false, missing_invoice: true } })]));
        renderTab();
        const status = (cellsOfRow(1)[8] as HTMLElement).textContent ?? "";
        expect(status).toContain("Lewat Jatuh Tempo");
        expect(status).toContain("Invoice Belum Ada");
        expect(document.body.textContent).not.toMatch(/Terlambat/);
    });

    test.each([
        ["NOT_SCHEDULED", "Belum Dijadwalkan"],
        ["SCHEDULED", "Terjadwal"],
        ["UPCOMING", "Segera Jatuh Tempo"],
        ["DUE_TODAY", "Jatuh Tempo Hari Ini"],
        ["OVERDUE", "Lewat Jatuh Tempo"],
        ["PAID", "Lunas"],
    ] as const)("BR24: status %s reads %s", (status, label) => {
        feed = feedOf(page([term({ status })]));
        renderTab();
        expect((cellsOfRow(1)[8] as HTMLElement).textContent).toContain(label);
    });

    test("the flag Partially Paid reads 'Dibayar Sebagian'", () => {
        feed = feedOf(page([term({ status: "SCHEDULED", paid_amount: 10, remaining_amount: 30, flags: { partially_paid: true, missing_invoice: false } })]));
        renderTab();
        expect((cellsOfRow(1)[8] as HTMLElement).textContent).toContain("Dibayar Sebagian");
    });

    test("DS-G02: the first column is the PO number, a link to the PO detail", () => {
        renderTab();
        const link = within(cellsOfRow(1)[0] as HTMLElement).getByRole("link");
        expect(link.textContent).toBe("PO-A");
        expect([link.getAttribute("data-to"), link.getAttribute("data-slug")]).toEqual(["/purchase/po/$slug", "po-a"]);
    });

    test("term number and due date: '2 / 3', the date, and the muted hint from days_to_due", () => {
        renderTab();
        const cells = cellsOfRow(1);
        expect(cells[3]?.textContent).toBe("2 / 3");
        expect(cells[4]?.textContent).toBe("15/01/2027Hari ini");
        for (const [days, hint] of [[3, "H-3"], [-5, "Lewat 5 hari"]] as const) {
            cleanup();
            feed = feedOf(page([term({ days_to_due: days })]));
            renderTab();
            expect(cellsOfRow(1)[4]?.textContent).toContain(hint);
        }
    });

    test("a Not Scheduled row shows a dash for the term and the due date", () => {
        feed = feedOf(page([term({ status: "NOT_SCHEDULED", term_slug: null, term_number: null, term_count: 0, due_date: null, days_to_due: null })]));
        renderTab();
        expect([cellsOfRow(1)[3]?.textContent, cellsOfRow(1)[4]?.textContent]).toEqual(["–", "–"]);
    });

    test("amounts: a foreign currency row shows its own currency and the IDR remainder in brackets", () => {
        feed = feedOf(page([term({ currency: "USD", amount: 1000, paid_amount: 0, remaining_amount: 1000, remaining_amount_idr: 16_000_000 })]));
        renderTab();
        const cells = cellsOfRow(1);
        expect([cells[5]?.textContent, cells[6]?.textContent]).toEqual(["$1.000,00", "$0,00"]);
        expect(cells[7]?.textContent).toBe("$1.000,00(Rp16.000.000)");
    });
});

describe("tab Termin: Catat Pembayaran (BR18, BR19, AC25)", () => {
    test("AC25: the row button is hidden without the pay key of the row category", () => {
        renderTab({ permissions: [...READ, poPermission("IMPORT", "pay")] });
        expect(screen.queryByRole("button", { name: "Catat Pembayaran" })).toBeNull();
    });

    test("the button shows with the pay key of the row category", () => {
        renderTab({ permissions: [...READ, poPermission("LOCAL", "pay")] });
        expect(screen.getByRole("button", { name: "Catat Pembayaran" })).toBeTruthy();
    });

    test("the button is hidden when the PO remainder is 0", () => {
        feed = feedOf(page([term({ po_remaining_amount: 0 })]));
        renderTab({ permissions: [...READ, poPermission("LOCAL", "pay")] });
        expect(screen.queryByRole("button", { name: "Catat Pembayaran" })).toBeNull();
    });

    test("a click loads the PO detail by the PO slug, then opens the existing dialog with it", () => {
        renderTab({ permissions: [...READ, poPermission("LOCAL", "pay")] });
        expect(detailMock).toHaveBeenLastCalledWith(null);
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        expect(detailMock).toHaveBeenLastCalledWith("po-a");
        expect(screen.queryByRole("dialog")).toBeNull();
        detailMock.mockImplementation(() => ({ data: { slug: "po-a" }, isError: false, isLoading: false }));
        cleanup();
        renderTab({ permissions: [...READ, poPermission("LOCAL", "pay")] });
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        expect(screen.getByRole("dialog", { name: "Catat Pembayaran" }).getAttribute("data-po")).toBe("po-a");
        detailMock.mockImplementation(() => ({ data: undefined, isError: false, isLoading: false }));
    });

    test("while the detail loads the row button is disabled and reads 'Memuat...'", () => {
        detailMock.mockImplementation((slug) => ({ data: undefined, isError: false, isLoading: slug !== null }));
        renderTab({ permissions: [...READ, poPermission("LOCAL", "pay")] });
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        const busy = screen.getByRole("button", { name: "Memuat..." });
        expect(busy.hasAttribute("disabled")).toBe(true);
        detailMock.mockImplementation(() => ({ data: undefined, isError: false, isLoading: false }));
    });

    test("a saved payment invalidates the summary, terms, payments, and forecast reads", () => {
        detailMock.mockImplementation(() => ({ data: { slug: "po-a" }, isError: false, isLoading: false }));
        const spy = vi.spyOn(client, "invalidateQueries");
        renderTab({ permissions: [...READ, poPermission("LOCAL", "pay")] });
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan dummy" }));
        expect(spy.mock.calls.map(([filters]) => filters)).toEqual([
            { queryKey: [PURCHASE_PAYMENT_KEY, "summary"], type: "all" },
            { queryKey: [PURCHASE_PAYMENT_KEY, "terms"], type: "all" },
            { queryKey: [PURCHASE_PAYMENT_KEY, "payments"], type: "all" },
            { queryKey: [PURCHASE_PAYMENT_KEY, "forecast"], type: "all" },
        ]);
        detailMock.mockImplementation(() => ({ data: undefined, isError: false, isLoading: false }));
    });
});

describe("tab Termin: infinite list (BR23, AC35)", () => {
    const longFeed = (overrides: Partial<Feed> = {}): Feed => ({ ...feedOf(page([term()], 120)), hasNextPage: true, ...overrides });

    test("shows the counter and a visible 'Muat lagi' button while a next page exists", () => {
        feed = longFeed();
        renderTab();
        expect(screen.getByText(/Menampilkan/).textContent).toBe("Menampilkan 1 dari 120");
        const button = screen.getByRole("button", { name: "Muat lagi" });
        expect(button.hasAttribute("disabled")).toBe(false);
        fireEvent.click(button);
        expect(fetchNextPage).toHaveBeenCalledTimes(1);
    });

    test("AC35: the sentinel reaching the viewport loads the next page without a click", () => {
        feed = longFeed();
        renderTab();
        expect(fetchNextPage).not.toHaveBeenCalled();
        act(() => liveObserver()?.fire(true));
        expect(fetchNextPage).toHaveBeenCalledTimes(1);
    });

    test("while the next page loads the button is disabled and reads 'Memuat...', the counter stays", () => {
        feed = longFeed({ isFetchingNextPage: true });
        renderTab();
        expect(screen.getByRole("button", { name: "Memuat..." }).hasAttribute("disabled")).toBe(true);
        expect(screen.getByText(/Menampilkan/).textContent).toBe("Menampilkan 1 dari 120");
        act(() => liveObserver()?.fire(true));
        expect(fetchNextPage).not.toHaveBeenCalled();
    });

    test("on the last page the button is hidden", () => {
        feed = feedOf(page([term()], 1));
        renderTab();
        expect(screen.queryByRole("button", { name: /Muat lagi|Memuat/ })).toBeNull();
        expect(screen.getByText(/Menampilkan/).textContent).toBe("Menampilkan 1 dari 1");
    });

    test("the tab does not read the cards: loading a page never touches the summary (AC35)", () => {
        feed = longFeed();
        renderTab();
        act(() => liveObserver()?.fire(true));
        expect(summaryHook).not.toHaveBeenCalled();
    });
});

describe("tab Termin: states (DS-G06, FU04)", () => {
    test("loading: a skeleton with an accessible name", () => {
        feed = { ...feedOf(), data: undefined, isLoading: true };
        renderTab();
        expect(screen.getByRole("status", { name: "Memuat daftar termin" })).toBeTruthy();
    });

    test("empty without a filter", () => {
        feed = feedOf(page([]));
        renderTab();
        expect(screen.getByText("Belum ada termin pembayaran untuk PO yang sedang berjalan.")).toBeTruthy();
    });

    test("empty with a filter shows its own text and Reset", () => {
        feed = feedOf(page([]));
        const onReset = vi.fn();
        renderTab({ filtered: true, onReset });
        expect(screen.getByText("Tidak ada termin yang cocok dengan filter.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Reset" }));
        expect(onReset).toHaveBeenCalledTimes(1);
    });

    test("a failed first load shows the Alert with Muat Ulang", () => {
        feed = { ...feedOf(), data: undefined, isError: true, error: new Error("x") };
        renderTab();
        expect(screen.getByRole("alert").textContent).toContain("Daftar termin gagal dimuat.");
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });
});
