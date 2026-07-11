import { createFileRoute } from "@tanstack/react-router";
import { MockRecipesPage } from "@/mocks/recipes";

export const Route = createFileRoute("/(application)/recipes/")({
    component: RouteComponent,
});

function RouteComponent() {
    return <MockRecipesPage />;
}
