import { createFileRoute } from "@tanstack/react-router";
import { MockConsolLokalPage } from "@/mocks/consolidation/lokal";

export const Route = createFileRoute("/(application)/consolidation/lokal/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockConsolLokalPage />; }
