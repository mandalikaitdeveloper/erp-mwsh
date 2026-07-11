import { createFileRoute } from "@tanstack/react-router";
import { MockTrackingPage } from "@/mocks/purchase/tracking";

export const Route = createFileRoute("/(application)/purchase/tracking/")({
    component: MockTrackingPage,
});
