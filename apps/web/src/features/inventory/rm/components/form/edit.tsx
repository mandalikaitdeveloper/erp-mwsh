import { useEffect, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DialogFooter } from "@/components/ui/dialog";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { errorAtom } from "@/shared/store";
import { handleApiFormError } from "@/lib/utils/error";
import type { ApiClientError } from "@/lib/api";
import { DEFAULT_RM_Z_VALUE, RequestRMSchema, type RequestRMDTO } from "@erp/shared/inventory/rm/rm.schema";
import { useFormInventoryRM, useInventoryRM } from "../../use.rm";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useRMCategorySelector } from "@/features/master/rm-category/use.rm-category";
import { RMSupplierTable } from "../rm-supplier-table";
import { Checkbox } from "@/components/ui/checkbox";

export function EditRMBody({
    slug,
    onSuccess,
    onCancel,
}: {
    slug: string;
    onSuccess?: () => void;
    onCancel?: () => void;
}) {
    const { rm } = useInventoryRM(undefined, slug);
    const { update } = useFormInventoryRM();
    const setError = useSetAtom(errorAtom);
    const [unitSearch, setUnitSearch] = useState("");
    const [categorySearch, setCategorySearch] = useState("");
    const unitSelector = useUnitSelector({ take: 50, search: unitSearch || undefined });
    const categorySelector = useRMCategorySelector({ take: 50, search: categorySearch || undefined });

    const form = useForm<RequestRMDTO>({
        resolver: zodResolver(RequestRMSchema) as never,
        defaultValues: {
            name: "",
            barcode: null,
            min_stock: null,
            unit: "",
            raw_mat_category: "",
            suppliers: [],
            is_others: false,
            z_value: DEFAULT_RM_Z_VALUE,
        },
    });

    useEffect(() => {
        if (rm) {
            form.reset({
                name: rm.name,
                barcode: rm.barcode,
                min_stock: rm.min_stock ?? null,
                unit: rm.unit ?? "",
                raw_mat_category: rm.raw_mat_category?.name ?? "",
                suppliers: rm.suppliers.map((s) => ({
                    supplier_slug: s.supplier_slug,
                    unit_price: s.unit_price,
                    min_buy: s.min_buy ?? null,
                    lead_time: s.lead_time ?? null,
                    is_preferred: s.is_preferred,
                })),
                is_others: rm.is_others ?? false,
                z_value: rm.z_value ?? DEFAULT_RM_Z_VALUE,
            });
        }
    }, [rm, form]);

    const onSubmit = async (body: RequestRMDTO) => {
        try {
            await update.mutateAsync({ slug, body });
            onSuccess?.();
        } catch (e) {
            if (!handleApiFormError(e, form.setError)) {
                setError({ message: (e as ApiClientError).message || "Gagal memperbarui RM" });
            }
        }
    };

    return (
        <FormProvider {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Nama Material" error={form.formState.errors.name?.message}>
                        <Input {...form.register("name")} />
                    </Field>
                    <Field label="Barcode">
                        <Input {...form.register("barcode")} />
                    </Field>
                </div>
                <div className="grid grid-cols-3 gap-3">
                    <Field label="Min Stock">
                        <Input type="number" step="0.01" {...form.register("min_stock", { setValueAs: (value) => value === "" ? null : Number(value) })} />
                    </Field>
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
                <RMSupplierTable />
                <Field label="Z-Value (Forecast Safety Stock)" error={form.formState.errors.z_value?.message}>
                    <Input
                        id="rm-edit-z-value"
                        type="number"
                        step="0.01"
                        min={0}
                        max={99.99}
                        placeholder="Default 1.65"
                        {...form.register("z_value", { setValueAs: (value) => value === "" ? DEFAULT_RM_Z_VALUE : Number(value) })}
                    />
                </Field>
                <div className="flex items-center gap-2">
                    <Checkbox id="rm-edit-others" checked={form.watch("is_others")} onCheckedChange={(v) => form.setValue("is_others", v === true)} />
                    <label htmlFor="rm-edit-others" className="text-xs font-bold text-muted-foreground cursor-pointer">Others — dapat digunakan untuk RM Issuance</label>
                </div>
                <DialogFooter>
                    <Button type="button" variant="outline" onClick={onCancel}>
                        Batal
                    </Button>
                    <Button type="submit" disabled={update.isPending}>
                        {update.isPending ? "Menyimpan..." : "Simpan"}
                    </Button>
                </DialogFooter>
            </form>
        </FormProvider>
    );
}

function Field({
    label,
    error,
    children,
}: {
    label: string;
    error?: string;
    children: React.ReactNode;
}) {
    return (
        <div className="flex flex-col gap-1.5">
            <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">
                {label}
            </Label>
            {children}
            {error && <span className="text-xs text-destructive">{error}</span>}
        </div>
    );
}
