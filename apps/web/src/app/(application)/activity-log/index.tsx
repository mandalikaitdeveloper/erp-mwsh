import { createFileRoute } from "@tanstack/react-router";
import {
    activityLogQueries,
    ACTIVITY_LOG_DEFAULT_PARAMS,
} from "@/features/activity-log/activity-log.queries";
import { ActivityLogPage } from "@/features/activity-log/components";

export const Route = createFileRoute("/(application)/activity-log/")({
    loader: ({ context }) =>
        context.queryClient.ensureQueryData(activityLogQueries.list(ACTIVITY_LOG_DEFAULT_PARAMS)),
    component: ActivityLogPage,
    pendingComponent: () => (
        <div className="p-8 text-center text-slate-400">Memuat log aktivitas…</div>
    ),
});
