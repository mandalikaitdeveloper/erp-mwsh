import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { firstDraftPurchaseOrderCategory, requirePurchaseOrderCapability } from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderWizardPage } from "@/features/purchase/po/components/po-wizard-page";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";
import { WIZARD_STEPS } from "@/features/purchase/po/components/form/po-wizard-steps";
import { ApiClientError } from "@/lib/api";

const ManualDraftSearchSchema = z.object({
    category: z.enum(PurchaseOrderCategory).optional(),
    step: z.enum(WIZARD_STEPS.map((step) => step.id) as [string, ...string[]]).optional(),
}).strict();

export const Route = createFileRoute("/(application)/purchase/po/new/")({
    validateSearch: (search) => ManualDraftSearchSchema.parse(search),
    beforeLoad: ({ context, search }) => {
        if (search.category) {
            requirePurchaseOrderCapability(context.store, search.category, "draft");
            return;
        }
        const user = context.store.get(currentUserAtom);
        if (!user) return;
        const first = firstDraftPurchaseOrderCategory({ permissions: user.permissions ?? [], isSuperAdmin: context.store.get(isSuperAdminAtom) });
        if (first === null) throw new ApiClientError(403, "Permission required: draft capability of a Purchase category");
        throw redirect({ to: "/purchase/po/new", search: { ...search, category: first } });
    },
    errorComponent: PurchaseOrderRouteError,
    component: () => {
        const { category, step } = Route.useSearch();
        return <PurchaseOrderWizardPage category={category} step={step} />;
    },
});
