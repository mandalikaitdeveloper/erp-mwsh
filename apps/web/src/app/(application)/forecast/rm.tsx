import { createFileRoute } from "@tanstack/react-router";
import { forecastRmQueries, normalizeForecastRmQuery } from "@/features/forecast/rm/rm.queries";
import { QueryForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { ForecastRmList } from "@/features/forecast/rm/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/rm")({
    validateSearch: (search) => normalizeForecastRmQuery(QueryForecastRmSchema.parse(search)),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(forecastRmQueries.list(deps.search)),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecastRm.read),
    component: ForecastRmListPage,
});

function ForecastRmListPage() {
    return <ForecastRmList />;
}
