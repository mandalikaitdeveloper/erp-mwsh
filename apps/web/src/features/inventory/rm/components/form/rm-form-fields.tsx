import { useState, type ReactNode } from "react";
import { useFormContext } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { DEFAULT_RM_Z_VALUE } from "@erp/shared/inventory/rm/rm.schema";
import { optionalNumber, type RMFormValues } from "@/features/inventory/rm/rm.schema";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useRMCategorySelector } from "@/features/master/rm-category/use.rm-category";
import { RMSupplierTable } from "../rm-supplier-table";
import type { SupplierOption } from "@/features/suppliers/components/supplier-picker";
import { Can } from "@/components/auth/can";
import { useRmIssuanceEnabled } from "@/features/auth/use.auth";
import { PERMISSIONS } from "@/shared/permissions";

export function RMFormFields({ idPrefix, fallbackSuppliers, canEditForecast = true }: { idPrefix: string; fallbackSuppliers?: readonly SupplierOption[]; canEditForecast?: boolean }) {
    const form = useFormContext<RMFormValues>();
    const rmIssuanceEnabled = useRmIssuanceEnabled();
    const [unitSearch, setUnitSearch] = useState("");
    const [categorySearch, setCategorySearch] = useState("");
    const unitSelector = useUnitSelector({ take: 50, search: unitSearch || undefined });
    const categorySelector = useRMCategorySelector({ take: 50, search: categorySearch || undefined });
    return (
        <>
            <section className="rounded-md border border-border p-4 space-y-4" aria-labelledby={`${idPrefix}-identity`}>
                <div><h3 id={`${idPrefix}-identity`} className="text-sm font-bold text-foreground">Identitas material</h3><p className="text-xs text-muted-foreground">Nama, kode, satuan, dan kategori bahan baku.</p></div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field id={`${idPrefix}-name`} label="Nama Material" error={form.formState.errors.name?.message}>
                        <Input id={`${idPrefix}-name`} {...form.register("name")} placeholder="Fragrance Oil Rose" />
                    </Field>
                    <Field id={`${idPrefix}-barcode`} label="Barcode (opsional)">
                        <Input id={`${idPrefix}-barcode`} {...form.register("barcode")} placeholder="RM-0001" />
                    </Field>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <EnhancedCreatableCombobox
                        required
                        name="unit"
                        label="Unit (UOM)"
                        placeholder="Pilih atau buat satuan"
                        options={unitSelector.options}
                        isLoading={unitSelector.isLoading}
                        isError={unitSelector.isError}
                        refetch={unitSelector.refetch}
                        onSearchChange={setUnitSearch}
                    />
                    <EnhancedCreatableCombobox
                        name="raw_mat_category"
                        label="Kategori (opsional)"
                        placeholder="Pilih atau buat kategori"
                        options={categorySelector.options}
                        isLoading={categorySelector.isLoading}
                        isError={categorySelector.isError}
                        refetch={categorySelector.refetch}
                        onSearchChange={setCategorySearch}
                    />
                </div>
                </section>
                <RMSupplierTable fallbackSuppliers={fallbackSuppliers} />
                <section className="rounded-md border border-border p-4 space-y-4" aria-labelledby={`${idPrefix}-settings`}>
                    <div><h3 id={`${idPrefix}-settings`} className="text-sm font-bold text-foreground">Pengaturan</h3><p className="text-xs text-muted-foreground">Stok minimum dan pengaturan forecast bahan baku.</p></div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field id={`${idPrefix}-min-stock`} label="Min Stock">
                        <Input id={`${idPrefix}-min-stock`} type="number" step="0.01" {...form.register("min_stock", { setValueAs: optionalNumber })} />
                    </Field>
                {canEditForecast && <Can allOf={[PERMISSIONS.inventory.rmWrite, PERMISSIONS.inventory.rmForecastWrite]}><Field id={`${idPrefix}-z-value`} label="Z-Value (Forecast Safety Stock)" error={form.formState.errors.z_value?.message}>
                    <Input
                        id={`${idPrefix}-z-value`}
                        type="number"
                        step="0.01"
                        min={0}
                        max={99.99}
                        placeholder="Default 1.65"
                        {...form.register("z_value", { setValueAs: (value) => value === "" ? DEFAULT_RM_Z_VALUE : Number(value) })}
                    />
                </Field></Can>}
                </div>
                {/* BR14: with FG Forecast active the checkbox is hidden; the form value stays as loaded and is sent unchanged. */}
                {rmIssuanceEnabled && (
                    <div className="flex items-start gap-2 rounded-md bg-muted/50 p-3">
                        <Checkbox id={`${idPrefix}-others`} checked={form.watch("is_others")} onCheckedChange={(v) => form.setValue("is_others", v === true)} />
                        <div className="space-y-1">
                            <label htmlFor={`${idPrefix}-others`} className="text-xs font-bold text-muted-foreground cursor-pointer">Others — tanpa resep; pemakaian dari RM Issuance</label>
                            {form.formState.errors.is_others?.message && <p className="text-xs text-destructive">{form.formState.errors.is_others.message}</p>}
                        </div>
                    </div>
                )}
            </section>
        </>
    );
}

function Field({
    id,
    label,
    error,
    children,
}: {
    id: string;
    label: string;
    error?: string;
    children: ReactNode;
}) {
    return (
        <div className="flex flex-col gap-1.5">
            <Label htmlFor={id} className="text-[10px] font-extrabold uppercase text-muted-foreground">
                {label}
            </Label>
            {children}
            {error && <span className="text-xs text-destructive">{error}</span>}
        </div>
    );
}
