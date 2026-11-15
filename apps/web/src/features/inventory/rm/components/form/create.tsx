import { useForm, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { DialogFooter } from "@/components/ui/dialog";
import { errorAtom } from "@/shared/store";
import { showRMFormError } from "./item-error";
import { DEFAULT_RM_Z_VALUE } from "@erp/shared/inventory/rm/rm.schema";
import { useFormInventoryRM } from "../../use.rm";
import { RMFormSchema, toRMRequest, type RMFormValues } from "../../rm.schema";
import { RMFormFields } from "./rm-form-fields";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { withRMForecastAccess } from "../../../forecast-parameter-payload";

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
            sku: "",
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
            // Field details and SKU codes → form fields; everything else → toast so the failure is never silent.
            showRMFormError(e, form.setError, setError, "Gagal menambah RM");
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
