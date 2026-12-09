import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { z } from "zod";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { transferQueries } from "@/features/warehouse/transfer/transfer.queries";
import { TransferForm } from "@/features/warehouse/transfer/components/transfer-form";
import { TransferRouteError } from "@/features/warehouse/transfer/components/transfer-route-error";

export const Route = createFileRoute("/(application)/warehouse/transfer/new")({
  beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.transferWrite),
  validateSearch: (search): { source?: string } => parseListSearch(z.object({ source: z.string().optional() }), search),
  loader: ({ context }) => context.queryClient.query({ ...transferQueries.warehouses({ purpose: "source" }), staleTime: "static" }),
  errorComponent: TransferRouteError,
  component: NewTransferPage,
});

function NewTransferPage() {
  const search = Route.useSearch() as { source?: string };
  return <TransferForm sourceWarehouse={search.source} />;
}
