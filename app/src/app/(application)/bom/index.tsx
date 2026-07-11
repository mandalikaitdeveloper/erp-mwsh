import { createFileRoute } from "@tanstack/react-router";
import { MockBOMPage } from "@/mocks/bom";

export const Route = createFileRoute("/(application)/bom/")({
    component: RouteComponent,
});

function RouteComponent() {
    return <MockBOMPage />;
}
