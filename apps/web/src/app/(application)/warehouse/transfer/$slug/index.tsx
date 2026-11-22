import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { transferQueries } from "@/features/warehouse/transfer/transfer.queries";
import { TransferDetail } from "@/features/warehouse/transfer/components/transfer-detail";
import { TransferRouteError } from "@/features/warehouse/transfer/components/transfer-route-error";

const detailPermissions = [PERMISSIONS.warehouse.transferRead, PERMISSIONS.warehouse.transferWrite, PERMISSIONS.warehouse.transferPrepare, PERMISSIONS.warehouse.transferApproveSend, PERMISSIONS.warehouse.transferSend, PERMISSIONS.warehouse.transferReceive, PERMISSIONS.warehouse.transferApproveReceive, PERMISSIONS.warehouse.transferApproveLoss];

export const Route = createFileRoute("/(application)/warehouse/transfer/$slug/")({
  beforeLoad: ({ context }) => requirePermission(context.store, detailPermissions),
  loader: ({ context, params }) => context.queryClient.query({ ...transferQueries.detail(params.slug), staleTime: "static" }),
  errorComponent: TransferRouteError,
  component: TransferDetailPage,
});

function TransferDetailPage() {
  const { slug } = Route.useParams();
  return <TransferDetail slug={slug} />;
}
