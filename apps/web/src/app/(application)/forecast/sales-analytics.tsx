import { createFileRoute } from "@tanstack/react-router";
import { salesAnalyticsQueries } from "@/features/forecast/sales-analytics/sales-analytics.queries";
import { parseSalesAnalyticsSearch } from "@/features/forecast/sales-analytics/sales-analytics-search.schema";
import { toListQuery } from "@/features/forecast/sales-analytics/sales-analytics-state";
import { SalesAnalyticsPage } from "@/features/forecast/sales-analytics/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { startQuery } from "@/lib/loader-prefetch";

export const Route = createFileRoute("/(application)/forecast/sales-analytics")({
    validateSearch: (search) => parseSalesAnalyticsSearch(search),
    loaderDeps: ({ search }) => ({ search }),
    // The hooks read the same factory calls, so the loader and the page share the keys. The list and the
    // totals show their own loading and error state, so a failed prefetch does not replace the page.
    loader: ({ context, deps }) => {
        const query = toListQuery(deps.search);
        startQuery(context.queryClient, salesAnalyticsQueries.list(query));
        startQuery(context.queryClient, salesAnalyticsQueries.summary(query));
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecast.read),
    component: SalesAnalyticsRoutePage,
});

function SalesAnalyticsRoutePage() {
    return <SalesAnalyticsPage />;
}
