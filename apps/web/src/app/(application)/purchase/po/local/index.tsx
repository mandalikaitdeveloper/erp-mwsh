import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/(application)/purchase/po/local/")({
    beforeLoad: ({ search }) => {
        throw redirect({
            to: "/purchase/po",
            search: { ...search, category: "LOCAL" },
        });
    },
});
