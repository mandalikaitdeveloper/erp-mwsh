import { createFileRoute } from "@tanstack/react-router";
import { inventoryOutletAdjustmentQueries } from "@/features/inventory/transaction/adjustment/outlet/adjustment.queries";
import { QueryAdjustmentSchema } from "@/features/inventory/transaction/adjustment/outlet/adjustment.schema";
import { AdjustmentList } from "@/features/inventory/transaction/adjustment/outlet/components";
import { AdjustmentDetail } from "@/features/inventory/transaction/adjustment/outlet/components/adjustment-detail";

export const Route = createFileRoute("/(application)/inventory/transaction/adjustment/outlet/")({
    validateSearch: (s) => QueryAdjustmentSchema.parse(s),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        if (deps.search.id) {
            return context.queryClient.ensureQueryData(
                inventoryOutletAdjustmentQueries.detail(deps.search.id),
            );
        }
        return context.queryClient.ensureQueryData(
            inventoryOutletAdjustmentQueries.list({ ...deps.search }),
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
