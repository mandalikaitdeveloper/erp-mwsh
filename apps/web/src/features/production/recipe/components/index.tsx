import { useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { FileUp } from "lucide-react";
import { Can } from "@/components/auth/can";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PERMISSIONS } from "@/shared/permissions";
import { formatNumber } from "@/lib/utils";
import type { ResponseProductionRecipeListItemDTO } from "@erp/shared/production/recipe/recipe.schema";
import { RecipePageSearchSchema, recipePeriod } from "../recipe-search";
import { useRecipeList, useRecipeTableState } from "../use.recipe";
import { DeleteRecipeDialog } from "./delete-recipe-dialog";
import { RecipeSheet, type RecipeSheetTarget } from "./recipe-sheet";
import { RecipeTable } from "./recipe-table";

/** The list of the recipe (BOM) screen: header, the two tabs, and both tables (ui.md, List). Both lists load at entry. */
export function RecipeList() {
  usePageTitle("Resep (BOM)");
  const navigate = useNavigate();
  const search = RecipePageSearchSchema.parse(useSearch({ strict: false }));
  const period = recipePeriod(search, new Date());
  const recipesState = useRecipeTableState("recipes");
  const missingState = useRecipeTableState("missing");
  const recipesList = useRecipeList(recipesState.query);
  const missingList = useRecipeList(missingState.query);
  // The row actions open the sheet and the delete confirm (ui.md, List, row actions).
  const [editTarget, setEditTarget] = useState<RecipeSheetTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ResponseProductionRecipeListItemDTO | null>(null);
  const onEdit = (row: ResponseProductionRecipeListItemDTO) => setEditTarget(row);
  const onDelete = (row: ResponseProductionRecipeListItemDTO) => setDeleteTarget(row);

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Resep (BOM)</h1>
          <p className="text-xs text-muted-foreground">
            {`Periode ${period.start_month}/${period.start_year} · Horizon ${period.horizon} bulan · Riwayat 4 bulan`}
          </p>
        </div>
        <Can perm={PERMISSIONS.production.recipeWrite}>
          <Button type="button" size="sm" onClick={() => void navigate({ to: "/production/recipe/import" })}>
            <FileUp aria-hidden="true" />
            Import CSV
          </Button>
        </Can>
      </header>

      <Tabs
        value={search.tab}
        onValueChange={(value) => recipesState.setTab(value === "missing" ? "missing" : "recipes")}
        className="w-full"
      >
        <TabsList>
          <TabsTrigger value="recipes">
            {recipesList.isLoading ? "Sudah Ada Resep" : `Sudah Ada Resep (${formatNumber(recipesList.total)})`}
          </TabsTrigger>
          <TabsTrigger value="missing">
            {missingList.isLoading ? "Belum Ada Resep" : `Belum Ada Resep (${formatNumber(missingList.total)})`}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="recipes" className="mt-0">
          <RecipeTable scope="recipes" state={recipesState} list={recipesList} horizon={period.horizon} onEdit={onEdit} onDelete={onDelete} />
        </TabsContent>
        <TabsContent value="missing" className="mt-0">
          <RecipeTable scope="missing" state={missingState} list={missingList} horizon={period.horizon} onEdit={onEdit} onDelete={onDelete} />
        </TabsContent>
      </Tabs>

      <RecipeSheet target={editTarget} open={editTarget !== null} onOpenChange={(open) => { if (!open) setEditTarget(null); }} />
      {deleteTarget && (
        <DeleteRecipeDialog item={deleteTarget} open onOpenChange={(open) => { if (!open) setDeleteTarget(null); }} />
      )}
    </div>
  );
}
