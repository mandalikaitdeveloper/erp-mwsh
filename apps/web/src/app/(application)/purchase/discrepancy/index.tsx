import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PURCHASE_ORDER_READ_PERMISSIONS } from "@/features/purchase/po/po-permissions";
import { PurchaseOrderRouteError, PurchaseOrderRoutePending } from "@/features/purchase/po/components/po-route-boundary";
import { PurchaseOrderDiscrepancyPage, validatePurchaseOrderDiscrepancySearch } from "@/features/purchase/discrepancy/components/discrepancy-route";
import { discrepancyQueries } from "@/features/purchase/discrepancy/discrepancy.queries";

export const Route = createFileRoute("/(application)/purchase/discrepancy/")({
  validateSearch: validatePurchaseOrderDiscrepancySearch,
  loaderDeps: ({ search }) => ({ search }),
  beforeLoad: ({ context }) => requirePermission(context.store, PURCHASE_ORDER_READ_PERMISSIONS),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(discrepancyQueries.list(deps.search)),
  pendingComponent: PurchaseOrderRoutePending,
  errorComponent: PurchaseOrderRouteError,
  component: () => <PurchaseOrderDiscrepancyPage search={Route.useSearch()} />,
});
