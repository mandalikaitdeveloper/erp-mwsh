import { createFileRoute } from "@tanstack/react-router";
import {
    activityLogQueries,
} from "@/features/activity-log/activity-log.queries";
import { QueryActivityLogSchema } from "@erp/shared/activity-log/activity-log.schema";
import { ActivityLogPage } from "@/features/activity-log/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/activity-log/")({
    validateSearch: (search) => QueryActivityLogSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(activityLogQueries.list(deps.search)),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.activityLog.read),
    component: ActivityLogPage,
    pendingComponent: () => (
        <div className="p-8 text-center text-muted-foreground">Memuat log aktivitas…</div>
    ),
});
