import { createFileRoute, redirect } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { RecipePageSearchSchema, recipePeriod } from "@/features/production/recipe/recipe-search";
import { RecipeList } from "@/features/production/recipe/components";
import { requirePermission } from "@/features/auth/require-permission";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/production/recipe/")({
    validateSearch: (search) => parseListSearch(RecipePageSearchSchema, search),
    beforeLoad: ({ context, search }) => {
        requirePermission(context.store, PERMISSIONS.production.recipeRead);
        const period = recipePeriod(search, new Date());
        if (search.start_month !== period.start_month || search.start_year !== period.start_year || search.horizon !== period.horizon) {
            throw redirect({ to: "/production/recipe", search: { ...search, ...period }, replace: true });
        }
    },
    pendingComponent: TableSkeleton,
    component: RecipeList,
});
