import { createFileRoute } from "@tanstack/react-router";
import { MockQCPage } from "@/mocks/manufacturing/qc";

export const Route = createFileRoute("/(application)/manufacturing-v2/qc/")({
    component: RouteComponent,
});

function RouteComponent() {
    return <MockQCPage />;
}
