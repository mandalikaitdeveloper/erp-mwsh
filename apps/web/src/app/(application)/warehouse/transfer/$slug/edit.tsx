import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { transferQueries } from "@/features/warehouse/transfer/transfer.queries";
import { TransferEditPage } from "@/features/warehouse/transfer/components/transfer-edit-page";
import { TransferRouteError } from "@/features/warehouse/transfer/components/transfer-route-error";

export const Route = createFileRoute("/(application)/warehouse/transfer/$slug/edit")({
  beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.transferWrite),
  loader: ({ context, params }) => Promise.all([
    context.queryClient.query({ ...transferQueries.detail(params.slug), staleTime: "static" }),
    context.queryClient.query({ ...transferQueries.warehouses({ purpose: "source" }), staleTime: "static" }),
  ]),
  errorComponent: TransferRouteError,
  component: EditTransferPage,
});

function EditTransferPage() {
  const { slug } = Route.useParams();
  return <TransferEditPage slug={slug} />;
}
