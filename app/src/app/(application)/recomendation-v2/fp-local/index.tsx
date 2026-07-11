import { createFileRoute } from "@tanstack/react-router";
import { MockRecomFPLocalPage } from "@/mocks/recomendation-v2/fp-local";

export const Route = createFileRoute("/(application)/recomendation-v2/fp-local/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockRecomFPLocalPage />; }
