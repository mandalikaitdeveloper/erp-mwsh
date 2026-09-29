import { createFileRoute, redirect } from "@tanstack/react-router";
import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { firstDraftPurchaseOrderCategory } from "@/features/purchase/po/po-capability-guard";
import { purchaseOrderDraftRoute } from "@/features/purchase/po/po-permissions";

export const Route = createFileRoute("/(application)/purchase/po/create")({
    beforeLoad: ({ context }) => {
        const user = context.store.get(currentUserAtom);
        const category = firstDraftPurchaseOrderCategory({
            permissions: user?.permissions ?? [],
            isSuperAdmin: context.store.get(isSuperAdminAtom),
        });
        throw redirect({ to: category ? purchaseOrderDraftRoute[category] : "/purchase/po" });
    },
});
