import { createFileRoute } from "@tanstack/react-router";
import { rmStockQueries } from "@/features/inventory/monitoring/rm/stock/stock.queries";
import { QueryRMStockSchema } from "@/features/inventory/monitoring/rm/stock/stock.schema";
import { RMStockList } from "@/features/inventory/monitoring/rm/stock/components";

export const Route = createFileRoute("/(application)/inventory/rm/stock/")({
    validateSearch: (s) => QueryRMStockSchema.parse(s),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(rmStockQueries.list(deps.search)),
    component: () => <RMStockList />,
});
