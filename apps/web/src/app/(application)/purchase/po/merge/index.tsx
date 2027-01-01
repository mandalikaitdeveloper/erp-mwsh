import { createFileRoute, redirect } from "@tanstack/react-router";

/** The old address of the page "Gabung Draft". The dialog of the list and of the detail replaces it (draft-move-panel ui.md → Screens). */
export const Route = createFileRoute("/(application)/purchase/po/merge/")({
    beforeLoad: () => {
        throw redirect({ to: "/purchase/po", replace: true });
    },
});
