import { createFileRoute } from "@tanstack/react-router";
import { MockConsolImporPage } from "@/mocks/consolidation/impor";

export const Route = createFileRoute("/(application)/consolidation/impor/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockConsolImporPage />; }
