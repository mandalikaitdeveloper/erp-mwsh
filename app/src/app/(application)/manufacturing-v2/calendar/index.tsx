import { createFileRoute } from "@tanstack/react-router";
import { MockCalendarPage } from "@/mocks/manufacturing/calendar";

export const Route = createFileRoute("/(application)/manufacturing-v2/calendar/")({
    component: MockCalendarPage,
});
