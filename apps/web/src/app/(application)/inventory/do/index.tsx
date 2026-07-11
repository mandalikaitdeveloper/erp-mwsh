import { createFileRoute } from "@tanstack/react-router";
import { fgTransferQueries } from "@/features/inventory/transaction/transfer/fg/fg-transfer.queries";
import { QueryFGTransferSchema } from "@/features/inventory/transaction/transfer/fg/fg-transfer.schema";
import { FGTransferList } from "@/features/inventory/transaction/transfer/fg/components";

const ROUTE_ID = "/(application)/inventory/do/";
const ROUTE_PATH = "/inventory/do/";

export const Route = createFileRoute("/(application)/inventory/do/")({
    validateSearch: (s) => QueryFGTransferSchema.parse(s),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(
            fgTransferQueries.list({ ...deps.search, dest_kind: "OUTLET" }),
        ),
    component: () => (
        <FGTransferList
            pageTitle="Delivery Order"
            routeId={ROUTE_ID}
            routePath={ROUTE_PATH}
            fixedDestKind="OUTLET"
        />
    ),
});
