import { createFileRoute } from "@tanstack/react-router";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { parseWarehouseListSearch } from "@/features/warehouse/use.warehouse";
import { WarehouseList } from "@/features/warehouse/components";
import { requirePermission } from "@/features/auth/require-permission";
import { startQuery } from "@/lib/loader-prefetch";
import { PERMISSIONS } from "@/shared/permissions";
import { WAREHOUSE_READ_BASE } from "@erp/shared/rbac/scoped-keys";

export const Route = createFileRoute("/(application)/warehouse/")({
    validateSearch: (search) => parseWarehouseListSearch(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, warehouseQueries.list(deps.search));
    },
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.warehouse.read, { orScoped: WAREHOUSE_READ_BASE }),
    component: () => <WarehouseList />,
});
