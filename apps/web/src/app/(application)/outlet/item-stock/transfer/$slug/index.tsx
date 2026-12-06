import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { OutletTransferDetail } from "@/features/warehouse/item-stock/outlet/components/outlet-transfer-detail";
import { TransferRouteError } from "@/features/warehouse/transfer/components/transfer-route-error";
import { transferQueries } from "@/features/warehouse/transfer/transfer.queries";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/outlet/item-stock/transfer/$slug/")({
    // The page needs the read key; its actions need the transfer key (FS01, the API is the authority).
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.itemStockRead),
    loader: ({ context, params }) => context.queryClient.query({ ...transferQueries.detail(params.slug), staleTime: "static" }),
    errorComponent: TransferRouteError,
    component: OutletTransferPage,
});

function OutletTransferPage() {
    const { slug } = Route.useParams();
    return <OutletTransferDetail key={slug} slug={slug} />;
}
