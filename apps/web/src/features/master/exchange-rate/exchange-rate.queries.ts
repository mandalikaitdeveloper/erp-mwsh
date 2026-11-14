import { queryOptions } from "@tanstack/react-query";
import * as exchangeRateService from "./exchange-rate.service";
import { ApiClientError } from "@/lib/api";
import { ResponseExchangeRateSchema } from "./exchange-rate.schema";

const NO_RETRY_STATUSES = new Set([401, 403, 429, 503]);

export const exchangeRateQueries = {
    rates: () =>
        queryOptions({
            queryKey: ["exchange-rate", "rates"],
            queryFn: () => exchangeRateService.getRates(),
            // Re-parse hydrated data too; SSR serialization can turn Date into
            // an object that must never reach the purchase action payload.
            select: (data) => ResponseExchangeRateSchema.parse(data),
            // The app default, plus 503: no rate is stored yet, so show the empty state at once.
            retry: (failureCount, error) =>
                !(error instanceof ApiClientError && NO_RETRY_STATUSES.has(error.status)) && failureCount < 2,
            staleTime: 5 * 60 * 1000,
            refetchInterval: 10 * 60 * 1000,
        }),
};
