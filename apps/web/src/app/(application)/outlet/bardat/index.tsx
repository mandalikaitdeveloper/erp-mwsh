import { useCallback } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { startQuery } from "@/lib/loader-prefetch";
import { OutletDataView, ViewRouteError } from "@/features/outlet/view/components";
import { normalizeViewSearch } from "@/features/outlet/view/view-state";
import { viewQueries } from "@/features/outlet/view/view.queries";
import { requirePermission } from "@/features/auth/require-permission";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import type { QueryOutletViewDTO } from "@erp/shared/outlet/view/view.schema";

export const Route = createFileRoute("/(application)/outlet/bardat/")({
    validateSearch: normalizeViewSearch,
    beforeLoad: ({ context, search, location }) => {
        requirePermission(context.store, PERMISSIONS.outlet.bardatRead);
        if (!/[?&]month=/.test(location.searchStr) || !/[?&]year=/.test(location.searchStr)) throw redirect({ to: "/outlet/bardat", search, replace: true });
    },
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        const user = context.store.get(currentUserAtom);
        if (!user) return;
        startQuery(context.queryClient, viewQueries.grid(user.id, "BARDAT", deps.search), { revalidate: true });
    },
    component: BardatPage, errorComponent: ViewRouteError,
});
function BardatPage() {
    const query = Route.useSearch();
    const go = Route.useNavigate();
    const navigate = useCallback((search: QueryOutletViewDTO, replace = false) => { void go({ search, replace }); }, [go]);
    return <OutletDataView key="BARDAT" kind="BARDAT" query={query} navigate={navigate} />;
}
