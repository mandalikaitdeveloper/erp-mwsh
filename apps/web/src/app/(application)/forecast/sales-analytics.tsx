import { createFileRoute } from "@tanstack/react-router";
import { salesAnalyticsQueries } from "@/features/forecast/sales-analytics/sales-analytics.queries";
import { parseSalesAnalyticsSearch } from "@/features/forecast/sales-analytics/sales-analytics-search.schema";
import { toListQuery } from "@/features/forecast/sales-analytics/sales-analytics-state";
import { SalesAnalyticsPage } from "@/features/forecast/sales-analytics/components";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/sales-analytics")({
    validateSearch: (search) => parseSalesAnalyticsSearch(search),
    loaderDeps: ({ search }) => ({ search }),
    // The hooks read the same factory calls, so the loader and the page share the keys. A failed
    // prefetch must not replace the whole page: the list and the totals show their own error state.
    loader: async ({ context, deps }) => {
        const query = toListQuery(deps.search);
        await Promise.all([
            context.queryClient.query({ ...salesAnalyticsQueries.list(query), staleTime: "static" }).catch(() => undefined),
            context.queryClient.query({ ...salesAnalyticsQueries.summary(query), staleTime: "static" }).catch(() => undefined),
        ]);
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecast.read),
    pendingComponent: () => <TableSkeleton />,
    component: SalesAnalyticsRoutePage,
});

function SalesAnalyticsRoutePage() {
    return <SalesAnalyticsPage />;
}
