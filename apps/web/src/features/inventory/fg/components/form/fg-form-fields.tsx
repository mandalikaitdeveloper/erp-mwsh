import { formatProductSize } from "@/lib/utils/product-size";
import { useId, useState } from "react";
import { useFormContext } from "react-hook-form";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { Checkbox } from "@/components/ui/checkbox";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { GENDER, ITEM_STATUS } from "@erp/shared";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useFGCategorySelector } from "@/features/master/fg-category/use.fg-category-picker";
import type { RequestFGDTO } from "../../fg.schema";
import { FG_STATUS_LABEL } from "../../fg.labels";
import { FGFormSection } from "./fg-form-section";

export function FGProductFields({ skuReadOnly = false }: { skuReadOnly?: boolean }) {
    const form = useFormContext<RequestFGDTO>();
    const othersId = useId();
    const [unitSearch, setUnitSearch] = useState("");
    const [categorySearch, setCategorySearch] = useState("");
    const sizeSelector = useSizeSelector();
    const selectedSize = form.watch("size");
    const sizeOptions = selectedSize == null || sizeSelector.options.some((option) => option.value === String(selectedSize))
        ? sizeSelector.options
        : [...sizeSelector.options, { value: String(selectedSize), label: formatProductSize(selectedSize) }];
    const unitSelector = useUnitSelector({ take: 50, search: unitSearch || undefined });
    const categorySelector = useFGCategorySelector({ take: 50, search: categorySearch || undefined });
    return (
        <FGFormSection title="Informasi Produk" description="Identitas, klasifikasi, dan keterangan produk.">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                    <InputForm
                        required
                        control={form.control}
                        name="sku"
                        label="SKU"
                        placeholder="Contoh: FG_PERFUME_01"
                        readOnly={skuReadOnly}
                        error={form.formState.errors.sku}
                    />
                    <p className="text-xs leading-relaxed text-muted-foreground">
                        {skuReadOnly ? "SKU tidak dapat diubah." : "Gunakan underscore (_) sebagai pengganti spasi pada SKU."}
                    </p>
                </div>
                <InputForm
                    required
                    control={form.control}
                    name="name"
                    label="NAMA PRODUK"
                    placeholder="Nama produk lengkap"
                    error={form.formState.errors.name}
                />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <EnhancedCreatableCombobox
                    required
                    name="size"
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
                    name="gender"
                    label="GENDER"
                    options={GENDER.map((g) => ({ value: g, label: g }))}
                    error={form.formState.errors.gender}
                />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <EnhancedCreatableCombobox
                    name="category"
                    label="TIPE / KATEGORI"
                    placeholder="Pilih atau buat kategori"
                    options={categorySelector.options}
                    isLoading={categorySelector.isLoading}
                    isError={categorySelector.isError}
                    refetch={categorySelector.refetch}
                    onSearchChange={setCategorySearch}
                />
                <EnhancedCreatableCombobox
                    name="unit"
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
                name="status"
                label="STATUS"
                options={ITEM_STATUS.map((s) => ({ value: s, label: FG_STATUS_LABEL[s] }))}
                error={form.formState.errors.status}
            />
            <TextareaForm
                control={form.control}
                name="description"
                label="DESKRIPSI"
                placeholder="Keterangan tambahan..."
                error={form.formState.errors.description}
                className="min-h-20 resize-y"
            />
            <div className="flex items-center gap-3 rounded-md border border-border bg-muted/30 p-3">
                <Checkbox id={othersId} checked={form.watch("is_others")} onCheckedChange={(v) => form.setValue("is_others", v === true)} />
                <label htmlFor={othersId} className="text-xs font-bold text-muted-foreground cursor-pointer">Others</label>
            </div>
        </FGFormSection>
    );
}

export function FGPlanningFields({ canEdit = true }: { canEdit?: boolean }) {
    const form = useFormContext<RequestFGDTO>();
    if (!canEdit) return null;
    return (
        <Can allOf={[PERMISSIONS.inventory.fgWrite, PERMISSIONS.inventory.fgForecastWrite]}>
            <FGFormSection title="Parameter Perencanaan" description="Pengaturan kebutuhan dan cadangan stok produk.">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <InputForm
                        type="number"
                        step="0.01"
                        control={form.control}
                        name="z_value"
                        label="Z-VALUE"
                        placeholder="1.65"
                        error={form.formState.errors.z_value}
                    />
                    <InputForm
                        type="number"
                        control={form.control}
                        name="lead_time"
                        label="LEAD TIME (HARI)"
                        placeholder="30"
                        error={form.formState.errors.lead_time}
                    />
                    <InputForm
                        type="number"
                        step="0.01"
                        control={form.control}
                        name="distribution_percentage"
                        label="DISTRIBUSI (%)"
                        placeholder="0"
                        error={form.formState.errors.distribution_percentage}
                    />
                    <InputForm
                        type="number"
                        step="0.01"
                        control={form.control}
                        name="safety_percentage"
                        label="SAFETY (%)"
                        placeholder="0"
                        error={form.formState.errors.safety_percentage}
                    />
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">Lead time menggunakan satuan hari. Distribusi dan safety menggunakan persentase.</p>
            </FGFormSection>
        </Can>
    );
}
