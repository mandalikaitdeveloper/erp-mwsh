import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { QueryStockTransferSchema, type QueryStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { startQuery } from "@/lib/loader-prefetch";
import { transferQueries } from "@/features/warehouse/transfer/transfer.queries";
import { TransferList } from "@/features/warehouse/transfer/components/transfer-list";
import { TransferRouteError } from "@/features/warehouse/transfer/components/transfer-route-error";

type TransferSearch = Omit<QueryStockTransferDTO, "status_group"> & { status_group?: QueryStockTransferDTO["status_group"] | "all" };

export const Route = createFileRoute("/(application)/warehouse/transfer/")({
  beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.transferRead),
  validateSearch: (search): TransferSearch => search.status_group === "all"
    ? { ...parseListSearch(QueryStockTransferSchema, { ...search, status_group: undefined }), status_group: "all" as const }
    : parseListSearch(QueryStockTransferSchema, search),
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ context, deps }) => {
    const search = deps.search as TransferSearch;
    startQuery(context.queryClient, transferQueries.list({ ...search, status_group: search.status_group === "all" ? undefined : search.status_group ?? "my_tasks" }));
  },
  errorComponent: TransferRouteError,
  component: () => <TransferList />,
});
