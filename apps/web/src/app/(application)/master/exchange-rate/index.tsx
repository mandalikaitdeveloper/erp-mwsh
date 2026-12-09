import { createFileRoute } from "@tanstack/react-router";
import { ApiClientError } from "@/lib/api";
import { exchangeRateQueries, skipRetryWhenNoRate } from "@/features/master/exchange-rate/exchange-rate.queries";
import { ExchangeRatePage } from "@/features/master/exchange-rate/components/exchange-rate-page";

export const Route = createFileRoute("/(application)/master/exchange-rate/")({
    loader: async ({ context }) => {
        const queryClient = context.queryClient;
        // Cold start: GET answers 503 while no rate is stored. The page shows an empty state
        // instead. A loader never refreshes: hover preload would fire the POST (finding 1).
        try {
            return await queryClient.query({ ...exchangeRateQueries.rates(), retry: skipRetryWhenNoRate, staleTime: "static" });
        } catch (err) {
            if (err instanceof ApiClientError && err.status === 503) return null;
            throw err;
        }
    },
    component: ExchangeRatePage,
});
