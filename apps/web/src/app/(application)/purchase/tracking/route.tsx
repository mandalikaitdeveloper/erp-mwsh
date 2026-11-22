import { createFileRoute } from "@tanstack/react-router";
import { TrackingLayout } from "@/features/purchase/tracking/components/tracking-layout";
import { requireTrackingAccess } from "@/features/purchase/tracking/tracking-access";

// Guards the list, detail and shipment URLs. The API enforces the same grants on every request.
export const Route = createFileRoute("/(application)/purchase/tracking")({
    beforeLoad: ({ context }) => requireTrackingAccess(context.store),
    component: TrackingLayout,
});
