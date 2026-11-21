import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { QueryStockTransferSchema } from "@erp/shared/warehouse/transfer/transfer.schema";
import { transferQueries } from "@/features/warehouse/transfer/transfer.queries";
import { TransferPrepare } from "@/features/warehouse/transfer/components/transfer-prepare";

export const Route = createFileRoute("/(application)/warehouse/transfer/$slug/prepare")({
  beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.transferPrepare),
  validateSearch: (search) => QueryStockTransferSchema.parse(search),
  loader: ({ context, params }) => context.queryClient.query({ ...transferQueries.detail(params.slug), staleTime: "static" }),
  component: PrepareTransferPage,
});

function PrepareTransferPage() {
  const { slug } = Route.useParams();
  return <TransferPrepare slug={slug} />;
}
