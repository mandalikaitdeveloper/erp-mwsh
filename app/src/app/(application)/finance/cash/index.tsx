import { createFileRoute } from "@tanstack/react-router";
import { MockCashPage } from "@/mocks/finance/cash";

export const Route = createFileRoute("/(application)/finance/cash/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockCashPage />; }
