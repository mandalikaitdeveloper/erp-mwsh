import { createFileRoute, redirect } from "@tanstack/react-router";
import { firstReadablePurchaseOrderCategory, purchaseOrderOpenRoute } from "@/features/purchase/po/po-permissions";

export const Route = createFileRoute("/(application)/purchase/po/")({
    beforeLoad: ({ context }) => {
        const category = firstReadablePurchaseOrderCategory(context.store);
        throw redirect({ to: category ? purchaseOrderOpenRoute[category] : "/" });
    },
});
