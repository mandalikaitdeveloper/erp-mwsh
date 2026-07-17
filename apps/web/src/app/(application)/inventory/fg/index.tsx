import { createFileRoute } from "@tanstack/react-router";
import { inventoryFgQueries } from "@/features/inventory/fg/fg.queries";
import { QueryFGSchema } from "@/features/inventory/fg/fg.schema";
import { FGList } from "@/features/inventory/fg/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/fg/")({
    validateSearch: (search) => QueryFGSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(inventoryFgQueries.list(deps.search)),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.fgRead),
    component: FGListPage,
});

function FGListPage() {
    return <FGList />;
}
