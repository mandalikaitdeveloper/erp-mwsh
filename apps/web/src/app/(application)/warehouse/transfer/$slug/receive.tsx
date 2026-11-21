import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { QueryStockTransferSchema } from "@erp/shared/warehouse/transfer/transfer.schema";
import { transferQueries } from "@/features/warehouse/transfer/transfer.queries";
import { TransferReceive } from "@/features/warehouse/transfer/components/transfer-receive";

export const Route = createFileRoute("/(application)/warehouse/transfer/$slug/receive")({
  beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.transferReceive),
  validateSearch: (search) => QueryStockTransferSchema.parse(search),
  loader: ({ context, params }) => context.queryClient.query({ ...transferQueries.detail(params.slug), staleTime: "static" }),
  component: ReceiveTransferPage,
});

function ReceiveTransferPage() {
  const { slug } = Route.useParams();
  return <TransferReceive slug={slug} />;
}
