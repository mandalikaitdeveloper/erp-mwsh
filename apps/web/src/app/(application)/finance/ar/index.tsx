import { createFileRoute } from "@tanstack/react-router";
import { MockARPage } from "@/mocks/finance/ar";

export const Route = createFileRoute("/(application)/finance/ar/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockARPage />; }
