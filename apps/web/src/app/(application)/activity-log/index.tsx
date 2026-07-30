import { createFileRoute } from "@tanstack/react-router";
import {
    activityLogQueries,
    ACTIVITY_LOG_DEFAULT_PARAMS,
} from "@/features/activity-log/activity-log.queries";
import { ActivityLogPage } from "@/features/activity-log/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/activity-log/")({
    loader: ({ context }) =>
        context.queryClient.ensureQueryData(activityLogQueries.list(ACTIVITY_LOG_DEFAULT_PARAMS)),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.activityLog.read),
    component: ActivityLogPage,
    pendingComponent: () => (
        <div className="p-8 text-center text-muted-foreground">Memuat log aktivitas…</div>
    ),
});
