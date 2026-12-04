import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router";
import { QueryStockOpnameSchema } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { parseListSearch } from "@/lib/list-search";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { stockOpnameQueries } from "@/features/warehouse/stock-opname/stock-opname.queries";
import { StockOpnameList } from "@/features/warehouse/stock-opname/components/list";

export const Route = createFileRoute("/(application)/warehouse/stock-opname/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.opnameRead),
    validateSearch: (search: Record<string, unknown> & SearchSchemaInput) =>
        parseListSearch(QueryStockOpnameSchema, search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.query({
            ...stockOpnameQueries.list(deps.search),
            staleTime: "static",
        }),
    pendingComponent: () => <TableSkeleton />,
    component: StockOpnameListPage,
});

function StockOpnameListPage() {
    return <StockOpnameList />;
}
