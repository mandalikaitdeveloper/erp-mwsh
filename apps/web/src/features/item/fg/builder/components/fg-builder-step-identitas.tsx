import { useState } from "react";
import type { Control } from "react-hook-form";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { InputForm } from "@/components/ui/form/input";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { ItemUnitConversionField, ItemUnitField } from "@/features/item/components/item-unit-conversion-field";
import type { FgBuilderFormValues } from "../builder.schema";

interface FgBuilderStepIdentitasProps {
  control: Control<FgBuilderFormValues>;
  /** The saved SKU of the item being edited. An edit never changes the SKU (BR20, AC22), so it shows as text. */
  savedSku: string | undefined;
}

/** Step Identitas: SKU, Nama, Kategori and Satuan. Kategori and Satuan take a new name (BR21). */
export function FgBuilderStepIdentitas({ control, savedSku }: FgBuilderStepIdentitasProps) {
  const [categorySearch, setCategorySearch] = useState("");
  const categories = useItemCategories(categorySearch);
  const [unitSearch, setUnitSearch] = useState("");
  const units = useUnitSelector({ take: 100, search: unitSearch || undefined });

  const categoryOptions = (categories.data ?? []).map((category) => ({ value: category.name, label: category.name }));
  const unitOptions = (units.data?.items ?? []).map((unit) => ({ value: unit.name, label: unit.name }));

  return (
    <section aria-label="Identitas" className="grid grid-cols-1 gap-4">
      {savedSku === undefined ? (
        <InputForm name="sku" control={control} label="SKU" required />
      ) : (
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-medium text-foreground">SKU</span>
          <span className="break-words text-sm text-foreground">{savedSku}</span>
        </div>
      )}
      <InputForm name="name" control={control} label="Nama" required />
      <EnhancedCreatableCombobox
        name="category"
        label="Kategori"
        placeholder="Pilih atau buat baru"
        options={categoryOptions}
        isLoading={categories.isLoading}
        isError={categories.isError}
        refetch={categories.refetch}
        onSearchChange={setCategorySearch}
        required
      />
      <ItemUnitField
        name="unit"
        label="Satuan"
        placeholder="Pilih atau buat baru"
        options={unitOptions}
        isLoading={units.isLoading}
        isError={units.isError}
        refetch={units.refetch}
        onSearchChange={setUnitSearch}
        required
      />
      <ItemUnitConversionField />
    </section>
  );
}
