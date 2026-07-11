import { createFileRoute } from "@tanstack/react-router";
import { warehouseCountQueries } from "@/features/inventory/transaction/count/warehouse/warehouse-count.queries";
import { QueryWarehouseCountSchema } from "@/features/inventory/transaction/count/warehouse/warehouse-count.schema";
import { WarehouseCountList } from "@/features/inventory/transaction/count/warehouse/components";
import { WarehouseCountDetail } from "@/features/inventory/transaction/count/warehouse/components/warehouse-count-detail";

export const Route = createFileRoute("/(application)/inventory/count/fg/")({
    validateSearch: (s) => QueryWarehouseCountSchema.parse(s),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        if (deps.search.id) {
            return context.queryClient.ensureQueryData(
                warehouseCountQueries.detail("FG", deps.search.id),
            );
        }
        return context.queryClient.ensureQueryData(
            warehouseCountQueries.list("FG", { ...deps.search }),
        );
    },
    component: RouteComponent,
});

function RouteComponent() {
    const search = Route.useSearch();
    if (search.id) {
        return <WarehouseCountDetail entityType="FG" id={search.id} />;
    }
    return <WarehouseCountList entityType="FG" />;
}
