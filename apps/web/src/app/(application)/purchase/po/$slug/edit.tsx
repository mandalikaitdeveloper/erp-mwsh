import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { ParamPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PurchaseOrderAuthReadyGuard, requireAnyPurchaseOrderCapability } from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderWizardPage } from "@/features/purchase/po/components/po-wizard-page";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";
import { EditDraftSearchSchema } from "@/features/purchase/po/po-wizard-search";
import { poQueries } from "@/features/purchase/po/po.queries";

export const Route = createFileRoute("/(application)/purchase/po/$slug/edit")({
    validateSearch: (search) => parseListSearch(EditDraftSearchSchema, search),
    // The draft capability is checked on the page, once the PO shows its real category.
    beforeLoad: ({ context }) => requireAnyPurchaseOrderCapability(context.store, "read"),
    loader: ({ context, params }) => context.store.get(currentUserAtom)
        ? context.queryClient.query({ ...poQueries.detail(ParamPurchaseOrderSchema.parse(params).slug), staleTime: "static" })
        : undefined,
    errorComponent: PurchaseOrderRouteError,
    component: () => {
        const { slug } = Route.useParams();
        const { step } = Route.useSearch();
        return <PurchaseOrderAuthReadyGuard><PurchaseOrderWizardPage slug={slug} step={step} /></PurchaseOrderAuthReadyGuard>;
    },
});
