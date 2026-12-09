import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { forecastQueries, normalizeForecastQuery } from "@/features/forecast/forecast.queries";
import { QueryForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { settingsQueries } from "@/features/forecast/settings/settings.queries";
import { ForecastList } from "@/features/forecast/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { startQuery } from "@/lib/loader-prefetch";

export const Route = createFileRoute("/(application)/forecast/")({
    validateSearch: (search) => normalizeForecastQuery(parseListSearch(QueryForecastSchema, search)),
    loaderDeps: ({ search }) => ({ search }),
    // A URL horizon is this viewer's view (BR18); without one the list uses the shared horizon.
    loader: async ({ context, deps }) => {
        // The settings are always stale (staleTime 0), so every load re-reads the horizon another user saved.
        // Only the first visit waits for it; later a cached value answers and the re-read runs in the background.
        const cached = context.queryClient.getQueryData(settingsQueries.global().queryKey);
        if (cached) startQuery(context.queryClient, settingsQueries.global(), { revalidate: true });
        const setting = cached ?? (await context.queryClient.query(settingsQueries.global()));
        const horizon = deps.search.horizon ?? setting.fg_horizon_months;
        // The table shows its own loading and error state, so a search or filter change keeps the page (DS-M04).
        startQuery(context.queryClient, forecastQueries.list({ ...deps.search, horizon }));
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecast.read),
    component: ForecastListPage,
});

function ForecastListPage() {
    return <ForecastList />;
}
