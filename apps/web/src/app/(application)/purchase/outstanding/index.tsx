import { createFileRoute } from "@tanstack/react-router";
import { MockOutstandingPage } from "@/mocks/purchase/outstanding";

export const Route = createFileRoute("/(application)/purchase/outstanding/")({
    component: MockOutstandingPage,
});
