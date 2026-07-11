import { createFileRoute } from "@tanstack/react-router";
import { MockWOPage } from "@/mocks/manufacturing/wo";

export const Route = createFileRoute("/(application)/manufacturing-v2/wo/")({
    component: RouteComponent,
});

function RouteComponent() {
    return <MockWOPage />;
}
