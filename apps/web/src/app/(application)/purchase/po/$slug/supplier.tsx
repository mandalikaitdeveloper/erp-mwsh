import { createFileRoute, redirect } from "@tanstack/react-router";

/** The old address of the page "Ganti Supplier". The side panel "Ubah Supplier" of the detail replaces it (draft-move-panel ui.md → Screens). */
export const Route = createFileRoute("/(application)/purchase/po/$slug/supplier")({
    beforeLoad: ({ params }) => {
        throw redirect({ to: "/purchase/po/$slug", params: { slug: params.slug }, replace: true });
    },
});
