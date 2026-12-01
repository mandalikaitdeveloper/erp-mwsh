import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { inventoryUnitQueries } from "@/features/master/unit/unit.queries";
import { QueryUnitSchema } from "@erp/shared/master/unit/unit.schema";
import { UnitList } from "@/features/master/unit/components";
import { z } from "zod";
import { zQueryNumber } from "@erp/shared/lib/boundary";

export const Route = createFileRoute("/(application)/master/unit/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.master.unitRead),
    validateSearch: (search) => QueryUnitSchema.extend({
        tab: z.enum(["unit", "conversion"]).catch("unit"),
        panel: z.enum(["create", "edit"]).optional().catch(undefined),
        id: zQueryNumber.pipe(z.number().int().positive()).optional().catch(undefined),
    }).parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(inventoryUnitQueries.list(deps.search)),
    component: UnitListPage,
});

function UnitListPage() {
    return <UnitList />;
}
