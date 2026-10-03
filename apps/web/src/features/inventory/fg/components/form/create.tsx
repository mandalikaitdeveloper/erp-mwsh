import { ForecastGroupFields } from "./forecast-group-fields";
import { ApiClientError } from "@/lib/api";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { FGFormSection } from "./fg-form-section";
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
import { Checkbox } from "@/components/ui/checkbox";
import { handleApiFormError } from "@/lib/utils/error";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { GENDER, FG_STATUS } from "@erp/shared";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useFGCategorySelector } from "@/features/master/fg-category/use.fg-category-picker";

import { RequestFGSchemaForm as RequestFGSchema, type RequestFGDTO, type ResponseFGDTO } from "../../fg.schema";
import { useFormInventoryFG } from "../../use.fg";

interface Props {
    onSuccess?: (data: ResponseFGDTO) => void;
    onCancel?: () => void;
}

// Category, size and unit are combobox-backed by `/master/fg-category`,
// `/master/size` and `/master/unit` — select existing or type a new value;
// the FG create/update endpoint getOrCreates category/unit by name and size
// by value either way. The forecast (planning) fields are gated behind
// `inventory:fg:write` — accounts without it create FGs with the BE
// defaults.
export function CreateFGBody({ onSuccess, onCancel }: Props) {
    const { create } = useFormInventoryFG();
    const setError = useSetAtom(errorAtom);
    const [unitSearch, setUnitSearch] = useState("");
    const [categorySearch, setCategorySearch] = useState("");
    const sizeSelector = useSizeSelector();
    const unitSelector = useUnitSelector({ take: 50, search: unitSearch || undefined });
    const categorySelector = useFGCategorySelector({ take: 50, search: categorySearch || undefined });

    const form = useForm({
        resolver: zodResolver(RequestFGSchema),
        defaultValues: {
            code: "",
            name: "",
            gender: "UNISEX",
            status: "ACTIVE",
            category: "",
            unit: "",
            description: "",
            is_others: false,
            z_value: 1.65,
            lead_time: 30,
            distribution_percentage: 0,
            safety_percentage: 0,
        },
    });

    const onSubmit: SubmitHandler<RequestFGDTO> = async (data) => {
        try {
            const res = await create.mutateAsync(data);
            onSuccess?.(res);
        } catch (error) {
            if (error instanceof ApiClientError && error.status === 409 && data.forecast_group) {
                form.setError("forecast_group.version", { message: error.message });
            } else if (!handleApiFormError(error, form.setError)) {
                setError({ message: error instanceof ApiClientError ? error.message : "Gagal menyimpan produk" });
            }
        }
    };

    return (
        <Form methods={form} onSubmit={form.handleSubmit(onSubmit)}>
            <div className="grid grid-cols-1 items-start gap-4 py-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <FGFormSection title="Informasi Produk" description="Identitas, klasifikasi, dan keterangan produk.">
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
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <EnhancedCreatableCombobox
                            required
                            name="size"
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
                        options={FG_STATUS.map((s) => ({ value: s, label: s }))}
                        error={form.formState.errors.status}
                    />
                    <TextareaForm
                        control={form.control}
                        name="description"
                        label="DESKRIPSI"
                        placeholder="Keterangan tambahan..."
                        error={form.formState.errors.description}
                        className="min-h-24 resize-y"
                    />
                    <div className="flex items-center gap-2">
                        <Checkbox id="fg-create-others" checked={form.watch("is_others")} onCheckedChange={(v) => form.setValue("is_others", v === true)} />
                        <label htmlFor="fg-create-others" className="text-xs font-bold text-muted-foreground cursor-pointer">Others</label>
                    </div>
                </FGFormSection>

                <Can perm={PERMISSIONS.inventory.fgWrite}>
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
                        <Can allOf={[PERMISSIONS.forecast.read, PERMISSIONS.forecast.settingsManage]}>
                            <div className="border-t border-border pt-4">
                                <h3 className="mb-3 text-sm font-bold">Forecast Grouping</h3>
                                <ForecastGroupFields value={form.watch("forecast_group")} eligible={form.watch("status") !== "PENDING"} onChange={value => {
                                    form.setValue("forecast_group", value, { shouldDirty: true });
                                    form.clearErrors("forecast_group");
                                }} errors={{ id: form.formState.errors.forecast_group?.id?.message, version: form.formState.errors.forecast_group?.version?.message, role: form.formState.errors.forecast_group?.role?.message, mirror_source_fg_slug: form.formState.errors.forecast_group?.mirror_source_fg_slug?.message }} />
                            </div>
                        </Can>
                    </FGFormSection>
                </Can>
            </div>

            <div className="sticky bottom-0 z-10 mt-4 flex flex-col-reverse gap-2 border-t border-border bg-background py-4 sm:flex-row sm:justify-end">
                <Button variant="outline" size="sm" type="button" onClick={onCancel} className="w-full font-semibold sm:w-auto">
                    Batal
                </Button>
                <Button size="sm" type="submit" disabled={create.isPending} className="w-full font-semibold sm:w-auto bg-success text-success-foreground hover:bg-success/90">
                    {create.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Simpan Produk
                </Button>
            </div>
        </Form>
    );
}
