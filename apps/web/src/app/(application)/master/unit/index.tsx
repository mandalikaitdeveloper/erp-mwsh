import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { startQuery } from "@/lib/loader-prefetch";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { inventoryUnitQueries } from "@/features/master/unit/unit.queries";
import { QueryUnitSchema, type QueryUnitDTO } from "@erp/shared/master/unit/unit.schema";
import { UnitList } from "@/features/master/unit/components";
import { z } from "zod";
import { zQueryNumber } from "@erp/shared/lib/boundary";

type UnitPageSearch = QueryUnitDTO & {
    tab?: "unit" | "conversion";
    conversion_search?: string;
    panel?: "create" | "edit";
    id?: number;
};
export function parseUnitSearch(search: Record<string, unknown>): UnitPageSearch {
    const parsed = QueryUnitSchema.extend({
        tab: z.enum(["unit", "conversion"]).catch("unit"),
        conversion_search: z.string().trim().max(100).optional().catch(undefined),
        panel: z.enum(["create", "edit"]).optional().catch(undefined),
        id: zQueryNumber.pipe(z.number().int().positive()).optional().catch(undefined),
    }).parse(search);
    if (parsed.panel === "edit" && !parsed.id) parsed.panel = undefined;
    if (parsed.panel !== "edit") parsed.id = undefined;
    return parsed;
}
export const Route = createFileRoute("/(application)/master/unit/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.master.unitRead),
    validateSearch: parseUnitSearch,
    loaderDeps: ({ search }) => ({ search: QueryUnitSchema.parse(search) }),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, inventoryUnitQueries.list(deps.search));
    },
    component: UnitListPage,
});

function UnitListPage() {
    return <UnitList />;
}
