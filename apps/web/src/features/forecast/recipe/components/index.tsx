import { useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { FileUp } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { RecipeTable } from "./recipe-table";
import { RecipeDialog } from "./recipe-dialog";
import { DeleteRecipeDialog } from "./delete-recipe-dialog";
import { useRecipeQuery, useRecipeTableState } from "../use.recipe";

export function RecipeList() {
    const navigate = useNavigate();
    const search = useSearch({ from: "/(application)/forecast/recipe/" });
    const recipes = useRecipeTableState("recipes");
    const missing = useRecipeTableState("missing");
    const activeTab = search.tab ?? "recipes";
    const recipeQuery = useRecipeQuery(recipes.queryParams);
    const missingQuery = useRecipeQuery(missing.queryParams);
    const [selected, setSelected] = useState<ResponseFGRecipeDTO | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<ResponseFGRecipeDTO | null>(null);

    return (
        <div className="flex min-w-0 w-full flex-col gap-5">
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div className="space-y-1">
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Resep (BOM)</h1>
                    <p className="text-sm font-medium text-muted-foreground">Kelola formula bahan baku per Finish Good untuk kebutuhan forecast dan produksi.</p>
                    {search.start_month && search.start_year && search.horizon && <p className="text-xs text-muted-foreground">Periode {search.start_month}/{search.start_year} · Horizon {search.horizon} bulan · Riwayat 4 bulan</p>}
                </div>
                <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
                    <Can perm={PERMISSIONS.forecastRecipe.write}>
                        <Button type="button" size="sm" className="w-full font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none md:w-auto" onClick={() => { void navigate({ to: "/forecast/recipe/import" }); }}>
                            <FileUp className="h-4 w-4 mr-2" aria-hidden />Import CSV
                        </Button>
                    </Can>
                </div>
            </div>

            <Tabs value={activeTab} onValueChange={value => { void navigate({ to: "/forecast/recipe", search: { ...search, tab: value as "recipes" | "missing" }, replace: true }); }} className="w-full">
                <TabsList className="mb-4">
                    <TabsTrigger value="recipes">Sudah Ada Resep</TabsTrigger>
                    <TabsTrigger value="missing">Belum Ada Resep</TabsTrigger>
                </TabsList>
                <TabsContent value="recipes" className="mt-0">
                    <RecipeTable scope="recipes" state={recipes} query={recipeQuery} onEdit={setSelected} onDelete={setDeleteTarget} />
                </TabsContent>
                <TabsContent value="missing" className="mt-0">
                    <RecipeTable scope="missing" state={missing} query={missingQuery} onEdit={setSelected} onDelete={setDeleteTarget} />
                </TabsContent>
            </Tabs>

            {selected && <RecipeDialog fgSlug={selected.fg_slug} fgName={selected.fg_name} open onOpenChange={open => { if (!open) setSelected(null); }} />}
            {deleteTarget && <DeleteRecipeDialog fgSlug={deleteTarget.fg_slug} fgName={deleteTarget.fg_name} open onOpenChange={open => { if (!open) setDeleteTarget(null); }} />}
        </div>
    );
}
