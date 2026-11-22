import { createFileRoute } from "@tanstack/react-router";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { QueryWarehouseSchema } from "@erp/shared/warehouse/warehouse.schema";
import { WarehouseList } from "@/features/warehouse/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { WAREHOUSE_READ_BASE } from "@erp/shared/rbac/scoped-keys";

export const Route = createFileRoute("/(application)/warehouse/")({
    validateSearch: (search) => QueryWarehouseSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(warehouseQueries.list(deps.search)),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.warehouse.read, { orScoped: WAREHOUSE_READ_BASE }),
    component: () => <WarehouseList />,
});
