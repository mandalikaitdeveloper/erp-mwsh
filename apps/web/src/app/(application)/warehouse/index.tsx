import { createFileRoute } from "@tanstack/react-router";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { QueryWarehouseSchema } from "@/features/warehouse/warehouse.schema";
import { WarehouseList } from "@/features/warehouse/components";

export const Route = createFileRoute("/(application)/warehouse/")({
    validateSearch: (search) => QueryWarehouseSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(warehouseQueries.list(deps.search)),
    component: () => <WarehouseList />,
});
