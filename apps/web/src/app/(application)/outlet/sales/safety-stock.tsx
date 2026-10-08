import { useCallback } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { OutletSafetyStockPage, SafetyStockRouteError } from "@/features/outlet/safety-stock/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

// The URL carries the effective scope; validation happens in the page once stored preferences are known.
export const Route = createFileRoute("/(application)/outlet/sales/safety-stock")({
    validateSearch: (search: Record<string, unknown>) => search,
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.salesRead),
    component: SafetyStockRoute,
    errorComponent: ({ error, reset }) => <SafetyStockRouteError error={error} reset={reset} />,
});

function SafetyStockRoute() {
    const search = Route.useSearch();
    const go = Route.useNavigate();
    const navigate = useCallback((next: Record<string, string>, replace = false) => { void go({ search: next, replace }); }, [go]);
    return <OutletSafetyStockPage search={search} navigate={navigate} />;
}
