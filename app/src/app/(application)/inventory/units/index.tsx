import { createFileRoute } from "@tanstack/react-router";
import { inventoryUnitQueries } from "@/features/inventory/unit/unit.queries";
import { QueryUnitSchema } from "@/features/inventory/unit/unit.schema";
import { UnitList } from "@/features/inventory/unit/components";

export const Route = createFileRoute("/(application)/inventory/units/")({
    validateSearch: (search) => QueryUnitSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(inventoryUnitQueries.list(deps.search)),
    component: UnitListPage,
});

function UnitListPage() {
    return <UnitList />;
}
