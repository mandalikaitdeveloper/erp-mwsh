import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { startQuery } from "@/lib/loader-prefetch";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { chargeCategoryQueries } from "@/features/master/charge-category/charge-category.queries";
import { QueryChargeCategorySchema } from "@erp/shared/master/charge-category/charge-category.schema";
import { ChargeCategoryList } from "@/features/master/charge-category/components";

export const Route = createFileRoute("/(application)/master/charge-category/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.master.chargeCategoryRead),
    validateSearch: (search) => QueryChargeCategorySchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, chargeCategoryQueries.list(deps.search));
    },
    component: ChargeCategoryListPage,
});

function ChargeCategoryListPage() {
    return <ChargeCategoryList />;
}
