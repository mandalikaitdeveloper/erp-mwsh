import { queryOptions } from "@tanstack/react-query";
import * as exchangeRateService from "./exchange-rate.service";
import { ResponseExchangeRateSchema } from "./exchange-rate.schema";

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
