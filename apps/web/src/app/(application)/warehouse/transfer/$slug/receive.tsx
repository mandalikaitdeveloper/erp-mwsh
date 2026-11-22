import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { transferQueries } from "@/features/warehouse/transfer/transfer.queries";
import { TransferReceive } from "@/features/warehouse/transfer/components/transfer-receive";
import { TransferRouteError } from "@/features/warehouse/transfer/components/transfer-route-error";

export const Route = createFileRoute("/(application)/warehouse/transfer/$slug/receive")({
  beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.transferReceive),
  loader: ({ context, params }) => context.queryClient.query({ ...transferQueries.detail(params.slug), staleTime: "static" }),
  errorComponent: TransferRouteError,
  component: ReceiveTransferPage,
});

function ReceiveTransferPage() {
  const { slug } = Route.useParams();
  return <TransferReceive slug={slug} />;
}
