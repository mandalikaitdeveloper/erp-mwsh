import { useFormContext } from "react-hook-form";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Checkbox } from "@/components/ui/checkbox";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { GENDER, FG_STATUS } from "@erp/shared";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useFGCategorySelector } from "@/features/master/fg-category/use.fg-category-picker";
import { useState } from "react";
import { toggleRecipe, togglePairing } from "../builder.utils";
import type { FGBuilderFormValues } from "../builder.schema";

export function StepProduct() {
  const form = useFormContext<FGBuilderFormValues>();

  const [categorySearch, setCategorySearch] = useState("");
  const categorySelector = useFGCategorySelector({ search: categorySearch });

  const [unitSearch, setUnitSearch] = useState("");
  const unitSelector = useUnitSelector({ search: unitSearch });

  const sizeSelector = useSizeSelector();

  const createPairedRM = form.watch("create_paired_rm");

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
      <div className="space-y-4">
        <InputForm
          required
          control={form.control}
          name="fg.code"
          label="KODE PRODUK"
          placeholder="Contoh: FG_PERFUME_01"
        />
        <InputForm
          required
          control={form.control}
          name="fg.name"
          label="NAMA PRODUK"
          placeholder="Nama produk lengkap"
        />
        <div className="grid grid-cols-2 gap-3">
          <EnhancedCreatableCombobox
            required
            name="fg.size"
            label="UKURAN (ML)"
            placeholder="Pilih atau buat ukuran"
            options={sizeSelector.options}
            isLoading={sizeSelector.isLoading}
            isError={sizeSelector.isError}
            refetch={sizeSelector.refetch}
            valueParser={Number}
          />
          <SelectForm
            control={form.control}
            name="fg.gender"
            label="GENDER"
            options={GENDER.map((g) => ({ value: g, label: g }))}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <EnhancedCreatableCombobox
            name="fg.category"
            label="TIPE / KATEGORI"
            placeholder="Pilih atau buat kategori"
            options={categorySelector.options}
            isLoading={categorySelector.isLoading}
            isError={categorySelector.isError}
            refetch={categorySelector.refetch}
            onSearchChange={setCategorySearch}
          />
          <EnhancedCreatableCombobox
            name="fg.unit"
            label="UOM (SATUAN)"
            placeholder="Pilih atau buat satuan"
            options={unitSelector.options}
            isLoading={unitSelector.isLoading}
            isError={unitSelector.isError}
            refetch={unitSelector.refetch}
            onSearchChange={setUnitSearch}
            required={createPairedRM}
          />
        </div>
        <SelectForm
          control={form.control}
          name="fg.status"
          label="STATUS"
          options={FG_STATUS.map((s) => ({ value: s, label: s }))}
        />
        <TextareaForm
          control={form.control}
          name="fg.description"
          label="DESKRIPSI"
          placeholder="Keterangan tambahan..."
          className="h-[96px]"
        />

        <div className="flex flex-col gap-3 pt-2">
          <div className="flex items-center gap-2">
            <Checkbox id="fg-create-others" checked={form.watch("fg.is_others")} onCheckedChange={(v) => form.setValue("fg.is_others", v === true)} />
            <label htmlFor="fg-create-others" className="text-sm font-medium cursor-pointer">Others</label>
          </div>
          <Can perm={PERMISSIONS.forecastRecipe.write}>
          <div className="flex items-center gap-2">
            <Checkbox id="fg-has-recipe" checked={form.watch("has_recipe")} onCheckedChange={(v) => {
              const next = toggleRecipe(form.getValues(), v === true);
              form.setValue("has_recipe", next.has_recipe);
              form.setValue("recipe", next.recipe);
              form.clearErrors("recipe");
            }} />
            <label htmlFor="fg-has-recipe" className="text-sm font-medium cursor-pointer">Punya resep</label>
          </div>
          </Can>
          <Can allOf={[PERMISSIONS.inventory.rmWrite, PERMISSIONS.forecastRecipe.write]}>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <Checkbox id="fg-create-paired" checked={createPairedRM} onCheckedChange={(v) => {
                const next = togglePairing(form.getValues(), v === true);
                form.setValue("create_paired_rm", next.create_paired_rm);
                form.setValue("paired_rm_quantity", next.paired_rm_quantity);
                form.setValue("paired_rm_suppliers", next.paired_rm_suppliers);
                form.setValue("recipe", next.recipe);
                form.clearErrors(["paired_rm_quantity", "paired_rm_suppliers", "recipe"]);
              }} />
              <label htmlFor="fg-create-paired" className="text-sm font-medium cursor-pointer">Buat RM pasangan</label>
            </div>
            {createPairedRM && (
              <p className="text-xs text-muted-foreground ml-6">
                RM pasangan "{form.watch("fg.name") || "«nama FG»"}" akan dibuat otomatis beserta resep 1:1 (qty default 1, dapat diubah di Step 2). Kode produk dipakai sebagai barcode RM.
              </p>
            )}
          </div>
          </Can>
        </div>
      </div>

      <Can perm={PERMISSIONS.inventory.fgWrite}>
        <div className="space-y-4">
          <p className="uppercase text-[10px] font-extrabold text-muted-foreground">
            Parameter Perencanaan
          </p>
          <div className="grid grid-cols-2 gap-3">
            <InputForm
              type="number"
              step="0.01"
              control={form.control}
              name="fg.z_value"
              label="Z-VALUE"
              placeholder="1.65"
            />
            <InputForm
              type="number"
              control={form.control}
              name="fg.lead_time"
              label="LEAD TIME (HARI)"
              placeholder="30"
            />
            <InputForm
              type="number"
              step="0.01"
              control={form.control}
              name="fg.distribution_percentage"
              label="DISTRIBUSI (%)"
              placeholder="0"
            />
            <InputForm
              type="number"
              step="0.01"
              control={form.control}
              name="fg.safety_percentage"
              label="SAFETY (%)"
              placeholder="0"
            />
          </div>
        </div>
      </Can>
    </div>
  );
}
