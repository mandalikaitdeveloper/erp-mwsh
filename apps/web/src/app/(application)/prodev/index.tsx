import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { startQuery } from "@/lib/loader-prefetch";
import { projectionQueries } from "@/features/prodev/projection.queries";
import { QueryProdevProjectionSchema } from "@erp/shared/prodev/projection.schema";
import { ProdevProjectionScreen } from "@/features/prodev/components/screen";

// validateSearch comes first: TypeScript infers `deps.search` from the options in source order.
export const Route = createFileRoute("/(application)/prodev/")({
    validateSearch: (search) => parseListSearch(QueryProdevProjectionSchema, search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, projectionQueries.list(deps.search));
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.prodev.read),
    component: ProdevListPage,
});

function ProdevListPage() {
    return <ProdevProjectionScreen />;
}
