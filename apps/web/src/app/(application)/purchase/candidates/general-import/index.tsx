import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/(application)/purchase/candidates/general-import/")({
    // The old WO candidate page lives on as Kandidat WO Lama (BR17).
    beforeLoad: () => {
        throw redirect({ to: "/purchase/candidates", search: { category: "IMPORT" } });
    },
});
