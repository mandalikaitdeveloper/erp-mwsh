import { createFileRoute, redirect } from "@tanstack/react-router";
import { purchaseOrderLifecycleStatus } from "@/features/purchase/po/po-navigation";

export const Route = createFileRoute("/(application)/purchase/po/fragrance/")({
    beforeLoad: ({ search }) => {
        throw redirect({
            to: "/purchase/po",
            search: { ...search, category: "FRAGRANCE", status: purchaseOrderLifecycleStatus(search) },
        });
    },
});
