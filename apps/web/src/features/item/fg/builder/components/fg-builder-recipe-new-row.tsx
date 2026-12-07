import { useState } from "react";
import { Controller, useWatch, type Control } from "react-hook-form";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { InputForm } from "@/components/ui/form/input";
import { StatusPill } from "@/components/ui/status-pill";
import { Switch } from "@/components/ui/switch";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import type { FgBuilderFormValues } from "../builder.schema";

interface FgBuilderRecipeNewRowProps {
  control: Control<FgBuilderFormValues>;
  index: number;
  onRemove: (index: number) => void;
}

/**
 * One new RM item of the step "Resep" (BR51, user Q-F2-8): the four fields of the RM item, then the line values.
 * The unit of the line is the typed Satuan, shown as text: a new item has no conversion, so there is nothing to select (AC113).
 * Kategori and Satuan take a new name, as in the RM form.
 */
export function FgBuilderRecipeNewRow({ control, index, onRemove }: FgBuilderRecipeNewRowProps) {
  const [categorySearch, setCategorySearch] = useState("");
  const categories = useItemCategories(categorySearch);
  const [unitSearch, setUnitSearch] = useState("");
  const units = useUnitSelector({ take: 100, search: unitSearch || undefined });
  const prefix = `recipe.items.${index}` as const;
  const sku = useWatch({ control, name: `${prefix}.new_item.sku`, exact: true });
  const unit = useWatch({ control, name: `${prefix}.new_item.unit`, exact: true });

  const categoryOptions = (categories.data ?? []).map((category) => ({ value: category.name, label: category.name }));
  const unitOptions = (units.data?.items ?? []).map((item) => ({ value: item.name, label: item.name }));

  return (
    <div className="flex flex-col gap-3 rounded-md border border-border bg-card p-3">
      <div className="flex items-center gap-2">
        <StatusPill className="border-success/25 bg-success/10 text-success">Baru</StatusPill>
        <span className="text-xs text-muted-foreground">Bahan baku baru. Supplier dan data lain diisi lewat form Bahan Baku.</span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <InputForm name={`${prefix}.new_item.sku`} control={control} label="SKU" aria-label="SKU bahan baru" required />
        <InputForm name={`${prefix}.new_item.name`} control={control} label="Nama" aria-label="Nama bahan baru" required />
        <EnhancedCreatableCombobox
          name={`${prefix}.new_item.category`}
          label="Kategori"
          placeholder="Pilih atau buat baru"
          options={categoryOptions}
          isLoading={categories.isLoading}
          isError={categories.isError}
          refetch={categories.refetch}
          onSearchChange={setCategorySearch}
          required
        />
        {/* A plain combobox: `ItemUnitField` clears the unit conversion of the FG item when its unit changes. */}
        <EnhancedCreatableCombobox
          name={`${prefix}.new_item.unit`}
          label="Satuan"
          placeholder="Pilih atau buat baru"
          options={unitOptions}
          isLoading={units.isLoading}
          isError={units.isError}
          refetch={units.refetch}
          onSearchChange={setUnitSearch}
          required
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex w-32 flex-col gap-1.5">
          <span className="text-xs font-semibold text-muted-foreground">Kuantitas</span>
          <InputForm
            name={`${prefix}.quantity`}
            control={control}
            numberAsString
            inputMode="decimal"
            aria-label="Kuantitas bahan"
            className="h-9 text-right text-xs tabular-nums"
          />
        </div>
        <div className="flex min-w-16 flex-col gap-1.5">
          <span className="text-xs font-semibold text-muted-foreground">Satuan</span>
          <span data-unit-text="" className="flex h-9 items-center text-xs text-muted-foreground">{unit ? unit : "—"}</span>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-muted-foreground">Size-Calc</span>
          <div className="flex h-9 items-center">
            <Controller
              control={control}
              name={`${prefix}.use_size_calc`}
              render={({ field }) => <Switch checked={field.value === true} onCheckedChange={field.onChange} aria-label="Size-Calc" />}
            />
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ml-auto size-8"
          aria-label={sku ? `Keluarkan Bahan ${sku}` : "Keluarkan Bahan baru"}
          onClick={() => onRemove(index)}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
