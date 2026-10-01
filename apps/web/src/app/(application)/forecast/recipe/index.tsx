import { createFileRoute } from "@tanstack/react-router";
import { RecipePageSearchSchema, recipeTableQuery } from "@/features/forecast/recipe/recipe-search.schema";
import { recipeQueries } from "@/features/forecast/recipe/recipe.queries";
import { RecipeList } from "@/features/forecast/recipe/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/recipe/")({
  validateSearch: (search) => RecipePageSearchSchema.parse(search),
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ context, deps }) => Promise.all([
    context.queryClient.ensureQueryData(recipeQueries.list(recipeTableQuery(deps.search, "recipes"))),
    context.queryClient.ensureQueryData(recipeQueries.list(recipeTableQuery(deps.search, "missing"))),
  ]),
  beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecastRecipe.read),
  component: RecipeList,
});
