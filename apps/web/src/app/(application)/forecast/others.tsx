import { createFileRoute } from "@tanstack/react-router";
import { forecastOthersQueries, normalizeForecastOthersQuery } from "@/features/forecast/others/others.queries";
import { QueryForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { ForecastOthersList } from "@/features/forecast/others/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/others")({
    validateSearch: (search) => normalizeForecastOthersQuery(QueryForecastSchema.parse(search)),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(forecastOthersQueries.list(deps.search)),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecast.read),
    component: ForecastOthersListPage,
});

function ForecastOthersListPage() {
    return <ForecastOthersList />;
}
