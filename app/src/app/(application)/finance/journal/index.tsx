import { createFileRoute } from "@tanstack/react-router";
import { MockJournalPage } from "@/mocks/finance/journal";

export const Route = createFileRoute("/(application)/finance/journal/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockJournalPage />; }
