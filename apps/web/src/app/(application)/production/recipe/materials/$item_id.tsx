import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/production/recipe/materials/$item_id")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.production.recipeRead),
});
