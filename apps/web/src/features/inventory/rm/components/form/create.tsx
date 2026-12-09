import { useForm, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { DialogFooter } from "@/components/ui/dialog";
import { errorAtom } from "@/shared/store";
import { handleApiFormError } from "@/lib/utils/error";
import type { ApiClientError } from "@/lib/api";
import { DEFAULT_RM_Z_VALUE } from "@erp/shared/inventory/rm/rm.schema";
import { useFormInventoryRM } from "@/features/inventory/rm/use.rm";
import { RMFormSchema, toRMRequest, type RMFormValues } from "@/features/inventory/rm/rm.schema";
import { RMFormFields } from "./rm-form-fields";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { withRMForecastAccess } from "@/features/inventory/forecast-parameter-payload";

export function CreateRMBody({
    onSuccess,
    onCancel,
}: {
    onSuccess?: () => void;
    onCancel?: () => void;
}) {
    const { create } = useFormInventoryRM();
    const { hasAll } = usePermissions();
    const canEditForecast = hasAll([PERMISSIONS.inventory.rmWrite, PERMISSIONS.inventory.rmForecastWrite]);
    const setError = useSetAtom(errorAtom);
    const form = useForm<RMFormValues>({
        resolver: zodResolver(RMFormSchema) as never,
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

    const onSubmit = async (values: RMFormValues) => {
        const converted = toRMRequest(values);
        if (!converted.ok) {
            converted.issues.forEach((issue) => form.setError(issue.path as FieldPath<RMFormValues>, { type: "required", message: issue.message }));
            return;
        }
        try {
            await create.mutateAsync(withRMForecastAccess(converted.body, canEditForecast));
            onSuccess?.();
        } catch (e) {
            // 400-with-field-details → form fields; everything else (422/500/
            // network) → toast so the failure is never silent.
            if (!handleApiFormError(e, form.setError)) {
                setError({ message: (e as ApiClientError).message || "Gagal menambah RM" });
            }
        }
    };

    return (
        <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex min-w-0 flex-col gap-4">
            <RMFormFields idPrefix="rm-create" />
            <DialogFooter>
                <Button type="button" variant="outline" onClick={onCancel}>
                    Batal
                </Button>
                <Button type="submit" className="bg-success text-success-foreground hover:bg-success/90" disabled={create.isPending}>
                    {create.isPending ? "Menyimpan..." : "Tambah"}
                </Button>
            </DialogFooter>
        </Form>
    );
}
