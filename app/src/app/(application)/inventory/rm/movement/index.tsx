import { createFileRoute } from "@tanstack/react-router";
import { rmMovementQueries } from "@/features/inventory/monitoring/rm/movement/movement.queries";
import { QueryRMMovementSchema } from "@/features/inventory/monitoring/rm/movement/movement.schema";
import { RMMovementList } from "@/features/inventory/monitoring/rm/movement/components";

export const Route = createFileRoute("/(application)/inventory/rm/movement/")({
    validateSearch: (s) => QueryRMMovementSchema.parse(s),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(rmMovementQueries.list(deps.search)),
    component: () => <RMMovementList />,
});
