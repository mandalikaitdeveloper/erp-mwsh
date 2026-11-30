import { createFileRoute } from "@tanstack/react-router";
import { RecipeImportPage } from "@/features/production/recipe/import/components/recipe-import-page";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/production/recipe/import")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.production.recipeWrite),
    component: RecipeImportPage,
});
