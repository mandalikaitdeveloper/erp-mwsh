import { createFileRoute, redirect } from "@tanstack/react-router";

// Kept for bookmarks and old sidebar links; candidate selection now lives in the category Draft page.
export const Route = createFileRoute("/(application)/purchase/candidates/fragrance/")({
    beforeLoad: () => { throw redirect({ to: "/purchase/draft/fragrance" }); },
});
