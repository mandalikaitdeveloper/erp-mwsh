import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/(application)/purchase/candidates/general-import/")({
    // The old WO candidate page lives on as the Kebutuhan WO tab: no status and no scope open it.
    beforeLoad: ({ search }) => {
        throw redirect({
            to: "/purchase/po",
            search: { ...search, category: "IMPORT", status: undefined, scope: undefined },
        });
    },
});
