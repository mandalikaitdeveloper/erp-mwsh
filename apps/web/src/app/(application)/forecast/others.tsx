import { createFileRoute } from "@tanstack/react-router";
import { forecastOthersQueries, normalizeForecastOthersQuery } from "@/features/forecast/others/others.queries";
import { QueryForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { ForecastOthersList } from "@/features/forecast/others/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/others")({
    validateSearch: (search) => normalizeForecastOthersQuery(QueryForecastRmSchema.parse(search)),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(forecastOthersQueries.list(deps.search)),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecastRm.read),
    component: ForecastOthersListPage,
});

function ForecastOthersListPage() {
    return <ForecastOthersList />;
}
