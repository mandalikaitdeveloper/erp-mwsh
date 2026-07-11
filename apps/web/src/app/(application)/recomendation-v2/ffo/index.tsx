import { createFileRoute } from "@tanstack/react-router";
import { MockRecomFFOPage } from "@/mocks/recomendation-v2/ffo";

export const Route = createFileRoute("/(application)/recomendation-v2/ffo/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockRecomFFOPage />; }
