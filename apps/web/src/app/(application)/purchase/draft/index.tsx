import { createFileRoute, redirect } from "@tanstack/react-router";
import { withoutPagingKeys } from "@/features/purchase/po/po-navigation";

export const Route = createFileRoute("/(application)/purchase/draft/")({
    beforeLoad: ({ search }) => {
        throw redirect({
            to: "/purchase/po",
            search: { ...withoutPagingKeys(search), status: "DRAFT" },
        });
    },
});
