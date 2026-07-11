import { createFileRoute } from "@tanstack/react-router";
import { inventoryFgQueries } from "@/features/inventory/fg/fg.queries";
import { QueryFGSchema } from "@/features/inventory/fg/fg.schema";
import { FGList } from "@/features/inventory/fg/components";

export const Route = createFileRoute("/(application)/inventory/fg/")({
    validateSearch: (search) => QueryFGSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(inventoryFgQueries.list(deps.search)),
    component: FGListPage,
});

function FGListPage() {
    return <FGList />;
}
