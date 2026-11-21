import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { QueryStockTransferSchema } from "@erp/shared/warehouse/transfer/transfer.schema";
import { transferQueries } from "@/features/warehouse/transfer/transfer.queries";
import { TransferForm } from "@/features/warehouse/transfer/components/transfer-form";
import { useTransferDetail } from "@/features/warehouse/transfer/use.transfer";

export const Route = createFileRoute("/(application)/warehouse/transfer/$slug/edit")({
  beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.transferWrite),
  validateSearch: (search) => QueryStockTransferSchema.parse(search),
  loader: ({ context, params }) => context.queryClient.query({ ...transferQueries.detail(params.slug), staleTime: "static" }),
  component: EditTransferPage,
});

function EditTransferPage() {
  const { slug } = Route.useParams();
  const transfer = useTransferDetail(slug);
  return <TransferForm transfer={transfer.data} />;
}
