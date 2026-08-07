import { createFileRoute } from "@tanstack/react-router";
import { QueryFGRecipeSchema } from "@erp/shared/forecast/recipe/recipe.schema";
import { recipeQueries } from "@/features/forecast/recipe/recipe.queries";
import { RecipeList } from "@/features/forecast/recipe/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/recipe")({
    validateSearch: (search) => QueryFGRecipeSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(recipeQueries.list(deps.search)),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecastRecipe.read),
    component: RecipePage,
});

function RecipePage() {
    return <RecipeList />;
}
