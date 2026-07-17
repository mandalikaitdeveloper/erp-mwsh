import { createFileRoute } from "@tanstack/react-router";
import { inventoryRmQueries } from "@/features/inventory/rm/rm.queries";
import { QueryRMSchema } from "@/features/inventory/rm/rm.schema";
import { RMList } from "@/features/inventory/rm/components";
import { requirePermission } from "@/features/auth/require-permission";
import { jotaiStore } from "@/lib/store";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/rm/")({
    validateSearch: (search) => QueryRMSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(inventoryRmQueries.list(deps.search)),
    beforeLoad: () => requirePermission(jotaiStore, PERMISSIONS.inventory.rmRead),
    component: RMListPage,
});

function RMListPage() {
    return <RMList />;
}
