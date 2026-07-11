import { queryOptions } from "@tanstack/react-query";
import * as exchangeRateService from "./exchange-rate.service";

export const exchangeRateQueries = {
    rates: () =>
        queryOptions({
            queryKey: ["exchange-rate", "rates"],
            queryFn: () => exchangeRateService.getRates(),
            staleTime: 5 * 60 * 1000,
            refetchInterval: 10 * 60 * 1000,
        }),
};
