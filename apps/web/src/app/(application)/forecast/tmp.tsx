import { createFileRoute } from "@tanstack/react-router";
import { forecastQueries, normalizeForecastQuery } from "@/features/forecast/forecast.queries";
import { QueryForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { settingsQueries } from "@/features/forecast/settings/settings.queries";
import { ForecastTmpList } from "@/features/forecast/tmp/components/forecast-tmp-list";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { startQuery } from "@/lib/loader-prefetch";

// Temporary copy of /forecast/: the list reads without Safety Stock Toko and Gudang (docs/plans/2026-12-08-forecast-fg-tmp.md).
export const Route = createFileRoute("/(application)/forecast/tmp")({
    validateSearch: (search) => normalizeForecastQuery(QueryForecastSchema.parse(search)),
    loaderDeps: ({ search }) => ({ search }),
    loader: async ({ context, deps }) => {
        const cached = context.queryClient.getQueryData(settingsQueries.global().queryKey);
        if (cached) startQuery(context.queryClient, settingsQueries.global(), { revalidate: true });
        const setting = cached ?? (await context.queryClient.query(settingsQueries.global()));
        const horizon = deps.search.horizon ?? setting.fg_horizon_months;
        startQuery(context.queryClient, forecastQueries.list({ ...deps.search, horizon, exclude_store_safety: true }));
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecast.read),
    component: ForecastTmpListPage,
});

function ForecastTmpListPage() {
    return <ForecastTmpList />;
}
