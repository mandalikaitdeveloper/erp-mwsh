import { createFileRoute } from "@tanstack/react-router";
import { discontinueQueries } from "@/features/forecast/discontinue/discontinue.queries";
import { parseDiscontinueSearch } from "@/features/forecast/discontinue/discontinue-search.schema";
import { toFgQuery, toMaterialQuery } from "@/features/forecast/discontinue/discontinue-state";
import { ForecastDiscontinue } from "@/features/forecast/discontinue/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { startQuery } from "@/lib/loader-prefetch";

export const Route = createFileRoute("/(application)/forecast/discontinue")({
    validateSearch: (search) => parseDiscontinueSearch(search),
    loaderDeps: ({ search }) => ({ search }),
    // The hook of the active tab reads the same factory call, so the loader and the hook share one key.
    loader: ({ context, deps }) => {
        if (deps.search.tab === "fg") startQuery(context.queryClient, discontinueQueries.fgList(toFgQuery(deps.search)));
        else startQuery(context.queryClient, discontinueQueries.materialList(toMaterialQuery(deps.search)));
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecastRm.read),
    component: ForecastDiscontinuePage,
});

function ForecastDiscontinuePage() {
    return <ForecastDiscontinue />;
}
