import { createFileRoute } from "@tanstack/react-router";
import { MockConsolFFOPage } from "@/mocks/consolidation/ffo";

export const Route = createFileRoute("/(application)/consolidation/ffo/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockConsolFFOPage />; }
