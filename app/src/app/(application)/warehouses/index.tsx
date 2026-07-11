import { createFileRoute } from "@tanstack/react-router";
import { warehouseQueries } from "@/features/inventory/warehouse/warehouse.queries";
import { QueryWarehouseSchema } from "@/features/inventory/warehouse/warehouse.schema";
import { WarehouseList } from "@/features/inventory/warehouse/components";

export const Route = createFileRoute("/(application)/warehouses/")({
    validateSearch: (search) => QueryWarehouseSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(warehouseQueries.list(deps.search)),
    component: () => <WarehouseList />,
});
