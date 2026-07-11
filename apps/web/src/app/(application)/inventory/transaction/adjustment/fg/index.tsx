import { createFileRoute } from "@tanstack/react-router";
import { inventoryFgAdjustmentQueries } from "@/features/inventory/transaction/adjustment/fg/adjustment.queries";
import { QueryAdjustmentSchema } from "@/features/inventory/transaction/adjustment/fg/adjustment.schema";
import { AdjustmentList } from "@/features/inventory/transaction/adjustment/fg/components";
import { AdjustmentDetail } from "@/features/inventory/transaction/adjustment/fg/components/adjustment-detail";

export const Route = createFileRoute("/(application)/inventory/transaction/adjustment/fg/")({
    validateSearch: (s) => QueryAdjustmentSchema.parse(s),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        if (deps.search.id) {
            return context.queryClient.ensureQueryData(
                inventoryFgAdjustmentQueries.detail(deps.search.id),
            );
        }
        return context.queryClient.ensureQueryData(
            inventoryFgAdjustmentQueries.list({ ...deps.search }),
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
