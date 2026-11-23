import { createFileRoute, redirect } from "@tanstack/react-router";
import { purchaseOrderLifecycleStatus, withoutPagingKeys } from "@/features/purchase/po/po-navigation";

export const Route = createFileRoute("/(application)/purchase/po/fragrance/")({
    beforeLoad: ({ search }) => {
        throw redirect({
            to: "/purchase/po",
            search: { ...withoutPagingKeys(search), category: "FRAGRANCE", status: purchaseOrderLifecycleStatus(search) },
        });
    },
});
