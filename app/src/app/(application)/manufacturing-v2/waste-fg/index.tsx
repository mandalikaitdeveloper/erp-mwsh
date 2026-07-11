import { createFileRoute } from "@tanstack/react-router";
import { MockWasteFGPage } from "@/mocks/manufacturing/waste-fg";

export const Route = createFileRoute("/(application)/manufacturing-v2/waste-fg/")({
    component: MockWasteFGPage,
});
