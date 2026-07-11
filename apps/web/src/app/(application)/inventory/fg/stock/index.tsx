import { createFileRoute } from "@tanstack/react-router";
import { fgStockQueries } from "@/features/inventory/monitoring/fg/stock/stock.queries";
import { QueryFGStockSchema } from "@/features/inventory/monitoring/fg/stock/stock.schema";
import { FGStockList } from "@/features/inventory/monitoring/fg/stock/components";

export const Route = createFileRoute("/(application)/inventory/fg/stock/")({
    validateSearch: (s) => QueryFGStockSchema.parse(s),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(fgStockQueries.list(deps.search)),
    component: () => <FGStockList />,
});
