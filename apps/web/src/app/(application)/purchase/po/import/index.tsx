import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PurchaseOrderOpenPage, validatePurchaseOrderOpenSearch } from "@/features/purchase/po/components/open-route";
import { poQueries } from "@/features/purchase/po/po.queries";
import { poPermission } from "@/features/purchase/po/po-permissions";

export const Route = createFileRoute("/(application)/purchase/po/import/")({
    validateSearch: (search) => validatePurchaseOrderOpenSearch("IMPORT", search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, poPermission("IMPORT", "read")),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(poQueries.openLines(deps.search)),
    component: () => <PurchaseOrderOpenPage category="IMPORT" />,
});
