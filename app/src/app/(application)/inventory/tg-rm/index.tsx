import { createFileRoute } from "@tanstack/react-router";
import { rmTransferQueries } from "@/features/inventory/transaction/transfer/rm/rm-transfer.queries";
import { QueryRMTransferSchema } from "@/features/inventory/transaction/transfer/rm/rm-transfer.schema";
import { RMTransferList } from "@/features/inventory/transaction/transfer/rm/components";

const ROUTE_ID = "/(application)/inventory/tg-rm/";
const ROUTE_PATH = "/inventory/tg-rm/";

export const Route = createFileRoute("/(application)/inventory/tg-rm/")({
    validateSearch: (s) => QueryRMTransferSchema.parse(s),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(rmTransferQueries.list(deps.search)),
    component: () => (
        <RMTransferList
            pageTitle="Transfer Gudang RM"
            routeId={ROUTE_ID}
            routePath={ROUTE_PATH}
        />
    ),
});
