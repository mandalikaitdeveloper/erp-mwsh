import { createFileRoute, redirect } from "@tanstack/react-router";
import { purchaseOrderLifecycleStatus, withoutPagingKeys } from "@/features/purchase/po/po-navigation";

export const Route = createFileRoute("/(application)/purchase/po/local/")({
    beforeLoad: ({ search }) => {
        throw redirect({
            to: "/purchase/po",
            search: { ...withoutPagingKeys(search), category: "LOCAL", status: purchaseOrderLifecycleStatus(search) },
        });
    },
});
