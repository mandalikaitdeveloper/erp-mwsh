import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ParamPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PurchaseOrderAuthReadyGuard, requireAnyPurchaseOrderCapability } from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderWizardPage } from "@/features/purchase/po/components/po-wizard-page";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";
import { WIZARD_STEPS } from "@/features/purchase/po/components/form/po-wizard-steps";
import { poQueries } from "@/features/purchase/po/po.queries";

const EditSearchSchema = z.object({
    step: z.enum(WIZARD_STEPS.map((step) => step.id) as [string, ...string[]]).optional(),
}).strict();

export const Route = createFileRoute("/(application)/purchase/po/$slug/edit")({
    validateSearch: (search) => EditSearchSchema.parse(search),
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
