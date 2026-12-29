import { infiniteQueryOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import { nextListPage } from "@erp/shared/lib/boundary";
import type {
    QueryPurchasePaymentForecastDTO,
    QueryPurchasePaymentPaymentFieldsDTO,
    QueryPurchasePaymentSummaryDTO,
    QueryPurchasePaymentSupplierDTO,
    QueryPurchasePaymentTermFieldsDTO,
} from "@erp/shared/purchase/payment/payment.schema";
import * as paymentService from "./payment.service";

export const PURCHASE_PAYMENT_KEY = "purchase-payment";

/** Rows per page of the infinite lists (ui.md → List loading mode). */
export const PAYMENT_FEED_PAGE_SIZE = 50;
/** Every read keeps its answer for 30 s (ui.md → List loading mode). */
export const PAYMENT_STALE_MS = 30_000;

/** The filters of an infinite list. The page is the page param of the feed, never part of the key. */
export type PaymentTermsFeedQuery = Omit<QueryPurchasePaymentTermFieldsDTO, "page" | "take">;
export type PaymentPaymentsFeedQuery = Omit<QueryPurchasePaymentPaymentFieldsDTO, "page" | "take">;

export const purchasePaymentKeys = {
    all: [PURCHASE_PAYMENT_KEY] as const,
    summary: (query: QueryPurchasePaymentSummaryDTO) => [PURCHASE_PAYMENT_KEY, "summary", query] as const,
    termsFeed: (query: PaymentTermsFeedQuery) => [PURCHASE_PAYMENT_KEY, "terms", query] as const,
    paymentsFeed: (query: PaymentPaymentsFeedQuery) => [PURCHASE_PAYMENT_KEY, "payments", query] as const,
    forecast: (query: QueryPurchasePaymentForecastDTO) => [PURCHASE_PAYMENT_KEY, "forecast", query] as const,
    suppliers: (query: QueryPurchasePaymentSupplierDTO) => [PURCHASE_PAYMENT_KEY, "suppliers", query] as const,
};

export const paymentQueries = {
    summary: (query: QueryPurchasePaymentSummaryDTO) =>
        queryOptions({
            queryKey: purchasePaymentKeys.summary(query),
            queryFn: () => paymentService.summary(query),
            staleTime: PAYMENT_STALE_MS,
        }),
    /** Tabs `Termin` and `Monitoring Invoice` (the `invoice` filter tells them apart). */
    termsFeed: (query: PaymentTermsFeedQuery) =>
        infiniteQueryOptions({
            queryKey: purchasePaymentKeys.termsFeed(query),
            initialPageParam: 1,
            queryFn: ({ pageParam }) => paymentService.terms({ ...query, page: pageParam, take: PAYMENT_FEED_PAGE_SIZE }),
            getNextPageParam: (lastPage) => nextListPage(lastPage),
            staleTime: PAYMENT_STALE_MS,
        }),
    paymentsFeed: (query: PaymentPaymentsFeedQuery) =>
        infiniteQueryOptions({
            queryKey: purchasePaymentKeys.paymentsFeed(query),
            initialPageParam: 1,
            queryFn: ({ pageParam }) => paymentService.payments({ ...query, page: pageParam, take: PAYMENT_FEED_PAGE_SIZE }),
            getNextPageParam: (lastPage) => nextListPage(lastPage),
            staleTime: PAYMENT_STALE_MS,
        }),
    forecast: (query: QueryPurchasePaymentForecastDTO) =>
        queryOptions({
            queryKey: purchasePaymentKeys.forecast(query),
            queryFn: () => paymentService.forecast(query),
            staleTime: PAYMENT_STALE_MS,
        }),
    suppliers: (query: QueryPurchasePaymentSupplierDTO) =>
        queryOptions({
            queryKey: purchasePaymentKeys.suppliers(query),
            queryFn: () => paymentService.suppliers(query),
            staleTime: PAYMENT_STALE_MS,
        }),
};

/**
 * After a payment is saved or an invoice is uploaded, the four page reads are stale: the cards, the term list, the
 * payment history, and the forecast (ui.md → `Catat Pembayaran`). The supplier options do not change.
 */
export function invalidatePurchasePayment(client: QueryClient): Promise<void[]> {
    return Promise.all(
        (["summary", "terms", "payments", "forecast"] as const).map((kind) =>
            client.invalidateQueries({ queryKey: [PURCHASE_PAYMENT_KEY, kind], type: "all" }),
        ),
    );
}
