import { Outlet } from "@tanstack/react-router";
import { useTrackingScopeCleanup } from "../tracking-scope";

/** Shared shell of the tracking URLs. It drops cached tracking rows of any earlier authorization scope. */
export function TrackingLayout() {
    useTrackingScopeCleanup();
    return <Outlet />;
}
