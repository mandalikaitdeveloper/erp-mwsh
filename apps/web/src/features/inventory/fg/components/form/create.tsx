import { useState } from "react";
import { useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Save, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { handleApiFormError } from "@/lib/utils/error";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { GENDER, FG_STATUS } from "@erp/shared";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useFGCategorySelector } from "@/features/master/fg-category/use.fg-category-picker";

import { RequestFGSchema, type RequestFGDTO, type ResponseFGDTO } from "../../fg.schema";
import { useFormInventoryFG } from "../../use.fg";

interface Props {
    onSuccess?: (data: ResponseFGDTO) => void;
    onCancel?: () => void;
}

// Category, size and unit are combobox-backed by `/master/fg-category`,
// `/master/size` and `/master/unit` — select existing or type a new value;
// the FG create/update endpoint getOrCreates category/unit by name and size
// by value either way. The forecast (planning) fields are gated behind
// `inventory:fg-forecast:write` — accounts without it create FGs with the BE
// defaults.
export function CreateFGBody({ onSuccess, onCancel }: Props) {
    const { create } = useFormInventoryFG();
    const [unitSearch, setUnitSearch] = useState("");
    const [categorySearch, setCategorySearch] = useState("");
    const sizeSelector = useSizeSelector();
    const unitSelector = useUnitSelector({ take: 50, search: unitSearch || undefined });
    const categorySelector = useFGCategorySelector({ take: 50, search: categorySearch || undefined });

    const form = useForm<RequestFGDTO>({
        resolver: zodResolver(RequestFGSchema),
        defaultValues: {
            code: "",
            name: "",
            gender: "UNISEX",
            status: "ACTIVE",
            category: "",
            unit: "",
            description: "",
            z_value: 1.65,
            lead_time: 14,
            distribution_percentage: 0,
            safety_percentage: 0,
        },
    });

    const onSubmit: SubmitHandler<RequestFGDTO> = async (data) => {
        try {
            const res = await create.mutateAsync(data);
            onSuccess?.(res);
        } catch (error) {
            handleApiFormError(error, form.setError);
        }
    };

    return (
        <Form methods={form} onSubmit={form.handleSubmit(onSubmit)}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
                <div className="space-y-4">
                    <InputForm
                        required
                        control={form.control}
                        name="code"
                        label="KODE PRODUK"
                        placeholder="Contoh: FG_PERFUME_01"
                        error={form.formState.errors.code}
                    />
                    <InputForm
                        required
                        control={form.control}
                        name="name"
                        label="NAMA PRODUK"
                        placeholder="Nama produk lengkap"
                        error={form.formState.errors.name}
                    />
                    <div className="grid grid-cols-2 gap-3">
                        <EnhancedCreatableCombobox
                            required
                            name="size"
                            label="UKURAN (ML)"
                            placeholder="Pilih atau buat ukuran"
                            options={sizeSelector.options}
                            isLoading={sizeSelector.isLoading}
                            isError={sizeSelector.isError}
                            refetch={sizeSelector.refetch}
                        />
                        <SelectForm
                            control={form.control}
                            name="gender"
                            label="GENDER"
                            options={GENDER.map((g) => ({ value: g, label: g }))}
                            error={form.formState.errors.gender}
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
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
                        options={FG_STATUS.map((s) => ({ value: s, label: s }))}
                        error={form.formState.errors.status}
                    />
                    <TextareaForm
                        control={form.control}
                        name="description"
                        label="DESKRIPSI"
                        placeholder="Keterangan tambahan..."
                        error={form.formState.errors.description}
                        className="h-[96px]"
                    />
                </div>

                <Can perm={PERMISSIONS.inventory.fgForecastWrite}>
                    <div className="space-y-4">
                        <p className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Parameter Perencanaan
                        </p>
                        <div className="grid grid-cols-2 gap-3">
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
                                placeholder="14"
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
                    </div>
                </Can>
            </div>

            <div className="flex gap-2 pt-4 justify-end border-t mt-4">
                <Button variant="ghost" size="sm" type="button" onClick={onCancel} className="font-bold text-slate-500">
                    Batal
                </Button>
                <Button size="sm" type="submit" disabled={create.isPending} className="min-w-[140px] font-black uppercase tracking-widest bg-emerald-600 hover:bg-emerald-700 text-white transition-all shadow-none">
                    {create.isPending ? (
                        <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Proses...
                        </>
                    ) : (
                        <>
                            <Save className="mr-2 h-4 w-4" />
                            Simpan Produk
                        </>
                    )}
                </Button>
            </div>
        </Form>
    );
}
