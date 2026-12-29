import { createFileRoute } from "@tanstack/react-router";
import { PurchaseEstimatePage } from "@/features/forecast/recommendation/purchase-estimate/components/purchase-estimate-page";
import { purchaseEstimateQueries } from "@/features/forecast/recommendation/purchase-estimate/purchase-estimate.queries";
import {
    parsePurchaseEstimateSearch,
    type PurchaseEstimateSearch,
} from "@/features/forecast/recommendation/purchase-estimate/purchase-estimate.search";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { startQuery } from "@/lib/loader-prefetch";

export const Route = createFileRoute("/(application)/forecast/purchase-estimate")({
    validateSearch: (search) => parsePurchaseEstimateSearch(search),
    loaderDeps: ({ search }) => ({ search }),
    // The page hook reads the same factory call, so the loader and the hook share one key. The loader never waits (FD05).
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, purchaseEstimateQueries.detail(deps.search));
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecastRm.purchaseEstimateRead),
    component: PurchaseEstimateRoute,
});

function PurchaseEstimateRoute() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const onSearchChange = (next: PurchaseEstimateSearch) => void navigate({ search: next });
    return <PurchaseEstimatePage search={search} onSearchChange={onSearchChange} />;
}
