import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { settingsQueries } from "@/features/forecast/settings/settings.queries";
import { useGlobalSettings } from "@/features/forecast/settings/use.settings";
import { rmMasterRedirectGroup } from "@/features/forecast/rm/planning-navigation";
import { forecastRmQueries, normalizeForecastRmQuery } from "@/features/forecast/rm/rm.queries";
import { QueryForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { ForecastRmTmpList } from "@/features/forecast/rm/components/forecast-rm-tmp-list";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { startQuery } from "@/lib/loader-prefetch";

// Recommendation Sementara: a copy of /forecast/rm that reads Forecast FG Sementara (docs/plans/2026-12-08-forecast-fg-tmp.md).
export const Route = createFileRoute("/(application)/forecast/rm-tmp")({
    validateSearch: (search) => normalizeForecastRmQuery(parseListSearch(QueryForecastRmSchema, search)),
    loaderDeps: ({ search }) => ({ search }),
    loader: async ({ context, deps }) => {
        const settings = await context.queryClient.ensureQueryData(settingsQueries.global());
        const group = rmMasterRedirectGroup(deps.search.group, settings.fg_forecast_active);
        if (group) throw redirect({ to: "/forecast/rm-tmp", search: { ...deps.search, group, page: 1, sortBy: undefined, sortOrder: "desc" }, replace: true });
        const saved = deps.search.group
            ? (await context.queryClient.ensureQueryData({ ...forecastRmQueries.recommendationSettings(), revalidateIfStale: true })).find((item) => item.group === deps.search.group)
            : undefined;
        const query = saved ? { ...deps.search, horizon: saved.need_horizon, po_months: saved.open_po_months } : deps.search;
        startQuery(context.queryClient, forecastRmQueries.list({ ...query, temporary_view: true }));
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecastRm.read),
    component: ForecastRmTmpListPage,
});

function ForecastRmTmpListPage() {
    const search = Route.useSearch();
    const { data: settings } = useGlobalSettings();
    const group = rmMasterRedirectGroup(search.group, settings?.fg_forecast_active ?? true);
    if (group) return <Navigate to="/forecast/rm-tmp" search={{ ...search, group, page: 1, sortBy: undefined, sortOrder: "desc" }} replace />;
    return <ForecastRmTmpList />;
}
