import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/(application)/purchase/draft/")({
    beforeLoad: () => {
        throw redirect({ to: "/purchase/po" });
    },
});
