import { historyQueries } from "@/features/forecast/history/history.queries";
import { useHistoryPeriod } from "@/features/forecast/history/use.history";
import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";
import { settingsQueries } from "@/features/forecast/settings/settings.queries";
import { useGlobalSettings } from "@/features/forecast/settings/use.settings";
import { rmMasterRedirectGroup } from "@/features/forecast/rm/planning-navigation";
import { forecastRmQueries, normalizeForecastRmQuery } from "@/features/forecast/rm/rm.queries";
import { QueryForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { ForecastRmList } from "@/features/forecast/rm/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/rm")({
    validateSearch: (search) => normalizeForecastRmQuery(QueryForecastRmSchema.parse(search)),
    loaderDeps: ({ search }) => ({ search }),
    loader: async ({ context, deps }) => {
        const history = await context.queryClient.ensureQueryData(historyQueries.period({ scope: "RM", month: deps.search.start_month ?? new Date().getMonth() + 1, year: deps.search.start_year ?? new Date().getFullYear() }));
        if (history.state !== "LIVE") return context.queryClient.ensureQueryData(forecastRmQueries.list(deps.search));
        const settings = await context.queryClient.ensureQueryData(settingsQueries.global());
        const group = rmMasterRedirectGroup(deps.search.group, settings.fg_forecast_active);
        if (group) throw redirect({ to: "/forecast/rm", search: { ...deps.search, group, page: 1 }, replace: true });
        return context.queryClient.ensureQueryData(forecastRmQueries.list(deps.search));
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecastRm.read),
    component: ForecastRmListPage,
});

function ForecastRmListPage() {
    const search = Route.useSearch();
    const { data: history } = useHistoryPeriod({ scope: "RM", month: search.start_month ?? new Date().getMonth() + 1, year: search.start_year ?? new Date().getFullYear() });
    const { data: settings } = useGlobalSettings();
    const group = rmMasterRedirectGroup(search.group, settings?.fg_forecast_active ?? true);
    if (history?.state === "LIVE" && group) return <Navigate to="/forecast/rm" search={{ ...search, group, page: 1 }} replace />;
    return <ForecastRmList />;
}
