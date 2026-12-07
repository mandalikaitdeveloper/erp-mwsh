import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { startQuery } from "@/lib/loader-prefetch";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { inventoryUnitQueries } from "@/features/master/unit/unit.queries";
import { QueryUnitSchema } from "@erp/shared/master/unit/unit.schema";
import { UnitList } from "@/features/master/unit/components";

export const Route = createFileRoute("/(application)/master/unit/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.master.unitRead),
    validateSearch: (search) => QueryUnitSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, inventoryUnitQueries.list(deps.search));
    },
    component: UnitListPage,
});

function UnitListPage() {
    return <UnitList />;
}
