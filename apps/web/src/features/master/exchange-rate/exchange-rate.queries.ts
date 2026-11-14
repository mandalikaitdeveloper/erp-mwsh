import { queryOptions } from "@tanstack/react-query";
import * as exchangeRateService from "./exchange-rate.service";
import { ResponseExchangeRateSchema } from "./exchange-rate.schema";

const NO_RETRY_STATUSES = new Set([401, 403, 429, 503]);

/** Reads `status` by shape, so the check works for any error object (and when tests mock `@/lib/api`). */
const statusOf = (error: unknown): number | undefined =>
    typeof error === "object" && error !== null && "status" in error && typeof error.status === "number" ? error.status : undefined;

/**
 * Retry rule of the exchange rate screen only: the app default plus 503 (no rate stored yet), so
 * the empty state shows at once. Other readers keep their QueryClient default.
 */
export const skipRetryWhenNoRate = (failureCount: number, error: unknown): boolean => {
    const status = statusOf(error);
    return !(status !== undefined && NO_RETRY_STATUSES.has(status)) && failureCount < 2;
};

export const exchangeRateQueries = {
    rates: () =>
        queryOptions({
            queryKey: ["exchange-rate", "rates"],
            queryFn: () => exchangeRateService.getRates(),
            // Re-parse hydrated data too; SSR serialization can turn Date into
            // an object that must never reach the purchase action payload.
            select: (data) => ResponseExchangeRateSchema.parse(data),
            staleTime: 5 * 60 * 1000,
            refetchInterval: 10 * 60 * 1000,
        }),
};
