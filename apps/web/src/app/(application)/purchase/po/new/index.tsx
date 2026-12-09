import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { PurchaseOrderAuthReadyGuard, requireManualDraftCategory } from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderWizardPage } from "@/features/purchase/po/components/po-wizard-page";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";
import { ManualDraftSearchSchema } from "@/features/purchase/po/po-wizard-search";

export const Route = createFileRoute("/(application)/purchase/po/new/")({
    validateSearch: (search) => parseListSearch(ManualDraftSearchSchema, search),
    beforeLoad: ({ context, search }) => requireManualDraftCategory(context.store, search),
    errorComponent: PurchaseOrderRouteError,
    component: () => {
        const { category, step } = Route.useSearch();
        return <PurchaseOrderAuthReadyGuard><PurchaseOrderWizardPage category={category} step={step} /></PurchaseOrderAuthReadyGuard>;
    },
});
