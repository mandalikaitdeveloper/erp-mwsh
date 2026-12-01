import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { QueryStockTransferSchema } from "@erp/shared/warehouse/transfer/transfer.schema";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { transferQueries } from "@/features/warehouse/transfer/transfer.queries";
import { TransferList } from "@/features/warehouse/transfer/components/transfer-list";
import { TransferRouteError } from "@/features/warehouse/transfer/components/transfer-route-error";

export const Route = createFileRoute("/(application)/warehouse/transfer/")({
  beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.transferRead),
  validateSearch: (search) => search.status_group === "all"
    ? { ...QueryStockTransferSchema.parse({ ...search, status_group: undefined }), status_group: "all" as const }
    : QueryStockTransferSchema.parse(search),
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ context, deps }) => context.queryClient.query({ ...transferQueries.list({ ...deps.search, status_group: deps.search.status_group === "all" ? undefined : deps.search.status_group ?? "my_tasks" }), staleTime: "static" }),
  pendingComponent: () => <TableSkeleton />,
  errorComponent: TransferRouteError,
  component: () => <TransferList />,
});
