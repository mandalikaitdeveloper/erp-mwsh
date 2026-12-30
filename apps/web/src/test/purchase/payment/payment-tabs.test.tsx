// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render as baseRender, screen, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import {
    ResponsePurchasePaymentForecastSchema,
    ResponsePurchasePaymentPaymentListSchema,
    ResponsePurchasePaymentPaymentSchema,
    ResponsePurchasePaymentTermListSchema,
    ResponsePurchasePaymentTermSchema,
    type ResponsePurchasePaymentTermDTO,
} from "@erp/shared/purchase/payment/payment.schema";
import { forecastPeriods } from "@erp/shared/purchase/payment/payment-term-status";
import { currentUserAtom } from "@/features/auth/auth.store";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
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
type Single = { data?: unknown; isLoading: boolean; isError: boolean; isFetching: boolean; refetch: () => Promise<unknown> };
const fetchNextPage = vi.fn(() => Promise.resolve(undefined));
const refetch = vi.fn(() => Promise.resolve(undefined));
const paymentsHook = vi.fn((_query: unknown) => paymentsFeed);
const termsHook = vi.fn((_query: unknown) => termsFeed);
const forecastHook = vi.fn((_query: unknown) => forecastRead);
let paymentsFeed: Feed;
let termsFeed: Feed;
let forecastRead: Single;

vi.mock("@/features/purchase/payment/use.payment", () => ({
    usePaymentPaymentsFeed: (query: unknown) => paymentsHook(query),
    usePaymentTermsFeed: (query: unknown) => termsHook(query),
    usePaymentForecast: (query: unknown) => forecastHook(query),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params }: { children: ReactNode; to?: string; params?: { slug?: string } }) => (
        <a href="#" data-to={to} data-slug={params?.slug}>{children}</a>
    ),
}));

import { PaymentForecastTab } from "@/features/purchase/payment/components/payment-forecast-tab";
import { PaymentHistoryTab } from "@/features/purchase/payment/components/payment-history-tab";
import { PaymentInvoicesTab } from "@/features/purchase/payment/components/payment-invoices-tab";

const NOW = new Date("2027-01-15T03:00:00Z");

const payment = (overrides: Record<string, unknown> = {}) =>
    ResponsePurchasePaymentPaymentSchema.parse({
        slug: "pay-1",
        paid_on: "2027-01-04",
        po: { slug: "po-a", po_number: "PO-A" },
        supplier: { slug: "sup-a", name: "PT Aroma" },
        category: "LOCAL",
        currency: "IDR",
        amount: 30_000_000,
        amount_idr: 30_000_000,
        status: "ACTIVE",
        note: "DP 30%",
        cancel_note: null,
        created_at: "2027-01-04T02:00:00.000Z",
        ...overrides,
    });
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
        flags: { partially_paid: false, missing_invoice: true },
        invoices: [],
        ...overrides,
    });
const feedOf = (pages: unknown[], overrides: Partial<Feed> = {}): Feed => ({
    data: { pages },
    isLoading: false,
    isError: false,
    isFetching: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage,
    refetch,
    ...overrides,
});
const paymentPage = (items: ReturnType<typeof payment>[], total = items.length) => ResponsePurchasePaymentPaymentListSchema.parse({ items, total, page: 1, take: 50 });
const termPage = (items: ResponsePurchasePaymentTermDTO[], total = items.length) => ResponsePurchasePaymentTermListSchema.parse({ items, total, page: 1, take: 50 });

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

const READ = [PERMISSIONS.purchase.paymentRead, PERMISSIONS.purchase.localRead];
function render(ui: ReactNode, permissions: string[] = READ) {
    const store = createStore();
    store.set(currentUserAtom, testUser(permissions));
    return baseRender(ui, { wrapper: ({ children }) => <Provider store={store}>{children}</Provider> });
}
const headers = () => screen.getAllByRole("columnheader").map((node) => node.textContent);
const cellsOfRow = (index: number) => within(screen.getAllByRole("row")[index] as HTMLElement).getAllByRole("cell");

beforeEach(() => {
    for (const mock of [fetchNextPage, refetch, paymentsHook, termsHook, forecastHook]) mock.mockClear();
    paymentsFeed = feedOf([paymentPage([payment()])]);
    termsFeed = feedOf([termPage([term()])]);
    forecastRead = { data: undefined, isLoading: false, isError: false, isFetching: false, refetch };
    FakeObserver.instances = [];
    vi.stubGlobal("IntersectionObserver", FakeObserver);
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("tab Riwayat Pembayaran (BR23, BR24)", () => {
    const renderHistory = (filtered = false, onReset = vi.fn()) => render(<PaymentHistoryTab query={{ set: "open" }} filtered={filtered} onReset={onReset} />);

    test("reads the feed with the query of the page", () => {
        renderHistory();
        expect(paymentsHook).toHaveBeenCalledWith({ set: "open" });
    });

    test("column order of ui.md", () => {
        renderHistory();
        expect(headers()).toEqual(["No. PO", "Tanggal Bayar", "Supplier", "Kategori", "Nominal", "Ekuivalen IDR", "Status", "Catatan"]);
    });

    test("DS-G02: the first column is the PO number, a link to the PO detail", () => {
        renderHistory();
        const link = within(cellsOfRow(1)[0] as HTMLElement).getByRole("link");
        expect([link.textContent, link.getAttribute("data-to"), link.getAttribute("data-slug")]).toEqual(["PO-A", "/purchase/po/$slug", "po-a"]);
    });

    test("the phone keeps cancelled notes and equivalents read-only", () => {
        vi.stubGlobal("innerWidth", 390);
        paymentsFeed = feedOf([paymentPage([payment({ status: "CANCELLED", cancel_note: "Dobel input", currency: "USD", amount: 500, amount_idr: 8_000_000 })])]);
        renderHistory();
        const card = within(screen.getByRole("article"));
        expect(card.getByText("Dibatalkan")).toBeTruthy();
        expect(card.getByText("Dobel input")).toBeTruthy();
        expect(card.getByText("$500,00")).toBeTruthy();
        expect(card.getByText("Rp8.000.000")).toBeTruthy();
        expect(card.queryByRole("button")).toBeNull();
    });

    test("an IDR row shows the date, the amount, a dash for the equivalent, Aktif, and the note", () => {
        renderHistory();
        const cells = cellsOfRow(1);
        expect(cells.map((cell) => cell.textContent)).toEqual(["PO-A", "04/01/2027", "PT Aroma", "Lokal", "Rp30.000.000", "–", "Aktif", "DP 30%"]);
    });

    test("a foreign currency row shows its own amount and the IDR equivalent", () => {
        paymentsFeed = feedOf([paymentPage([payment({ currency: "USD", amount: 500, amount_idr: 8_000_000 })])]);
        renderHistory();
        expect([cellsOfRow(1)[4]?.textContent, cellsOfRow(1)[5]?.textContent]).toEqual(["$500,00", "Rp8.000.000"]);
    });

    test("a cancelled payment reads Dibatalkan and shows the cancel note as a second line", () => {
        paymentsFeed = feedOf([paymentPage([payment({ status: "CANCELLED", note: "salah nominal", cancel_note: "Dobel input" })])]);
        renderHistory();
        expect(cellsOfRow(1)[6]?.textContent).toBe("Dibatalkan");
        expect(cellsOfRow(1)[7]?.textContent).toContain("salah nominal");
        expect(cellsOfRow(1)[7]?.textContent).toContain("Dobel input");
    });

    test("AC35: counter, visible 'Muat lagi', sentinel auto-load, and the busy state", () => {
        paymentsFeed = feedOf([paymentPage([payment()], 87)], { hasNextPage: true });
        renderHistory();
        expect(screen.getByText(/Menampilkan/).textContent).toBe("Menampilkan 1 dari 87");
        act(() => liveObserver()?.fire(true));
        expect(fetchNextPage).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole("button", { name: "Muat lagi" }));
        expect(fetchNextPage).toHaveBeenCalledTimes(2);
        cleanup();
        paymentsFeed = feedOf([paymentPage([payment()], 87)], { hasNextPage: true, isFetchingNextPage: true });
        renderHistory();
        expect(screen.getByRole("button", { name: "Memuat..." }).hasAttribute("disabled")).toBe(true);
    });

    test("states: loading, own empty texts, Reset under a filter, and a failed load", () => {
        paymentsFeed = { ...feedOf([]), data: undefined, isLoading: true };
        renderHistory();
        expect(screen.getByRole("status", { name: "Memuat riwayat pembayaran" })).toBeTruthy();
        cleanup();
        paymentsFeed = feedOf([paymentPage([])]);
        renderHistory();
        expect(screen.getByText("Belum ada pembayaran.")).toBeTruthy();
        cleanup();
        const onReset = vi.fn();
        renderHistory(true, onReset);
        expect(screen.getByText("Tidak ada pembayaran yang cocok dengan filter.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Reset" }));
        expect(onReset).toHaveBeenCalledTimes(1);
        cleanup();
        paymentsFeed = { ...feedOf([]), data: undefined, isError: true };
        renderHistory();
        expect(screen.getByRole("alert").textContent).toContain("Riwayat pembayaran gagal dimuat.");
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });
});

describe("tab Monitoring Invoice (BR9, BR23, AC27)", () => {
    const renderInvoices = (permissions: string[] = READ, onUploadInvoice = vi.fn(), filtered = false) =>
        render(<PaymentInvoicesTab query={{ set: "open", invoice: "all" }} filtered={filtered} onReset={vi.fn()} onUploadInvoice={onUploadInvoice} />, permissions);

    test("reads the terms feed with the invoice filter of the page", () => {
        renderInvoices();
        expect(termsHook).toHaveBeenCalledWith({ set: "open", invoice: "all" });
    });

    test("column order of ui.md", () => {
        renderInvoices();
        expect(headers()).toEqual(["No. PO", "Supplier", "Termin", "Jatuh Tempo", "Sisa", "Status", "Invoice", "Aksi"]);
    });

    test("BR24: a due term without an invoice reads 'Invoice Belum Ada', and the invoice cell shows a dash", () => {
        renderInvoices();
        expect(cellsOfRow(1)[5]?.textContent).toContain("Invoice Belum Ada");
        expect(cellsOfRow(1)[6]?.textContent).toBe("–");
        expect(document.body.textContent).not.toMatch(/Terlambat/);
    });

    test("only an eligible tablet card opens upload for its term and keeps legacy invoice details", () => {
        vi.stubGlobal("innerWidth", 768);
        const upload = vi.fn();
        termsFeed = feedOf([termPage([
            term({ invoices: [{ slug: "d2", invoice_number: null, invoice_date: null, title: "scan lama.pdf" }] }),
            term({ term_slug: null, term_number: null, term_count: 0, status: "NOT_SCHEDULED" }),
        ])]);
        renderInvoices([...READ, poPermission("LOCAL", "document")], upload);
        expect(screen.getAllByRole("article")).toHaveLength(2);
        expect(screen.getByText("scan lama.pdf")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Unggah Invoice" }));
        expect(upload).toHaveBeenCalledWith(expect.objectContaining({ term_slug: "term-2" }));
    });

    test("the invoice cell shows the number and the date, and the old document without fields", () => {
        termsFeed = feedOf([termPage([
            term({ invoices: [{ slug: "d1", invoice_number: "INV-2027-001", invoice_date: "2027-01-03", title: "Invoice Januari" }], flags: { partially_paid: false, missing_invoice: false } }),
            term({ term_slug: "term-3", invoices: [{ slug: "d2", invoice_number: null, invoice_date: null, title: "scan lama.pdf" }], flags: { partially_paid: false, missing_invoice: false } }),
        ])]);
        renderInvoices();
        expect(cellsOfRow(1)[6]?.textContent).toBe("INV-2027-001 · 03/01/2027");
        expect(cellsOfRow(2)[6]?.textContent).toContain("Invoice lama (tanpa nomor)");
        expect(cellsOfRow(2)[6]?.textContent).toContain("scan lama.pdf");
    });

    test("AC27: 'Unggah Invoice' shows only with the document key of the row category and passes the row", () => {
        const onUploadInvoice = vi.fn();
        renderInvoices([...READ, poPermission("LOCAL", "document")], onUploadInvoice);
        fireEvent.click(screen.getByRole("button", { name: "Unggah Invoice" }));
        expect(onUploadInvoice).toHaveBeenCalledTimes(1);
        expect(onUploadInvoice.mock.calls[0]?.[0]).toMatchObject({ po: { slug: "po-a" }, term_slug: "term-2", category: "LOCAL" });
    });

    test("'Unggah Invoice' is hidden without the document key of the row category", () => {
        renderInvoices([...READ, poPermission("IMPORT", "document"), poPermission("LOCAL", "pay")]);
        expect(screen.queryByRole("button", { name: "Unggah Invoice" })).toBeNull();
    });

    test("AC35: the next page loads from the sentinel and the button shows the counter", () => {
        termsFeed = feedOf([termPage([term()], 132)], { hasNextPage: true });
        renderInvoices();
        expect(screen.getByText(/Menampilkan/).textContent).toBe("Menampilkan 1 dari 132");
        act(() => liveObserver()?.fire(true));
        expect(fetchNextPage).toHaveBeenCalledTimes(1);
    });

    test("states: own empty texts and a failed load", () => {
        termsFeed = feedOf([termPage([])]);
        renderInvoices();
        expect(screen.getByText("Belum ada termin pembayaran untuk PO yang sedang berjalan.")).toBeTruthy();
        cleanup();
        renderInvoices(READ, vi.fn(), true);
        expect(screen.getByText("Tidak ada termin yang cocok dengan filter.")).toBeTruthy();
        cleanup();
        termsFeed = { ...feedOf([]), data: undefined, isError: true };
        renderInvoices();
        expect(screen.getByRole("alert").textContent).toContain("Monitoring invoice gagal dimuat.");
    });
});

describe("tab Forecast (BR7, BR8, BR24)", () => {
    const amount = (lines: { currency: string; amount: number }[], amountIdr: number, termCount: number) => ({ lines, amount_idr: amountIdr, term_count: termCount });
    const forecast = (overrides: Record<string, unknown> = {}) =>
        ResponsePurchasePaymentForecastSchema.parse({
            month: "2027-01",
            overdue: amount([{ currency: "IDR", amount: 150_000_000 }], 150_000_000, 1),
            periods: forecastPeriods("2027-01").map((period, index) => ({
                ...period,
                ...[
                    amount([], 0, 0),
                    amount([{ currency: "IDR", amount: 250_000_000 }, { currency: "USD", amount: 1000 }], 266_000_000, 2),
                    amount([{ currency: "IDR", amount: 125_000_000 }], 125_000_000, 1),
                    amount([{ currency: "IDR", amount: 300_000_000 }], 300_000_000, 2),
                ][index],
            })),
            total: amount([{ currency: "IDR", amount: 825_000_000 }, { currency: "USD", amount: 1000 }], 841_000_000, 6),
            ...overrides,
        });
    const renderForecast = (handlers: { onSelectOverdue?: () => void; onSelectPeriod?: (from: string, to: string) => void; onMonthChange?: (month: string) => void } = {}) =>
        render(
            <PaymentForecastTab
                query={{ month: "2027-01" }}
                now={NOW}
                onMonthChange={handlers.onMonthChange ?? vi.fn()}
                onSelectOverdue={handlers.onSelectOverdue ?? vi.fn()}
                onSelectPeriod={handlers.onSelectPeriod ?? vi.fn()}
            />,
        );
    const withData = (data: unknown) => { forecastRead = { ...forecastRead, data }; };

    test("reads the forecast with the query of the page", () => {
        withData(forecast());
        renderForecast();
        expect(forecastHook).toHaveBeenCalledWith({ month: "2027-01" });
    });

    test("column order and the month shown in the picker", () => {
        withData(forecast());
        renderForecast();
        expect(headers()).toEqual(["Periode", "Jumlah Termin", "Nominal per Mata Uang", "Ekuivalen IDR"]);
        expect(screen.getByRole("combobox", { name: "Bulan" }).textContent).toContain("Januari 2027");
    });

    test("BR8: the current month shows one row 'Lewat Jatuh Tempo' above the four periods, then the total", () => {
        withData(forecast());
        renderForecast();
        const labels = screen.getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("cell")[0]?.textContent);
        expect(labels).toEqual(["Lewat Jatuh Tempo", "1–7", "8–14", "15–21", "22–31", "Total"]);
        expect(document.body.textContent).not.toMatch(/Terlambat/);
    });

    test("a later month has no 'Lewat Jatuh Tempo' row (overdue is null)", () => {
        withData(forecast({ month: "2027-03", overdue: null, periods: forecastPeriods("2027-03").map((period) => ({ ...period, ...amount([], 0, 0) })) }));
        renderForecast();
        const labels = screen.getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("cell")[0]?.textContent);
        expect(labels).toEqual(["1–7", "8–14", "15–21", "22–31", "Total"]);
    });

    test("BR7: the period labels follow the month end (February has 28 days)", () => {
        withData(forecast({ month: "2027-02", overdue: null, periods: forecastPeriods("2027-02").map((period) => ({ ...period, ...amount([], 0, 0) })) }));
        renderForecast();
        expect(screen.getByText("22–28")).toBeTruthy();
    });

    test("BR6: one line per currency, never added, then the Ekuivalen IDR column; an empty period shows Rp0", () => {
        withData(forecast());
        renderForecast();
        const period = within(screen.getAllByRole("row")[3] as HTMLElement).getAllByRole("cell");
        expect(period[1]?.textContent).toBe("2");
        expect(within(period[2] as HTMLElement).getAllByText(/./).map((node) => node.textContent)).toEqual(["Rp250.000.000", "$1.000,00"]);
        expect(period[3]?.textContent).toBe("Rp266.000.000");
        const empty = within(screen.getAllByRole("row")[2] as HTMLElement).getAllByRole("cell");
        expect([empty[1]?.textContent, empty[2]?.textContent, empty[3]?.textContent]).toEqual(["0", "Rp0", "Rp0"]);
    });

    test("the total row sums the periods and the overdue row", () => {
        withData(forecast());
        renderForecast();
        const total = within(screen.getAllByRole("row").at(-1) as HTMLElement).getAllByRole("cell");
        expect([total[1]?.textContent, total[3]?.textContent]).toEqual(["6", "Rp841.000.000"]);
    });

    test("a click on 'Lewat Jatuh Tempo' and on a period reports the target for the tab Termin", () => {
        withData(forecast());
        const onSelectOverdue = vi.fn();
        const onSelectPeriod = vi.fn();
        renderForecast({ onSelectOverdue, onSelectPeriod });
        fireEvent.click(screen.getByRole("button", { name: "Lewat Jatuh Tempo" }));
        fireEvent.click(screen.getByRole("button", { name: "8–14" }));
        expect(onSelectOverdue).toHaveBeenCalledTimes(1);
        expect(onSelectPeriod.mock.calls).toEqual([["2027-01-08", "2027-01-14"]]);
        expect(screen.queryByRole("button", { name: "Total" })).toBeNull();
    });

    test("no unpaid term this month: a muted note under the table", () => {
        const none = amount([], 0, 0);
        withData(forecast({ overdue: null, periods: forecastPeriods("2027-01").map((period) => ({ ...period, ...none })), total: none }));
        renderForecast();
        expect(screen.getByText("Tidak ada termin belum lunas di bulan ini.")).toBeTruthy();
    });

    test("states: skeleton while loading and an Alert with Muat Ulang on a failed read", () => {
        forecastRead = { ...forecastRead, isLoading: true };
        renderForecast();
        expect(screen.getByRole("status", { name: "Memuat forecast pembayaran" })).toBeTruthy();
        cleanup();
        forecastRead = { ...forecastRead, isLoading: false, isError: true };
        renderForecast();
        expect(screen.getByRole("alert").textContent).toContain("Forecast pembayaran gagal dimuat.");
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });
});
