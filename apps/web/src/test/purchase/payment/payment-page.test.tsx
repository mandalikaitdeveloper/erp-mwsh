// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { useSyncExternalStore } from "react";
import type { QueryPurchasePaymentSummaryDTO, ResponsePurchasePaymentSummaryDTO } from "@erp/shared/purchase/payment/payment.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { testUser } from "../tracking/render-with-store";

// The page owns the wiring: which read gets which month (BR25, BR26, BR28, BR29). The URL is a small store here.
const url = vi.hoisted(() => {
    let search: Record<string, unknown> = {};
    const listeners = new Set<() => void>();
    return {
        get: () => search,
        set: (next: Record<string, unknown>) => { search = next; listeners.forEach((listener) => listener()); },
        subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    };
});
vi.mock("@tanstack/react-router", () => ({
    Link: () => null,
    getRouteApi: () => ({
        useSearch: () => useSyncExternalStore(url.subscribe, url.get, url.get),
        useNavigate: () => ({ search }: { search: (previous: Record<string, unknown>) => Record<string, unknown> }) => {
            url.set(search(url.get()));
            return Promise.resolve();
        },
    }),
}));

const idr = (amount: number) => ({ lines: [{ currency: "IDR" as const, amount }], amount_idr: amount });
const summaryOf = (value: number, paid: number): ResponsePurchasePaymentSummaryDTO => ({
    total_value: idr(value), total_paid: idr(paid), outstanding: idr(value - paid),
    due_today: { ...idr(0), term_count: 0 }, upcoming: { ...idr(0), term_count: 0 }, overdue: { ...idr(0), term_count: 0 }, as_of: "2026-11-01",
});
const idle = { isLoading: false, isError: false, isFetching: false, refetch: () => Promise.resolve(undefined) };
const feed = { ...idle, data: { pages: [{ items: [], total: 0, page: 1, take: 50 }] }, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: () => Promise.resolve(undefined) };
const period = (from: string, to: string) => ({ start_day: 1, end_day: 7, from, to, ...idr(5), term_count: 1 });
const summaryHook = vi.fn((query: QueryPurchasePaymentSummaryDTO, _enabled: boolean) => ({
    ...idle, data: query.due_month === "2026-11" ? summaryOf(30_000_000, 10_000_000) : summaryOf(100_000_000, 10_000_000),
}));
const termsHook = vi.fn((_query: unknown) => feed);
const paymentsHook = vi.fn((_query: unknown) => feed);
vi.mock("@/features/purchase/payment/use.payment", () => ({
    usePaymentSummary: (query: QueryPurchasePaymentSummaryDTO, enabled: boolean) => summaryHook(query, enabled),
    usePaymentTermsFeed: (query: unknown) => termsHook(query),
    usePaymentPaymentsFeed: (query: unknown) => paymentsHook(query),
    usePaymentForecast: () => ({ ...idle, data: { month: "2027-01", overdue: null, periods: [period("2027-01-01", "2027-01-07")], total: { ...idr(5), term_count: 1 } } }),
    usePaymentSuppliers: () => ({ data: { items: [] }, isLoading: false }),
}));

import { PaymentPage } from "@/features/purchase/payment/components/payment-page";

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const card = (title: string) => screen.getByText(title).closest("[data-card]") as HTMLElement;
const pickMonth = (group: string, month: string) => {
    fireEvent.click(within(screen.getByRole("group", { name: group })).getByRole("button"));
    fireEvent.click(button(month));
};
const open = (search: Record<string, unknown>) => {
    url.set(search);
    const store = createStore();
    store.set(currentUserAtom, testUser([PERMISSIONS.purchase.paymentRead, PERMISSIONS.purchase.localRead]));
    render(<QueryClientProvider client={new QueryClient()}><Provider store={store}><PaymentPage /></Provider></QueryClientProvider>);
};

beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-11-10T03:00:00Z"), toFake: ["Date"] });
    for (const hook of [summaryHook, termsHook, paymentsHook]) hook.mockClear();
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe("Purchase Payment month filter wiring", () => {
    test("AC37–AC39: the page opens on all months; a due month reaches the cards and the term list", () => {
        open({});
        expect(summaryHook).toHaveBeenLastCalledWith({ set: "open" }, true);
        expect(within(card("Total Purchase Value")).getByText("Rp100.000.000")).toBeTruthy();

        pickMonth("Bulan jatuh tempo", "Nov");

        expect(url.get()).toMatchObject({ tab: "terms", due_month: "2026-11" });
        expect(summaryHook).toHaveBeenLastCalledWith({ set: "open", due_month: "2026-11" }, true);
        expect(termsHook).toHaveBeenLastCalledWith({ set: "open", due_month: "2026-11" });
        expect(within(card("Total Purchase Value")).getByText("Rp30.000.000")).toBeTruthy();
        expect(within(card("Total Dibayar")).getByText("Rp10.000.000")).toBeTruthy();
        expect(within(card("Outstanding")).getByText("Rp20.000.000")).toBeTruthy();
    });

    test("AC37: Monitoring Invoice sends the due month; a status card keeps it", () => {
        open({ tab: "invoices", due_month: "2026-11" });
        expect(termsHook).toHaveBeenLastCalledWith({ set: "open", due_month: "2026-11", invoice: "all" });
        expect(summaryHook).toHaveBeenLastCalledWith({ set: "open", due_month: "2026-11" }, true);

        fireEvent.click(button(/Lewat Jatuh Tempo/));

        expect(url.get()).toMatchObject({ tab: "terms", status: "OVERDUE", due_month: "2026-11" });
        expect(termsHook).toHaveBeenLastCalledWith({ set: "open", due_month: "2026-11", status: "OVERDUE" });
    });

    test("AC41: the paid month reaches the payment list only", () => {
        open({ tab: "payments" });

        pickMonth("Bulan bayar", "Des");

        expect(paymentsHook).toHaveBeenLastCalledWith({ set: "open", paid_month: "2026-12" });
        expect(summaryHook).toHaveBeenLastCalledWith({ set: "open" }, true);
        expect(within(card("Total Purchase Value")).getByText("Rp100.000.000")).toBeTruthy();
    });

    test("AC42: a forecast period opens the terms with that range and no month", () => {
        open({ due_month: "2026-11" });
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Forecast" }));
        fireEvent.click(button(/1.7/));

        expect(url.get()).toEqual({ tab: "terms", set: "open", due_from: "2027-01-01", due_to: "2027-01-07" });
        expect(termsHook).toHaveBeenLastCalledWith({ set: "open", due_from: "2027-01-01", due_to: "2027-01-07" });
    });

    test("AC44: a month choice closes the open filter panel, clears the range, and drops the draft", () => {
        open({ currency: "USD", due_from: "2027-01-01", due_to: "2027-01-07" });
        fireEvent.click(button(/^Filter/));
        fireEvent.click(button("Reset Semua"));

        pickMonth("Bulan jatuh tempo", "Nov");

        expect(screen.queryByRole("region", { name: "Filter pembayaran" })).toBeNull();
        expect(url.get()).toEqual({ tab: "terms", set: "open", currency: "USD", due_month: "2026-11" });
    });

    test("AC44: a category changed in the draft is not applied by the month choice", () => {
        open({ due_from: "2027-01-01", due_to: "2027-01-07" });
        fireEvent.click(button(/^Filter/));
        const panel = within(screen.getByRole("region", { name: "Filter pembayaran" }));
        fireEvent.keyDown(panel.getByRole("combobox", { name: "Kategori" }), { key: "ArrowDown" });
        fireEvent.click(screen.getByRole("option", { name: "Lokal" }));
        expect(panel.getByRole("combobox", { name: "Kategori" }).textContent).toBe("Lokal");

        pickMonth("Bulan jatuh tempo", "Nov");

        expect(screen.queryByRole("region", { name: "Filter pembayaran" })).toBeNull();
        expect(url.get()).toEqual({ tab: "terms", set: "open", due_month: "2026-11" });
        expect(termsHook).toHaveBeenLastCalledWith({ set: "open", due_month: "2026-11" });
    });

    test("AC44: the panel closes too when no due range was active", () => {
        open({ currency: "USD" });
        fireEvent.click(button(/^Filter/));

        pickMonth("Bulan jatuh tempo", "Nov");

        expect(screen.queryByRole("region", { name: "Filter pembayaran" })).toBeNull();
    });

    test("AC44: picking the active month again also closes the panel and drops the draft", () => {
        open({ currency: "USD", due_month: "2026-11" });
        fireEvent.click(button(/^Filter/));
        fireEvent.click(button("Reset Semua"));

        pickMonth("Bulan jatuh tempo", "Nov");

        expect(screen.queryByRole("region", { name: "Filter pembayaran" })).toBeNull();
        expect(url.get()).toEqual({ tab: "terms", set: "open", currency: "USD", due_month: "2026-11" });
    });

    test.each([
        ["terms", "due_month", "Bulan jatuh tempo"],
        ["payments", "paid_month", "Bulan bayar"],
    ] as const)("tab %s: Back and Forward across years move the picker year, and a pick keeps the focus on the picker", async (tab, key, group) => {
        const trigger = () => within(screen.getByRole("group", { name: group })).getByRole("button");
        const shownYear = () => {
            fireEvent.click(trigger());
            const year = button("Tahun sebelumnya").nextElementSibling?.textContent;
            fireEvent.click(trigger());
            return year;
        };
        open({ tab, [key]: "2026-11" });
        fireEvent.click(trigger());
        fireEvent.click(button("Tahun berikutnya"));
        const before = trigger();
        fireEvent.click(button("Nov"));
        expect(url.get()).toMatchObject({ [key]: "2027-11" });
        // The same control stays mounted, so the popover returns the focus to it.
        expect(trigger()).toBe(before);

        act(() => url.set({ tab, [key]: "2026-11" }));
        expect(shownYear()).toBe("2026");
        act(() => url.set({ tab, [key]: "2027-11" }));
        expect(shownYear()).toBe("2027");
    });

    test("AC39: Reset and the chip bring back all months", () => {
        open({ due_month: "2026-11" });
        fireEvent.click(button("Hapus bulan jatuh tempo"));
        expect(summaryHook).toHaveBeenLastCalledWith({ set: "open" }, true);
        act(() => url.set({ tab: "terms", due_month: "2026-11" }));
        // The empty list offers its own Reset; this one belongs to the filter row.
        fireEvent.click(within(button("Hapus bulan jatuh tempo").parentElement as HTMLElement).getByRole("button", { name: "Reset" }));
        expect(url.get()).toEqual({ tab: "terms", set: "open" });
    });
});
