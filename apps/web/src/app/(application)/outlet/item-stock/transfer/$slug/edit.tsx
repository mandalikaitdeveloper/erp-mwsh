import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { OutletTransferEditPage } from "@/features/warehouse/item-stock/outlet/components/outlet-transfer-edit-page";
import { TransferRouteError } from "@/features/warehouse/transfer/components/transfer-route-error";
import { transferQueries } from "@/features/warehouse/transfer/transfer.queries";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/outlet/item-stock/transfer/$slug/edit")({
    // Changing a Retur draft needs the transfer key of outlet item stock (FS01).
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.itemStockTransfer),
    loader: ({ context, params }) => context.queryClient.query({ ...transferQueries.detail(params.slug), staleTime: "static" }),
    errorComponent: TransferRouteError,
    component: EditOutletReturnPage,
});

function EditOutletReturnPage() {
    const { slug } = Route.useParams();
    return <OutletTransferEditPage key={slug} slug={slug} />;
}
