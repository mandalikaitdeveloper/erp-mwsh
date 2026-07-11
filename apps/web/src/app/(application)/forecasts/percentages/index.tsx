import { createFileRoute } from "@tanstack/react-router";
import { MockForecastPercentagesPage } from "@/mocks/forecasts/percentages";

export const Route = createFileRoute("/(application)/forecasts/percentages/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockForecastPercentagesPage />; }
