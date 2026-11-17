import { createFileRoute } from "@tanstack/react-router";
import { forecastQueries, normalizeForecastQuery } from "@/features/forecast/forecast.queries";
import { QueryForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { settingsQueries } from "@/features/forecast/settings/settings.queries";
import { ForecastList } from "@/features/forecast/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/")({
    validateSearch: (search) => normalizeForecastQuery(QueryForecastSchema.parse(search)),
    loaderDeps: ({ search }) => ({ search }),
    // A URL horizon is this viewer's view (BR18); without one the list uses the shared horizon.
    loader: async ({ context, deps }) => {
        // The settings query is always stale (staleTime 0), so the loader reads the horizon another user saved.
        const setting = await context.queryClient.query(settingsQueries.global());
        const horizon = deps.search.horizon ?? setting.fg_horizon_months;
        return context.queryClient.query({ ...forecastQueries.list({ ...deps.search, horizon }), staleTime: "static" });
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecast.read),
    component: ForecastListPage,
});

function ForecastListPage() {
    return <ForecastList />;
}
