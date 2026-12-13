import { Outlet } from "@tanstack/react-router";
import { useTrackingScopeCleanup } from "../tracking-scope";
import { TrackingDeliveryList } from "./tracking-delivery-list";

/** Shared shell of the tracking URLs. It drops cached tracking rows of any earlier authorization scope. */
export function TrackingLayout() {
    useTrackingScopeCleanup();
    return <Outlet />;
}

/** PO Delivery lives outside the tracking URLs, so it drops the cached tracking rows of an earlier scope itself. */
export function TrackingDeliveryPage() {
    useTrackingScopeCleanup();
    return <TrackingDeliveryList />;
}
