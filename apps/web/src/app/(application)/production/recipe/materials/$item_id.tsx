import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { ComponentDetail } from "@/features/production/recipe/components/component-detail";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/production/recipe/materials/$item_id")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.production.recipeRead),
    component: ComponentDetailRoute,
});

function ComponentDetailRoute() {
    const { item_id } = Route.useParams();
    return <ComponentDetail itemId={item_id} />;
}
