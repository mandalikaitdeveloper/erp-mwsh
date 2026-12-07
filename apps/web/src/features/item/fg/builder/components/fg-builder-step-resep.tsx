import { useFieldArray, useFormState, type Control } from "react-hook-form";
import { Plus } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextareaForm } from "@/components/ui/form/text.area";
import {
  NO_RECIPE_ITEM_ID, RecipeLinesHeader, RecipeSheetLine, type RecipeLineFieldNames, type RecipeLineLabel,
} from "@/features/production/recipe/components/recipe-sheet-lines";
import { PRODUCTION_RECIPE_DESCRIPTION_MAX_LENGTH, type ResponseProductionRecipeLookupItemDTO } from "@erp/shared/production/recipe/recipe.schema";
import type { FgBuilderFormValues } from "../builder.schema";
import { FgBuilderRecipeNewRow } from "./fg-builder-recipe-new-row";

export const RECIPE_LOCKED_MESSAGE = "Resep bisa diisi setelah status Active atau Discontinue";

/** The load of the stored recipe in an edit (N5). A create is always "ready". */
export type FgBuilderRecipeLoad = { status: "ready" | "loading" | "error"; onRetry: () => void };

export interface FgBuilderStepResepProps {
  control: Control<FgBuilderFormValues>;
  /** The FG item being edited; the component lookup leaves it out (BR6). Undefined on a create. */
  itemId: string | undefined;
  edit: boolean;
  /** BR55: the status chosen in Detail is New Launching. */
  locked: boolean;
  /** BR51: the editor holds `item:rm:write`; without it "Tambah Bahan Baru" is hidden (AC111). */
  canCreateRm: boolean;
  load: FgBuilderRecipeLoad;
  labelById: Record<string, RecipeLineLabel>;
  onPick: (item: ResponseProductionRecipeLookupItemDTO, index: number) => void;
  /** A refusal of the whole recipe, such as RECIPE_LOOP (AC115). */
  recipeAlert: string | null;
}

// The Builder names the four fields of a line under `recipe.items`; the recipe sheet names them under `items` (N6).
function recipeLineNames(index: number): RecipeLineFieldNames<FgBuilderFormValues> {
  return {
    component: `recipe.items.${index}.component_item_id`,
    quantity: `recipe.items.${index}.quantity`,
    unit: `recipe.items.${index}.unit_id`,
    sizeCalc: `recipe.items.${index}.use_size_calc`,
  };
}

/**
 * Step Resep (F2, BR27, BR49–BR55): the description and the lines of the recipe. The step is optional: Lanjut never needs a line.
 * An existing line is the row of the recipe sheet; a new RM item is one row "Baru" (user Q-F2-8).
 */
export function FgBuilderStepResep({
  control, itemId, edit, locked, canCreateRm, load, labelById, onPick, recipeAlert,
}: FgBuilderStepResepProps) {
  const lines = useFieldArray({ control, name: "recipe.items" });
  const { errors } = useFormState({ control, name: "recipe" });
  const itemsError = errors.recipe?.items?.root?.message ?? errors.recipe?.items?.message;
  const editable = !locked && load.status === "ready";
  const hasExistingLine = lines.fields.some((field) => !field.new_item);

  const addLine = () => lines.append({ component_item_id: "", quantity: "", unit_id: null, use_size_calc: false });
  const addNewItemLine = () => lines.append({
    component_item_id: "",
    new_item: { sku: "", name: "", category: "", unit: "" },
    quantity: "",
    unit_id: null,
    use_size_calc: false,
  });

  const rows = lines.fields.map((field, index) => (
    field.new_item
      ? <FgBuilderRecipeNewRow key={field.id} control={control} index={index} onRemove={lines.remove} />
      : (
        <RecipeSheetLine<FgBuilderFormValues>
          key={field.id}
          control={control}
          names={recipeLineNames(index)}
          index={index}
          recipeItemId={itemId ?? NO_RECIPE_ITEM_ID}
          labelById={labelById}
          readOnly={!editable}
          onPick={onPick}
          onRemove={lines.remove}
        />
      )
  ));

  return (
    <section aria-label="Resep" className="flex flex-col gap-4">
      {recipeAlert && (
        <Alert variant="destructive">
          <AlertDescription>{recipeAlert}</AlertDescription>
        </Alert>
      )}

      {locked && (
        <>
          <Alert>
            <AlertDescription>{RECIPE_LOCKED_MESSAGE}</AlertDescription>
          </Alert>
          {lines.fields.length > 0 && <div className="flex flex-col gap-2">{rows}</div>}
        </>
      )}

      {!locked && load.status === "loading" && (
        <p className="rounded-md border border-dashed border-border bg-card p-6 text-center text-xs text-muted-foreground">Memuat resep...</p>
      )}

      {!locked && load.status === "error" && (
        <Alert variant="destructive">
          <AlertTitle>Resep tidak dapat dimuat</AlertTitle>
          <AlertDescription>
            <Button type="button" variant="outline" size="sm" onClick={load.onRetry}>Muat Ulang</Button>
          </AlertDescription>
        </Alert>
      )}

      {editable && (
        <>
          {!edit && <p className="text-xs text-muted-foreground">Opsional. Kosongkan jika produk ini belum punya resep.</p>}
          <TextareaForm
            name="recipe.description"
            control={control}
            label="Keterangan"
            placeholder="Opsional — catatan singkat soal resep ini"
            error={errors.recipe?.description}
            maxLength={PRODUCTION_RECIPE_DESCRIPTION_MAX_LENGTH}
          />
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Bahan ({lines.fields.length})</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button type="button" variant="outline" size="sm" className="w-full bg-card font-bold sm:w-auto" onClick={addLine}>
                  <Plus aria-hidden="true" />
                  Tambah Bahan
                </Button>
                {canCreateRm && (
                  <Button type="button" variant="outline" size="sm" className="w-full bg-card font-bold sm:w-auto" onClick={addNewItemLine}>
                    <Plus aria-hidden="true" />
                    Tambah Bahan Baru
                  </Button>
                )}
              </div>
            </div>
            {lines.fields.length === 0 && (
              <div className="rounded-md border border-dashed border-border bg-card p-6 text-center">
                <p className="text-sm font-bold text-foreground">Belum ada bahan baku</p>
                <p className="mt-1 text-xs text-muted-foreground">Tambahkan bahan untuk membentuk resep.</p>
              </div>
            )}
            {lines.fields.length > 0 && (
              <div className="flex flex-col gap-2">
                {hasExistingLine && <RecipeLinesHeader />}
                {rows}
              </div>
            )}
            {itemsError && <p className="text-xs text-destructive">{itemsError}</p>}
          </div>
        </>
      )}
    </section>
  );
}
