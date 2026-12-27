import { skipToken, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { QueryPurchasePaymentForecastDTO, QueryPurchasePaymentSummaryDTO, QueryPurchasePaymentSupplierDTO } from "@erp/shared/purchase/payment/payment.schema";
import {
    paymentQueries,
    type PaymentPaymentsFeedQuery,
    type PaymentTermsFeedQuery,
} from "./payment.queries";

/*
 * READ hooks of the Purchase Payment page. Each takes `active`: only the visible tab reads (`skipToken`, FD10).
 * The cards and the lists have separate keys, so loading the next page of a list never refetches the cards (BR23).
 */

export function usePaymentSummary(query: QueryPurchasePaymentSummaryDTO, active = true) {
    const options = paymentQueries.summary(query);
    return useQuery({ ...options, queryFn: active ? options.queryFn : skipToken });
}

export function usePaymentTermsFeed(query: PaymentTermsFeedQuery, active = true) {
    const options = paymentQueries.termsFeed(query);
    return useInfiniteQuery({ ...options, queryFn: active ? options.queryFn : skipToken });
}

export function usePaymentPaymentsFeed(query: PaymentPaymentsFeedQuery, active = true) {
    const options = paymentQueries.paymentsFeed(query);
    return useInfiniteQuery({ ...options, queryFn: active ? options.queryFn : skipToken });
}

export function usePaymentForecast(query: QueryPurchasePaymentForecastDTO, active = true) {
    const options = paymentQueries.forecast(query);
    return useQuery({ ...options, queryFn: active ? options.queryFn : skipToken });
}

export function usePaymentSuppliers(query: QueryPurchasePaymentSupplierDTO, active = true) {
    const options = paymentQueries.suppliers(query);
    return useQuery({ ...options, queryFn: active ? options.queryFn : skipToken });
}
