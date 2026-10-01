import { Button } from "@/components/ui/button";
import { Download, Printer } from "lucide-react";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import type { QueryFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import type { useActionRecipeExport } from "../use.recipe";

export function RecipeExportActions({ query, actions, empty }: { query: QueryFGRecipeDTO; actions: ReturnType<typeof useActionRecipeExport>; empty: boolean }) {
    return <Can perm={PERMISSIONS.forecastRecipe.read}>
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:w-auto">
            <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto" disabled={empty || actions.pending} onClick={() => { void actions.download(query); }} title="Export CSV"><Download className="mr-2 size-4" aria-hidden />Export CSV</Button>
            <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto" disabled={empty || actions.pending} onClick={() => { void actions.printList(query); }} title="Cetak atau simpan PDF"><Printer className="mr-2 size-4" aria-hidden />Cetak PDF</Button>
        </div>
        {query.recipe_state === "without_recipe" && <p className="mt-2 text-xs text-muted-foreground sm:mt-0 w-full sm:w-auto">CSV ini daftar tindak lanjut FG, bukan template import resep.</p>}
    </Can>;
}
