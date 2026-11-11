import { createFileRoute } from "@tanstack/react-router";
import { discontinueQueries } from "@/features/forecast/discontinue/discontinue.queries";
import { parseDiscontinueSearch } from "@/features/forecast/discontinue/discontinue-search.schema";
import { toFgQuery, toMaterialQuery } from "@/features/forecast/discontinue/discontinue-state";
import { ForecastDiscontinue } from "@/features/forecast/discontinue/components";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/discontinue")({
    validateSearch: (search) => parseDiscontinueSearch(search),
    loaderDeps: ({ search }) => ({ search }),
    // The hook of the active tab reads the same factory call, so the loader and the hook share one key.
    loader: ({ context, deps }) => deps.search.tab === "fg"
        ? context.queryClient.query({ ...discontinueQueries.fgList(toFgQuery(deps.search)), staleTime: "static" })
        : context.queryClient.query({ ...discontinueQueries.materialList(toMaterialQuery(deps.search)), staleTime: "static" }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecastRm.read),
    pendingComponent: () => <TableSkeleton />,
    component: ForecastDiscontinuePage,
});

function ForecastDiscontinuePage() {
    return <ForecastDiscontinue />;
}
