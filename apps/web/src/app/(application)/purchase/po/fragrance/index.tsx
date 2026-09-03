import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PurchaseOrderOpenPage, validatePurchaseOrderOpenSearch } from "@/features/purchase/po/components/open-route";
import { poQueries } from "@/features/purchase/po/po.queries";
import { poPermission } from "@/features/purchase/po/po-permissions";

export const Route = createFileRoute("/(application)/purchase/po/fragrance/")({
    validateSearch: (search) => validatePurchaseOrderOpenSearch("FRAGRANCE", search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, poPermission("FRAGRANCE", "read")),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(poQueries.openLines(deps.search)),
    component: () => <PurchaseOrderOpenPage category="FRAGRANCE" />,
});
