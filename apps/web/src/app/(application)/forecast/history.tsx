import { createFileRoute } from "@tanstack/react-router";
import { historyQueries } from "@/features/forecast/history/history.queries";
import { ForecastHistoryList } from "@/features/forecast/history/components";
import { ForecastHistorySearchSchema } from "@/features/forecast/history/components/history-search";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/history")({
    validateSearch: (search) => ForecastHistorySearchSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, [PERMISSIONS.forecast.read, PERMISSIONS.forecastRm.read]),
    loader: ({ context, deps }) => deps.search.archive_id
        ? context.queryClient.ensureQueryData(historyQueries.detail(deps.search.archive_id))
        : context.queryClient.ensureQueryData(historyQueries.list(deps.search)),
    component: ForecastHistoryList,
});
