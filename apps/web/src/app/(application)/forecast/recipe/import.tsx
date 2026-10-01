import { createFileRoute } from "@tanstack/react-router";
import { RecipeImportWizard } from "@/features/forecast/recipe/import/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/recipe/import")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecastRecipe.write),
    component: RecipeImportWizard,
});
