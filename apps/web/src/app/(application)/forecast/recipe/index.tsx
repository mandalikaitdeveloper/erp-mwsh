import { createFileRoute, redirect } from "@tanstack/react-router";
import { RecipePageSearchSchema, recipeTableQuery, resolveRecipePeriod } from "@/features/forecast/recipe/recipe-search";
import { recipeQueries } from "@/features/forecast/recipe/recipe.queries";
import { RecipeList } from "@/features/forecast/recipe/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { startQuery } from "@/lib/loader-prefetch";

export const Route = createFileRoute("/(application)/forecast/recipe/")({
  validateSearch: (search) => RecipePageSearchSchema.parse(search),
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ context, deps }) => {
    startQuery(context.queryClient, recipeQueries.list(recipeTableQuery(deps.search, "recipes")));
    startQuery(context.queryClient, recipeQueries.list(recipeTableQuery(deps.search, "missing")));
  },
  beforeLoad: ({ context, search }) => {
    requirePermission(context.store, PERMISSIONS.forecastRecipe.read);
    const period = resolveRecipePeriod(search, new Date());
    if (search.start_month === undefined || search.start_year === undefined || search.horizon === undefined || search.horizon !== period.horizon) {
      throw redirect({ to: "/forecast/recipe", search: { ...search, ...period }, replace: true });
    }
  },
  component: RecipeList,
});
