import { createFileRoute } from "@tanstack/react-router";
import { MockRecomTesterPage } from "@/mocks/recomendation-v2/tester";

export const Route = createFileRoute("/(application)/recomendation-v2/tester/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockRecomTesterPage />; }
