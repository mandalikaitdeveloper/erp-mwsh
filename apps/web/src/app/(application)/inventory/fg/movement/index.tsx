import { createFileRoute } from "@tanstack/react-router";
import { fgMovementQueries } from "@/features/inventory/monitoring/fg/movement/movement.queries";
import { QueryFGMovementSchema } from "@/features/inventory/monitoring/fg/movement/movement.schema";
import { FGMovementList } from "@/features/inventory/monitoring/fg/movement/components";

export const Route = createFileRoute("/(application)/inventory/fg/movement/")({
    validateSearch: (s) => QueryFGMovementSchema.parse(s),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(fgMovementQueries.list(deps.search)),
    component: () => <FGMovementList />,
});
