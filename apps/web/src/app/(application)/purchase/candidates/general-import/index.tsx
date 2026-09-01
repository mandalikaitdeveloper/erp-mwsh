import { createFileRoute, redirect } from "@tanstack/react-router";
// Kept for bookmarks and old sidebar links; candidate selection now lives in the category Draft page.
export const Route = createFileRoute("/(application)/purchase/candidates/general-import/")({
    beforeLoad: () => { throw redirect({ to: "/purchase/draft/import" }); },
});
