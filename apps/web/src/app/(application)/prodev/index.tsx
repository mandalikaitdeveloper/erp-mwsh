import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { projectionQueries } from "@/features/prodev/projection.queries";
import { QueryProdevProjectionSchema } from "@erp/shared/prodev/projection.schema";
import { ProdevProjectionList } from "@/features/prodev/components/list";
import { ProjectionModal } from "@/features/prodev/components/projection-modal";

// validateSearch comes first: TypeScript infers `deps.search` from the options in source order.
export const Route = createFileRoute("/(application)/prodev/")({
    validateSearch: (search) => QueryProdevProjectionSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.query({ ...projectionQueries.list(deps.search), staleTime: "static" }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.prodev.read),
    pendingComponent: () => <TableSkeleton />,
    component: ProdevListPage,
});

function ProdevListPage() {
    const [createOpen, setCreateOpen] = useState(false);
    return (
        <>
            <ProdevProjectionList onCreate={() => setCreateOpen(true)} />
            <ProjectionModal open={createOpen} onOpenChange={setCreateOpen} />
        </>
    );
}
