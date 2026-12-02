import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/(application)/purchase/candidates/general-local/")({
    // The old WO candidate page lives on as the Kebutuhan WO tab: no status and no scope open it.
    beforeLoad: ({ search }) => {
        throw redirect({
            to: "/purchase/po",
            search: { ...search, category: "LOCAL", status: undefined, scope: undefined },
        });
    },
});
