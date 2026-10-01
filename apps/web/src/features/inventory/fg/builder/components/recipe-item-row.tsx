import { useFormContext } from "react-hook-form";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { Checkbox } from "@/components/ui/checkbox";
import { SelectForm } from "@/components/ui/form/select";
import { RmPicker } from "@/features/inventory/rm/components/rm-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useState } from "react";
import type { FGBuilderFormValues } from "../builder.schema";

interface Props {
  index: number;
  onRemove: () => void;
}

export function RecipeItemRow({ index, onRemove }: Props) {
  const form = useFormContext<FGBuilderFormValues>();
  const [unitSearch] = useState("");
  const unitSelector = useUnitSelector({ search: unitSearch });

  const mode = form.watch(`recipe.items.${index}.mode`);
  const isExisting = mode === "EXISTING";

  return (
    <div className="flex flex-col gap-3 p-4 bg-card border border-border rounded-lg relative">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="absolute top-2 right-2 h-6 w-6 text-muted-foreground hover:text-destructive"
        onClick={onRemove}
      >
        <Trash2 className="h-4 w-4" />
      </Button>

      <div className="w-[200px]">
        <SelectForm
          control={form.control}
          name={`recipe.items.${index}.mode`}
          label="TIPE BAHAN"
          options={[
            { value: "EXISTING", label: "Material Tersedia" },
            { value: "NEW", label: "Buat Material Baru" },
          ]}
        />
      </div>

      {isExisting ? (
        <div className="grid grid-cols-1 gap-2">
          <p className="text-xs font-bold text-muted-foreground">PILIH RM TERSESDIA</p>
          <RmPicker
            value={form.watch(`recipe.items.${index}.rm_slug`) as string || ""}
            onChange={(slug) => form.setValue(`recipe.items.${index}.rm_slug`, slug, { shouldValidate: true })}
            placeholder="Cari barcode / nama RM..."
          />
          {(form.formState.errors.recipe?.items?.[index] as { rm_slug?: { message?: string }, rm?: { unit?: { message?: string } } })?.rm_slug && (
            <p className="text-[10px] text-destructive">
              {(form.formState.errors.recipe?.items?.[index] as { rm_slug?: { message?: string }, rm?: { unit?: { message?: string } } }).rm_slug?.message}
            </p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <InputForm
            required
            control={form.control}
            name={`recipe.items.${index}.rm.name`}
            label="NAMA MATERIAL BARU"
            placeholder="Contoh: Botol Kaca 100ml"
          />
          <div className="space-y-1">
            <p className="text-xs font-bold text-muted-foreground">UOM (SATUAN) *</p>
            <div className="border rounded-md border-input">
              <select
                className="w-full bg-transparent p-2 text-sm focus:outline-none"
                value={(form.watch(`recipe.items.${index}.rm.unit`) as string) || ""}
                onChange={(e) => form.setValue(`recipe.items.${index}.rm.unit`, e.target.value, { shouldValidate: true })}
              >
                <option value="" disabled>Pilih satuan</option>
                {unitSelector.options.map(u => (
                  <option key={u.value} value={u.label}>{u.label}</option>
                ))}
              </select>
            </div>
            {(form.formState.errors.recipe?.items?.[index] as { rm_slug?: { message?: string }, rm?: { unit?: { message?: string } } })?.rm?.unit && (
              <p className="text-[10px] text-destructive">
                {(form.formState.errors.recipe?.items?.[index] as { rm_slug?: { message?: string }, rm?: { unit?: { message?: string } } }).rm?.unit?.message}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 mt-2 border-t border-border pt-3">
        <InputForm
          required
          type="number"
          step="0.000001"
          control={form.control}
          name={`recipe.items.${index}.quantity`}
          label="KUANTITAS"
          placeholder="0"
        />
        <div className="flex items-center gap-2 pt-6">
          <Checkbox
            id={`use-size-calc-${index}`}
            checked={form.watch(`recipe.items.${index}.use_size_calc`) as boolean}
            onCheckedChange={(v) => form.setValue(`recipe.items.${index}.use_size_calc`, v === true)}
          />
          <label htmlFor={`use-size-calc-${index}`} className="text-xs font-medium cursor-pointer">
            Kalkulasi x Ukuran FG
          </label>
        </div>
      </div>
    </div>
  );
}
