import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { stockQueries } from "@/features/inventory/rm/stock/stock.queries";
import { QueryRMStockSchema } from "@erp/shared/inventory/rm/stock/stock.schema";
import { RMStockList } from "@/features/inventory/rm/stock/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/rm/stock/")({
    validateSearch: (search) => parseListSearch(QueryRMStockSchema, search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.rmStockRead),
    loader: ({ context, deps }) => {
        void context.queryClient.query(stockQueries.list(deps.search)).catch(() => undefined);
    },
    component: () => <RMStockList />,
});
