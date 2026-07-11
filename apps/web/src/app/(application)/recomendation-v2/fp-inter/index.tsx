import { createFileRoute } from "@tanstack/react-router";
import { MockRecomFPInterPage } from "@/mocks/recomendation-v2/fp-inter";

export const Route = createFileRoute("/(application)/recomendation-v2/fp-inter/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockRecomFPInterPage />; }
