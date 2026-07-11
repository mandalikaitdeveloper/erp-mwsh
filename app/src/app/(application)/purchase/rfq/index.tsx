import { createFileRoute } from "@tanstack/react-router";
import { MockRFQPage } from "@/mocks/purchase/rfq";

export const Route = createFileRoute("/(application)/purchase/rfq/")({
    component: RouteComponent,
});

function RouteComponent() {
    return <MockRFQPage />;
}
