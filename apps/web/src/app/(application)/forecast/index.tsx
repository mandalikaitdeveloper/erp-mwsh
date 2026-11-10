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
    // The horizon is one shared setting, so the list prefetch reads it first and never uses a URL horizon.
    loader: async ({ context, deps }) => {
        const setting = await context.queryClient.ensureQueryData(settingsQueries.global());
        return context.queryClient.ensureQueryData(forecastQueries.list({ ...deps.search, horizon: setting.fg_horizon_months }));
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecast.read),
    component: ForecastListPage,
});

function ForecastListPage() {
    return <ForecastList />;
}
