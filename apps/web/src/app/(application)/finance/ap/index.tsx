import { createFileRoute } from "@tanstack/react-router";
import { MockAPPage } from "@/mocks/finance/ap";

export const Route = createFileRoute("/(application)/finance/ap/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockAPPage />; }
