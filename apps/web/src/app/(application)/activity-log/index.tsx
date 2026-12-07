import { createFileRoute } from "@tanstack/react-router";
import {
    activityLogQueries,
} from "@/features/activity-log/activity-log.queries";
import { QueryActivityLogSchema } from "@erp/shared/activity-log/activity-log.schema";
import { ActivityLogPage } from "@/features/activity-log/components";
import { requirePermission } from "@/features/auth/require-permission";
import { startQuery } from "@/lib/loader-prefetch";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/activity-log/")({
    validateSearch: (search) => QueryActivityLogSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, activityLogQueries.list(deps.search));
    },
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.activityLog.read),
    component: ActivityLogPage,
});
