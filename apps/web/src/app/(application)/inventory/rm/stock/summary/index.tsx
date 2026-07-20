import { createFileRoute } from "@tanstack/react-router";
import { QueryRMStockSummarySchema } from "@erp/shared/inventory/rm/stock/stock.schema";
import { stockQueries } from "@/features/inventory/rm/stock/stock.queries";
import { RMStockSummaryPage } from "@/features/inventory/rm/stock/components/stock-summary";

export const Route = createFileRoute("/(application)/inventory/rm/stock/summary/")({
    validateSearch: (search) => QueryRMStockSummarySchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(stockQueries.summary(deps.search)),
    component: RMStockSummaryPage,
    pendingComponent: () => <div>Loading data...</div>,
});
