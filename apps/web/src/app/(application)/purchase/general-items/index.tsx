import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { QueryGeneralItemSchema } from "@erp/shared/purchase/general-item/general-item.schema";
import { generalItemQueries } from "@/features/purchase/general-item/general-item.queries";
import { GeneralItemList } from "@/features/purchase/general-item/components";

// validateSearch comes first: TypeScript infers `deps.search` from the options in source order.
export const Route = createFileRoute("/(application)/purchase/general-items/")({
    validateSearch: (search) => QueryGeneralItemSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.query({ ...generalItemQueries.list(deps.search), staleTime: "static" }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.itemRead),
    pendingComponent: () => <TableSkeleton />,
    component: GeneralItemListPage,
});

function GeneralItemListPage() {
    return <GeneralItemList />;
}
