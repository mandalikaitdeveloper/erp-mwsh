import { createFileRoute } from "@tanstack/react-router";
import { inventoryUnitQueries } from "@/features/master/unit/unit.queries";
import { QueryUnitSchema } from "@/features/master/unit/unit.schema";
import { UnitList } from "@/features/master/unit/components";

export const Route = createFileRoute("/(application)/master/unit/")({
    validateSearch: (search) => QueryUnitSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(inventoryUnitQueries.list(deps.search)),
    component: UnitListPage,
});

function UnitListPage() {
    return <UnitList />;
}
