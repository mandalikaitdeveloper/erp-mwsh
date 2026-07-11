import { createFileRoute } from "@tanstack/react-router";
import { MockForecastOthersPage } from "@/mocks/forecasts/others";

export const Route = createFileRoute("/(application)/forecasts/others/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockForecastOthersPage />; }
