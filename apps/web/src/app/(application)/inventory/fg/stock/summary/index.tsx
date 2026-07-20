import { createFileRoute } from "@tanstack/react-router";
import { QueryFGStockSummarySchema } from "@erp/shared/inventory/fg/stock/stock.schema";
import { stockQueries } from "@/features/inventory/fg/stock/stock.queries";
import { FGStockSummaryPage } from "@/features/inventory/fg/stock/components/stock-summary";

export const Route = createFileRoute("/(application)/inventory/fg/stock/summary/")({
    validateSearch: (search) => QueryFGStockSummarySchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(stockQueries.summary(deps.search)),
    component: FGStockSummaryPage,
    pendingComponent: () => <div>Loading data...</div>,
});
