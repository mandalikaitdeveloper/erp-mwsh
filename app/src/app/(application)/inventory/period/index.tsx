import { createFileRoute } from "@tanstack/react-router";
import { PeriodCloseList } from "@/features/inventory/period/components";

export const Route = createFileRoute("/(application)/inventory/period/")({
    component: () => <PeriodCloseList />,
});
