import { useFormContext } from "react-hook-form";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { Checkbox } from "@/components/ui/checkbox";
import { SelectForm } from "@/components/ui/form/select";
import { RmPicker } from "@/features/inventory/rm/components/rm-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { switchRecipeMode } from "../builder.utils";
import type { FGBuilderFormValues } from "../builder.schema";

interface Props {
  index: number;
  onRemove: () => void;
}

export function RecipeItemRow({ index, onRemove }: Props) {
  const form = useFormContext<FGBuilderFormValues>();
  const { has } = usePermissions();

  const item = form.watch(`recipe.items.${index}`);
  const isExisting = item?.mode === "EXISTING";
  const options = [
    ...(has(PERMISSIONS.inventory.rmRead) ? [{ value: "EXISTING", label: "Material Tersedia" }] : []),
    ...(has(PERMISSIONS.inventory.rmWrite) ? [{ value: "NEW", label: "Buat Material Baru" }] : []),
  ];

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
          options={options}
          onValueChange={(mode) => {
            if (!item || (mode !== "NEW" && mode !== "EXISTING")) return;
            form.setValue(`recipe.items.${index}`, switchRecipeMode(item, mode), { shouldValidate: true });
            form.clearErrors(`recipe.items.${index}`);
          }}
        />
      </div>

      {isExisting ? (
        <div className="grid grid-cols-1 gap-2">
          <p className="text-xs font-bold text-muted-foreground">PILIH RM TERSESDIA</p>
          <Can perm={PERMISSIONS.inventory.rmRead}>
          <RmPicker
            value={item?.mode === "EXISTING" ? item.rm_slug : ""}
            onChange={(slug) => form.setValue(`recipe.items.${index}.rm_slug`, slug, { shouldValidate: true })}
            placeholder="Cari SKU / nama RM..."
          />
          </Can>
          {form.getFieldState(`recipe.items.${index}.rm_slug`, form.formState).error?.message && (
            <p role="alert" className="text-xs text-destructive">{form.getFieldState(`recipe.items.${index}.rm_slug`, form.formState).error?.message}</p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <InputForm
            required
            control={form.control}
            name={`recipe.items.${index}.rm.sku`}
            label="SKU"
            placeholder="Contoh: RM_BOTOL_01"
            error={form.getFieldState(`recipe.items.${index}.rm.sku`, form.formState).error}
          />
          <InputForm
            required
            control={form.control}
            name={`recipe.items.${index}.rm.name`}
            label="NAMA MATERIAL BARU"
            placeholder="Contoh: Botol Kaca 100ml"
          />
          <Can perm={PERMISSIONS.inventory.rmWrite}>
            <NewRMUnit index={index} />
          </Can>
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
            checked={item?.use_size_calc ?? false}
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


function NewRMUnit({ index }: { index: number }) {
  const form = useFormContext<FGBuilderFormValues>();
  const unitSelector = useUnitSelector({});
  return <SelectForm
    required
    control={form.control}
    name={`recipe.items.${index}.rm.unit`}
    label="UOM (SATUAN)"
    options={unitSelector.options.map((unit) => ({ value: unit.label, label: unit.label }))}
    error={form.getFieldState(`recipe.items.${index}.rm.unit`, form.formState).error}
  />;
}
