/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ResponsePurchasePaymentTermSchema } from "@erp/shared/purchase/payment/payment.schema";

const summaryMock = vi.fn();
const termsMock = vi.fn();
const paymentsMock = vi.fn();
const forecastMock = vi.fn();
const suppliersMock = vi.fn();

vi.mock("@/features/purchase/payment/payment.service", () => ({
    summary: (...args: unknown[]) => summaryMock(...args),
    terms: (...args: unknown[]) => termsMock(...args),
    payments: (...args: unknown[]) => paymentsMock(...args),
    forecast: (...args: unknown[]) => forecastMock(...args),
    suppliers: (...args: unknown[]) => suppliersMock(...args),
}));

import {
    PAYMENT_FEED_PAGE_SIZE,
    PAYMENT_STALE_MS,
    PURCHASE_PAYMENT_KEY,
    invalidatePurchasePayment,
    paymentQueries,
} from "@/features/purchase/payment/payment.queries";
import { usePaymentSummary, usePaymentTermsFeed } from "@/features/purchase/payment/use.payment";

function makeClient(): QueryClient {
    return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}
const wrapperFor = (client: QueryClient) => ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

// A row of the shape the server sends, parsed by the shared schema.
const termRow = (n: number) =>
    ResponsePurchasePaymentTermSchema.parse({
        po: { slug: `po-${n}`, po_number: `PO-${n}` },
        supplier: { slug: "sup-a", name: "Supplier A" },
        category: "LOCAL",
        currency: "IDR",
        po_remaining_amount: 100,
        term_slug: `term-${n}`,
        term_number: 1,
        term_count: 1,
        due_date: "2026-12-30",
        days_to_due: 2,
        amount: 100,
        paid_amount: 0,
        remaining_amount: 100,
        remaining_amount_idr: 100,
        status: "UPCOMING",
        flags: { partially_paid: false, missing_invoice: true },
        invoices: [],
    });
const page = (n: number, total: number) => ({ items: [termRow(n)], total, page: n, take: PAYMENT_FEED_PAGE_SIZE });

beforeEach(() => {
    for (const mock of [summaryMock, termsMock, paymentsMock, forecastMock, suppliersMock]) mock.mockReset();
});

describe("payment queries (BR23)", () => {
    test("the infinite feeds use page size 50 and a stale time of 30 s", () => {
        expect(PAYMENT_FEED_PAGE_SIZE).toBe(50);
        expect(PAYMENT_STALE_MS).toBe(30_000);
        for (const options of [paymentQueries.termsFeed({ set: "open" }), paymentQueries.paymentsFeed({ set: "open" })]) {
            expect(options.staleTime).toBe(30_000);
            expect(options.initialPageParam).toBe(1);
        }
        expect(paymentQueries.summary({ set: "open" }).staleTime).toBe(30_000);
        expect(paymentQueries.forecast({ month: "2026-12" }).staleTime).toBe(30_000);
    });

    test("the feed key holds the filters and never the page", () => {
        const key = paymentQueries.termsFeed({ set: "open", status: "OVERDUE" }).queryKey;
        expect(key[0]).toBe(PURCHASE_PAYMENT_KEY);
        expect(JSON.stringify(key)).not.toContain("page");
    });

    test("getNextPageParam stops at the last page and at the list window", () => {
        const { getNextPageParam } = paymentQueries.termsFeed({ set: "open" });
        expect(getNextPageParam(page(1, 120), [], 1, [])).toBe(2);
        expect(getNextPageParam(page(3, 120), [], 3, [])).toBeUndefined();
        expect(getNextPageParam({ ...page(200, 20_000), take: 50 }, [], 200, [])).toBeUndefined();
    });

    test("one invalidatePurchasePayment call invalidates summary, terms, payments, and forecast, all with type all", async () => {
        const client = makeClient();
        const spy = vi.spyOn(client, "invalidateQueries");
        await invalidatePurchasePayment(client);
        expect(spy.mock.calls.map(([filters]) => filters)).toEqual([
            { queryKey: [PURCHASE_PAYMENT_KEY, "summary"], type: "all" },
            { queryKey: [PURCHASE_PAYMENT_KEY, "terms"], type: "all" },
            { queryKey: [PURCHASE_PAYMENT_KEY, "payments"], type: "all" },
            { queryKey: [PURCHASE_PAYMENT_KEY, "forecast"], type: "all" },
        ]);
    });
});

describe("payment hooks", () => {
    test("the cards query does not refetch when the next page of the terms feed loads", async () => {
        summaryMock.mockResolvedValue({ total_value: { lines: [], amount_idr: 0 } });
        termsMock.mockImplementation((params: { page: number }) => Promise.resolve(page(params.page, 120)));
        const client = makeClient();
        const { result } = renderHook(
            () => ({ cards: usePaymentSummary({ set: "open" }), terms: usePaymentTermsFeed({ set: "open" }) }),
            { wrapper: wrapperFor(client) },
        );
        await waitFor(() => expect(result.current.terms.data?.pages).toHaveLength(1));
        await act(async () => {
            await result.current.terms.fetchNextPage();
        });
        await waitFor(() => expect(result.current.terms.data?.pages).toHaveLength(2));
        expect(termsMock.mock.calls.map(([params]) => params)).toEqual([
            { set: "open", page: 1, take: 50 },
            { set: "open", page: 2, take: 50 },
        ]);
        expect(summaryMock).toHaveBeenCalledTimes(1);
        expect(summaryMock).toHaveBeenCalledWith({ set: "open" });
    });

    test("an inactive hook sends no request (skipToken)", async () => {
        const client = makeClient();
        renderHook(() => ({ cards: usePaymentSummary({ set: "open" }, false), terms: usePaymentTermsFeed({ set: "open" }, false) }), { wrapper: wrapperFor(client) });
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(summaryMock).not.toHaveBeenCalled();
        expect(termsMock).not.toHaveBeenCalled();
    });
});
