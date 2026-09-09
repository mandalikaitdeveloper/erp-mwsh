import { createFileRoute, redirect } from "@tanstack/react-router";
import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { firstReadablePurchaseOrderCategory, purchaseOrderDraftRoute } from "@/features/purchase/po/po-permissions";

export const Route = createFileRoute("/(application)/purchase/po/create")({
    beforeLoad: ({ context }) => {
        const user = context.store.get(currentUserAtom);
        const category = firstReadablePurchaseOrderCategory({
            permissions: user?.permissions ?? [],
            isSuperAdmin: context.store.get(isSuperAdminAtom),
        });
        throw redirect({ to: category ? purchaseOrderDraftRoute[category] : "/purchase/po" });
    },
});
