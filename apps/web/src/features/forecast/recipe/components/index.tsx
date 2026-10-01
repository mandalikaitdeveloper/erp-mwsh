import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { RecipeTable } from "./recipe-table";
import { RecipeDialog } from "./recipe-dialog";
import { DeleteRecipeDialog } from "./delete-recipe-dialog";
import { useRecipeQuery, useRecipeTableState } from "../use.recipe";

export function RecipeList() {
    const navigate = useNavigate();
    const recipes = useRecipeTableState("recipes");
    const missing = useRecipeTableState("missing");
    const recipeQuery = useRecipeQuery(recipes.queryParams);
    const missingQuery = useRecipeQuery(missing.queryParams);
    const [selected, setSelected] = useState<ResponseFGRecipeDTO | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<ResponseFGRecipeDTO | null>(null);
    return <div className="flex w-full flex-col gap-5">
        <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Resep (BOM)</h1>
            <p className="text-sm text-muted-foreground">Kelola formula bahan baku per Finish Good untuk kebutuhan forecast dan produksi.</p>
            <p className="text-sm text-muted-foreground">FG yang tersedia, termasuk FG Others</p>
            <Can perm={PERMISSIONS.forecastRecipe.write}><Button type="button" onClick={() => { void navigate({ to: "/forecast/recipe/import" }); }}>Import CSV</Button></Can>
        </div>
        <RecipeTable scope="recipes" state={recipes} query={recipeQuery} onEdit={setSelected} onDelete={setDeleteTarget} />
        <RecipeTable scope="missing" state={missing} query={missingQuery} onEdit={setSelected} onDelete={setDeleteTarget} />
        {selected && <RecipeDialog fgSlug={selected.fg_slug} fgName={selected.fg_name} open onOpenChange={open => { if (!open) setSelected(null); }} />}
        {deleteTarget && <DeleteRecipeDialog fgSlug={deleteTarget.fg_slug} fgName={deleteTarget.fg_name} open onOpenChange={open => { if (!open) setDeleteTarget(null); }} />}
    </div>;
}
