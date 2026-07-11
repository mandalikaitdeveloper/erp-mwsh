import { createFileRoute } from "@tanstack/react-router";
import { MockConsolTesterPage } from "@/mocks/consolidation/tester";

export const Route = createFileRoute("/(application)/consolidation/tester/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockConsolTesterPage />; }
