import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { inventoryRmQueries } from "@/features/inventory/rm/rm.queries";
import { QueryRMSchema } from "@erp/shared/inventory/rm/rm.schema";
import { RMList } from "@/features/inventory/rm/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { startQuery } from "@/lib/loader-prefetch";

export const Route = createFileRoute("/(application)/inventory/rm/")({
    validateSearch: (search) => parseListSearch(QueryRMSchema, search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, inventoryRmQueries.list(deps.search));
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.rmRead),
    component: RMListPage,
});

function RMListPage() {
    return <RMList />;
}
