import { createFileRoute } from "@tanstack/react-router";
import { inventoryRmAdjustmentQueries } from "@/features/inventory/transaction/adjustment/rm/adjustment.queries";
import { QueryAdjustmentSchema } from "@/features/inventory/transaction/adjustment/rm/adjustment.schema";
import { AdjustmentList } from "@/features/inventory/transaction/adjustment/rm/components";
import { AdjustmentDetail } from "@/features/inventory/transaction/adjustment/rm/components/adjustment-detail";

export const Route = createFileRoute("/(application)/inventory/transaction/adjustment/rm/")({
    validateSearch: (s) => QueryAdjustmentSchema.parse(s),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        if (deps.search.id) {
            return context.queryClient.ensureQueryData(
                inventoryRmAdjustmentQueries.detail(deps.search.id),
            );
        }
        return context.queryClient.ensureQueryData(
            inventoryRmAdjustmentQueries.list({ ...deps.search }),
        );
    },
    component: RouteComponent,
});

function RouteComponent() {
    const search = Route.useSearch();
    if (search.id) {
        return <AdjustmentDetail id={search.id} />;
    }
    return <AdjustmentList />;
}
