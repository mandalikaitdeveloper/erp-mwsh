import { createFileRoute } from "@tanstack/react-router";
import { fgTransferQueries } from "@/features/inventory/transaction/transfer/fg/fg-transfer.queries";
import { QueryFGTransferSchema } from "@/features/inventory/transaction/transfer/fg/fg-transfer.schema";
import { FGTransferList } from "@/features/inventory/transaction/transfer/fg/components";

const ROUTE_ID = "/(application)/inventory/tg/";
const ROUTE_PATH = "/inventory/tg/";

export const Route = createFileRoute("/(application)/inventory/tg/")({
    validateSearch: (s) => QueryFGTransferSchema.parse(s),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(
            fgTransferQueries.list({ ...deps.search, dest_kind: "WAREHOUSE" }),
        ),
    component: () => (
        <FGTransferList
            pageTitle="Transfer Gudang FG"
            routeId={ROUTE_ID}
            routePath={ROUTE_PATH}
            fixedDestKind="WAREHOUSE"
        />
    ),
});
