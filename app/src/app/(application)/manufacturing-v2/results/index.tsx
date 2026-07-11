import { createFileRoute } from "@tanstack/react-router";
import { MockResultsPage } from "@/mocks/manufacturing/results";

export const Route = createFileRoute("/(application)/manufacturing-v2/results/")({
    component: RouteComponent,
});

function RouteComponent() {
    return <MockResultsPage />;
}
