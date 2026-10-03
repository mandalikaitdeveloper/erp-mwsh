import { useFormContext, useFieldArray } from "react-hook-form";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { usePermissions } from "@/features/auth/use.permissions";
import { RecipeItemRow } from "./recipe-item-row";
import type { FGBuilderFormValues } from "../builder.schema";

export function StepRecipe() {
  const form = useFormContext<FGBuilderFormValues>();
  const { has } = usePermissions();

  const createPairedRM = form.watch("create_paired_rm");

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "recipe.items",
  });
  const itemsError = form.formState.errors.recipe?.items;
  const itemsErrorMessage = itemsError?.message ?? itemsError?.root?.message;

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      {createPairedRM && (
        <div className="space-y-2 p-4 bg-muted/30 border border-border rounded-md">
          <p className="text-sm font-semibold">RM Pasangan</p>
          <p className="text-xs text-muted-foreground mb-2">
            Kuantitas (dalam satuan {form.watch("fg.unit") || "UOM FG"}) dari bahan baku pasangan per 1 produk. Default 1.
          </p>
          <div className="max-w-xs">
            <InputForm
              type="number"
              step="0.000001"
              control={form.control}
              name="paired_rm_quantity"
              label="Kuantitas Pasangan"
              placeholder="1"
            />
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-sm font-bold">Bahan Baku Lainnya</h3>
          <Can perm={PERMISSIONS.forecastRecipe.write}>
          <Can anyOf={[PERMISSIONS.inventory.rmRead, PERMISSIONS.inventory.rmWrite]}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => append(has(PERMISSIONS.inventory.rmRead)
              ? { mode: "EXISTING", rm_slug: "", quantity: 1, use_size_calc: false }
              : { mode: "NEW", rm: { name: "", unit: "", is_others: false }, quantity: 1, use_size_calc: false })}
          >
            <Plus className="mr-2 h-4 w-4" />
            Tambah Bahan
          </Button>
          </Can>
          </Can>
        </div>

        {itemsErrorMessage && <p role="alert" className="text-xs text-destructive">{itemsErrorMessage}</p>}
        {fields.length === 0 && !createPairedRM ? (
          <div className="p-8 text-center text-sm text-muted-foreground border border-dashed border-border rounded-md">
            Belum ada bahan baku. Klik tombol tambah di atas.
          </div>
        ) : (
          <div className="space-y-3">
            {fields.map((field, index) => (
              <RecipeItemRow key={field.id} index={index} onRemove={() => remove(index)} />
            ))}
          </div>
        )}
      </div>

      <div className="pt-4">
        <TextareaForm
          control={form.control}
          name="recipe.description"
          label="CATATAN RESEP (OPSIONAL)"
          placeholder="Cara pembuatan..."
        />
      </div>
    </div>
  );
}
