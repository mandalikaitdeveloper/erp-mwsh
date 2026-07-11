import { createFileRoute } from "@tanstack/react-router";
import { MockPOPage } from "@/mocks/purchase/po";

export const Route = createFileRoute("/(application)/purchase/po/")({
    component: RouteComponent,
});

function RouteComponent() {
    return <MockPOPage />;
}
