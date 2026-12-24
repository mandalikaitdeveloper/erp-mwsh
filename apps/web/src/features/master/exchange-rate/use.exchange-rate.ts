import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { invalidateRecommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import { exchangeRateQueries, skipRetryWhenNoRate } from "./exchange-rate.queries";
import * as exchangeRateService from "./exchange-rate.service";
import type { ResponseExchangeRateDTO } from "./exchange-rate.schema";

/** READ. `onScreen` is the exchange rate screen: a 503 shows its empty state without retries. */
export function useExchangeRates(options?: { onScreen?: boolean }) {
    const q = useQuery(options?.onScreen ? { ...exchangeRateQueries.rates(), retry: skipRetryWhenNoRate } : exchangeRateQueries.rates());
    return {
        rates: q.data,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
        error: q.error,
    };
}

// `currency` accepts any supplier currency. Currencies outside the BI rate
// snapshot convert to null (unconvertible).
export function useConvertToIdr(amount: number, currency: string | null | undefined) {
    const { rates } = useExchangeRates();
    if (currency == null || !Number.isFinite(amount)) return { idr: null, rate: null, fetched_at: null, stale: false };
    if (currency === "IDR") return { idr: amount, rate: 1, fetched_at: rates?.fetched_at ?? null, stale: rates?.stale ?? false };
    if (!rates) return { idr: null, rate: null, fetched_at: null, stale: false };
    const rate = (rates.rates as Record<string, number>)[currency];
    if (rate == null) return { idr: null, rate: null, fetched_at: rates.fetched_at, stale: rates.stale };
    return { idr: amount * rate, rate, fetched_at: rates.fetched_at, stale: rates.stale };
}

/** ACTION: fetch Bank Indonesia rates now (`master:exchange_rate:refresh`, 5 per minute per account). */
export function useActionRefreshExchangeRates() {
    const queryClient = useQueryClient();
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    return useMutation<ResponseExchangeRateDTO, ApiClientError, void>({
        mutationFn: () => exchangeRateService.refreshRates(),
        onSuccess: (data) => {
            queryClient.setQueryData(exchangeRateQueries.rates().queryKey, data);
            // A new rate removes the RATE_MISSING blocker of a Recommendation unit (T19, BR24).
            void invalidateRecommendationQueries(queryClient);
            setNotif({ title: "Kurs Valuta", message: "Kurs diperbarui dari Bank Indonesia" });
        },
        onError: (err) => setError({ message: err.message || "Kurs gagal diperbarui. Coba lagi beberapa saat lagi." }),
    });
}
