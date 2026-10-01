import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import type { QueryFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import type { useActionRecipeExport } from "../use.recipe";

export function RecipeExportActions({ query, actions, empty }: { query: QueryFGRecipeDTO; actions: ReturnType<typeof useActionRecipeExport>; empty: boolean }) {
    return <Can perm={PERMISSIONS.forecastRecipe.read}>
        <Button type="button" variant="outline" disabled={empty || actions.pending} onClick={() => { void actions.download(query); }}>Export CSV</Button>
        <Button type="button" variant="outline" disabled={empty || actions.pending} onClick={() => { void actions.printList(query); }}>Cetak / Simpan PDF</Button>
        {query.recipe_state === "without_recipe" && <p className="text-xs text-muted-foreground">CSV ini daftar tindak lanjut FG, bukan template import resep.</p>}
    </Can>;
}
