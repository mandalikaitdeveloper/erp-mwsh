import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { transferQueries } from "@/features/warehouse/transfer/transfer.queries";
import { TransferPrepare } from "@/features/warehouse/transfer/components/transfer-prepare";
import { TransferRouteError } from "@/features/warehouse/transfer/components/transfer-route-error";

export const Route = createFileRoute("/(application)/warehouse/transfer/$slug/prepare")({
  beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.transferPrepare),
  loader: ({ context, params }) => context.queryClient.query({ ...transferQueries.detail(params.slug), staleTime: "static" }),
  errorComponent: TransferRouteError,
  component: PrepareTransferPage,
});

function PrepareTransferPage() {
  const { slug } = Route.useParams();
  return <TransferPrepare slug={slug} />;
}
