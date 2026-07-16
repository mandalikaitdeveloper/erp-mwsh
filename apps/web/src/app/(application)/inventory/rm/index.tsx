import { createFileRoute } from "@tanstack/react-router";
import { inventoryRmQueries } from "@/features/inventory/rm/rm.queries";
import { QueryRMSchema } from "@/features/inventory/rm/rm.schema";
import { RMList } from "@/features/inventory/rm/components";

export const Route = createFileRoute("/(application)/inventory/rm/")({
    validateSearch: (search) => QueryRMSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(inventoryRmQueries.list(deps.search)),
    component: RMListPage,
    // The flamboyan RM list is gated `inventory:rm:read`; the route guard renders
    // route-error.tsx "Akses Ditolak" on a 403 (sidebar <Can> + BE 403 pattern).
});

function RMListPage() {
    return <RMList />;
}
