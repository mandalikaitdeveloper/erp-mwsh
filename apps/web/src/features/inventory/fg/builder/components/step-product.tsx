import { formatProductSize } from "@/lib/utils/product-size";
import { FGFormSection } from "../../components/form/fg-form-section";
import { useFormContext } from "react-hook-form";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Checkbox } from "@/components/ui/checkbox";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { GENDER, ITEM_STATUS } from "@erp/shared";
import { FG_STATUS_LABEL } from "../../fg.labels";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useFGCategorySelector } from "@/features/master/fg-category/use.fg-category-picker";
import { useState } from "react";
import { toggleRecipe } from "../builder.utils";
import type { FGBuilderFormValues } from "../builder.schema";

export function StepProduct() {
  const form = useFormContext<FGBuilderFormValues>();

  const [categorySearch, setCategorySearch] = useState("");
  const categorySelector = useFGCategorySelector({ search: categorySearch });

  const [unitSearch, setUnitSearch] = useState("");
  const unitSelector = useUnitSelector({ search: unitSearch });

  const sizeSelector = useSizeSelector();
  const selectedSize = form.watch("fg.size");
  const sizeOptions = selectedSize == null || sizeSelector.options.some((option) => option.value === String(selectedSize))
    ? sizeSelector.options
    : [...sizeSelector.options, { value: String(selectedSize), label: formatProductSize(selectedSize) }];

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <FGFormSection title="Informasi Produk" description="Lengkapi identitas produk dan pilih data terkait yang ingin dibuat.">
        <InputForm
          required
          control={form.control}
          name="fg.sku"
          label="SKU"
          placeholder="Contoh: FG_PERFUME_01"
        />
        <InputForm
          required
          control={form.control}
          name="fg.name"
          label="NAMA PRODUK"
          placeholder="Nama produk lengkap"
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <EnhancedCreatableCombobox
            required
            name="fg.size"
            label="UKURAN (ML)"
            placeholder="Pilih atau buat ukuran"
            options={sizeOptions}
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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
          />
        </div>
        <SelectForm
          control={form.control}
          name="fg.status"
          label="STATUS"
          options={ITEM_STATUS.map((s) => ({ value: s, label: FG_STATUS_LABEL[s] }))}
        />
        <TextareaForm
          control={form.control}
          name="fg.description"
          label="DESKRIPSI"
          placeholder="Keterangan tambahan..."
          className="min-h-24 resize-y"
        />
      </FGFormSection>

      <div className="flex min-w-0 flex-col gap-4">
      <Can perm={PERMISSIONS.inventory.fgWrite}>
        <FGFormSection title="Parameter Perencanaan" description="Pengaturan kebutuhan dan cadangan stok produk.">
          <Can allOf={[PERMISSIONS.inventory.fgWrite, PERMISSIONS.inventory.fgForecastWrite]}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
          </Can>
          <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-3">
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
          </div>
        </FGFormSection>
      </Can>
      </div>
    </div>
  );
}
