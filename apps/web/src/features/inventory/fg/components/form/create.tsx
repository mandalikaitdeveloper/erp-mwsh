import { useState } from "react";
import { FGFormActions } from "./fg-form-actions";
import { FGProductFields, FGPlanningFields } from "./fg-form-fields";
import { ForecastGroupFields } from "./forecast-group-fields";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { ITEM_ERROR_CODE } from "@erp/shared/inventory/item/item.schema";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { FGFormSection } from "./fg-form-section";
import { useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { Form } from "@/components/ui/form/main";
import { handleApiFormError, itemErrorMessage } from "@/lib/utils/error";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";

import { RequestFGSchemaForm as RequestFGSchema, type RequestFGDTO, type ResponseFGDTO } from "../../fg.schema";
import { useFormInventoryFG } from "../../use.fg";
import { usePermissions } from "@/features/auth/use.permissions";
import { withFGForecastAccess } from "../../../forecast-parameter-payload";

interface Props {
    onSuccess?: (data: ResponseFGDTO) => void;
    onCancel?: () => void;
}

// Category, size and unit are combobox-backed by `/master/fg-category`,
// `/master/size` and `/master/unit` — select existing or type a new value;
// the FG create/update endpoint getOrCreates category/unit by name and size
// by value either way. Unauthorized planning defaults are omitted so ordinary
// Master writers can still create products using server defaults.
export function CreateFGBody({ onSuccess, onCancel }: Props) {
    const { create } = useFormInventoryFG();
    const { hasAll } = usePermissions();
    const canEditForecast = hasAll([PERMISSIONS.inventory.fgWrite, PERMISSIONS.inventory.fgForecastWrite]);
    const setError = useSetAtom(errorAtom);
    const [groupCreating, setGroupCreating] = useState(false);

    const form = useForm({
        resolver: zodResolver(RequestFGSchema),
        defaultValues: {
            sku: "",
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
        if (groupCreating) return;
        try {
            const res = await create.mutateAsync(withFGForecastAccess(data, canEditForecast));
            onSuccess?.(res);
        } catch (error) {
            if (apiErrorCode(error) === ITEM_ERROR_CODE.ITEM_SKU_TAKEN) {
                // ui.md "Forms": a taken SKU (409) shows at the sku field.
                form.setError("sku", { type: "server", message: itemErrorMessage(error) ?? "SKU sudah dipakai barang lain." });
            } else if (error instanceof ApiClientError && error.status === 409 && data.forecast_group) {
                form.setError("forecast_group.version", { message: error.message });
            } else if (handleApiFormError(error, form.setError)) {
                return;
            } else {
                setError({ message: error instanceof ApiClientError ? error.message : "Gagal menyimpan produk" });
            }
        }
    };

    return (
        <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
                <p className="text-xs text-muted-foreground">Kolom bertanda <span className="font-semibold text-destructive">*</span> wajib diisi.</p>
                <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                    <FGProductFields />
                    <div className="flex min-w-0 flex-col gap-4">
                        <FGPlanningFields />
                    </div>
                </div>

                <Can allOf={[PERMISSIONS.inventory.fgWrite, PERMISSIONS.forecast.read, PERMISSIONS.forecast.settingsManage]}>
                    <FGFormSection title="Forecast Grouping" description="Pilih grup dan peran produk. Bagian ini opsional.">
                        <ForecastGroupFields allowCreate onCreatingChange={setGroupCreating} value={form.watch("forecast_group")} eligible={form.watch("status") === "ACTIVE"} onChange={value => {
                            form.setValue("forecast_group", value, { shouldDirty: true });
                            form.clearErrors("forecast_group");
                        }} errors={{ id: form.formState.errors.forecast_group?.id?.message, version: form.formState.errors.forecast_group?.version?.message, role: form.formState.errors.forecast_group?.role?.message }} />
                    </FGFormSection>
                </Can>
            </div>
            <FGFormActions onCancel={onCancel} pending={create.isPending} disabled={create.isPending || groupCreating} label="Simpan Produk" />
        </Form>
    );
}
