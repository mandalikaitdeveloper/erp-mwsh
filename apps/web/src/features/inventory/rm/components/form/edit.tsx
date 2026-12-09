import { useEffect, useMemo } from "react";
import { useForm, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { DialogFooter } from "@/components/ui/dialog";
import { errorAtom } from "@/shared/store";
import { handleApiFormError, isPairUnitLocked } from "@/lib/utils/error";
import type { ApiClientError } from "@/lib/api";
import { DEFAULT_RM_Z_VALUE } from "@erp/shared/inventory/rm/rm.schema";
import { useFormInventoryRM, useInventoryRM } from "@/features/inventory/rm/use.rm";
import { RMFormSchema, toRMRequest, toRMSupplierFormRow, type RMFormValues } from "@/features/inventory/rm/rm.schema";
import { RMFormFields } from "./rm-form-fields";
import type { SupplierOption } from "@/features/suppliers/components/supplier-picker";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { withRMForecastAccess } from "@/features/inventory/forecast-parameter-payload";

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
    const { hasAll } = usePermissions();
    const canEditForecast = hasAll([PERMISSIONS.inventory.rmWrite, PERMISSIONS.inventory.rmForecastRead, PERMISSIONS.inventory.rmForecastWrite]);
    const setError = useSetAtom(errorAtom);

    // Keep the RM's already-linked suppliers visible even when they fall outside
    // the capped, active-only master list (or have since been trashed).
    const supplierFallbacks = useMemo<SupplierOption[]>(
        () => (rm?.suppliers ?? []).map((supplier) => ({
            slug: supplier.supplier_slug,
            name: supplier.supplier_name,
            currency: supplier.supplier_currency,
            country: supplier.supplier_country,
        })),
        [rm],
    );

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

    useEffect(() => {
        if (rm) {
            form.reset({
                name: rm.name,
                barcode: rm.barcode,
                min_stock: rm.min_stock ?? null,
                unit: rm.unit ?? "",
                raw_mat_category: rm.raw_mat_category?.name ?? "",
                suppliers: rm.suppliers.map(toRMSupplierFormRow),
                is_others: rm.is_others ?? false,
                z_value: rm.z_value ?? DEFAULT_RM_Z_VALUE,
            });
        }
    }, [rm, form]);

    const onSubmit = async (values: RMFormValues) => {
        if (rm?.can_edit === false) return;
        const converted = toRMRequest(values);
        if (!converted.ok) {
            converted.issues.forEach((issue) => form.setError(issue.path as FieldPath<RMFormValues>, { type: "required", message: issue.message }));
            return;
        }
        try {
            await update.mutateAsync({ slug, body: withRMForecastAccess(converted.body, canEditForecast) });
            onSuccess?.();
        } catch (e) {
            // FG paired RM link P12: the message names the refused change; Others when the user just turned it on.
            if (isPairUnitLocked(e)) {
                form.setError(values.is_others && !rm?.is_others ? "is_others" : "unit", { type: "server", message: e.message });
                return;
            }
            if (!handleApiFormError(e, form.setError)) {
                setError({ message: (e as ApiClientError).message || "Gagal memperbarui RM" });
            }
        }
    };

    if (rm?.can_edit === false) return <p role="alert" className="text-sm text-muted-foreground">Tidak memiliki akses untuk mengubah material ini.</p>;

    return (
        <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex min-w-0 flex-col gap-4">
            <RMFormFields idPrefix="rm-edit" fallbackSuppliers={supplierFallbacks} canEditForecast={canEditForecast} />
            <DialogFooter>
                <Button type="button" variant="outline" onClick={onCancel}>
                    Batal
                </Button>
                <Button type="submit" className="bg-success text-success-foreground hover:bg-success/90" disabled={update.isPending}>
                    {update.isPending ? "Menyimpan..." : "Simpan"}
                </Button>
            </DialogFooter>
        </Form>
    );
}
