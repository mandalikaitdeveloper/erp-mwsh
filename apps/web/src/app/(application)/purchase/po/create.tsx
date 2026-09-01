import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/(application)/purchase/po/create")({
    beforeLoad: () => {
        throw redirect({ to: "/purchase/po" });
    },
});
