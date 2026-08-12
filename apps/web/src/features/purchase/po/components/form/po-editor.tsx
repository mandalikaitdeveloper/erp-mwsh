import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { errorAtom } from "@/shared/store";
import { handleApiFormError } from "@/lib/utils/error";
import type { ApiClientError } from "@/lib/api";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useFormPurchaseOrder } from "../../use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import {
    PurchaseOrderFormSchema,
    type PurchaseOrderFormValues,
} from "./po.form.schema";
import { SourceChoice, type PurchaseOrderSourceMode } from "./source-choice";
import { WorkOrderPicker, type WorkOrderSelection } from "./work-order-picker";
import { PoLineEditor } from "./po-line-editor";

const defaultLine = (): PurchaseOrderFormValues["items"][number] => ({
    rm_slug: "",
    ordered_qty: 0.01,
    manual_qty: 0,
    unit_price: 0.01,
    override_reason: null,
    allocations: [],
    supplier_overridden: false,
    price_overridden: false,
});

export function PurchaseOrderEditor({
    initial,
    onSaved,
}: {
    initial?: ResponsePurchaseOrderDTO;
    onSaved?: () => void;
}) {
    const { create, replace } = useFormPurchaseOrder();
    const setError = useSetAtom(errorAtom);
    const { has } = usePermissions();
    const forecastAllowed = has(PERMISSIONS.forecastRm.read);
    const [mode, setMode] = useState<PurchaseOrderSourceMode>("manual");
    const [workOrders, setWorkOrders] = useState<WorkOrderSelection[]>([]);

    const defaultValues = useMemo<PurchaseOrderFormValues>(() => {
        if (initial) {
            return {
                supplier_slug: initial.supplier.slug,
                po_date: new Date(initial.po_date).toISOString(),
                expected_version: initial.version,
                notes: initial.notes,
                items: initial.items.map((item) => ({
                    item_slug: item.slug,
                    rm_slug: item.rm.slug,
                    ordered_qty: item.ordered_qty,
                    manual_qty: item.manual_qty,
                    unit_price: item.unit_price,
                    expected_delivery_date: item.expected_delivery_date
                        ? new Date(item.expected_delivery_date).toISOString()
                        : null,
                    notes: item.notes,
                    override_reason: item.override_reason,
                    allocations: item.allocations.map((a) => ({
                        work_order_id: a.work_order_id,
                        allocated_qty: a.allocated_qty,
                    })),
                    supplier_overridden: false,
                    price_overridden: false,
                })),
            };
        }
        return {
            supplier_slug: "",
            po_date: new Date().toISOString(),
            notes: null,
            items: [defaultLine()],
        };
    }, [initial]);

    const form = useForm<PurchaseOrderFormValues>({
        resolver: zodResolver(PurchaseOrderFormSchema) as never,
        defaultValues,
    });

    const addLine = () => {
        const items = form.getValues("items");
        form.setValue("items", [...items, defaultLine()], { shouldValidate: false });
    };
    const removeLine = (index: number) => {
        const items = form.getValues("items").filter((_, i) => i !== index);
        form.setValue("items", items.length > 0 ? items : [defaultLine()]);
    };

    const onSubmit = async (values: PurchaseOrderFormValues) => {
        const payload = {
            ...values,
            items: values.items.map((item) => ({
                item_slug: item.item_slug,
                rm_slug: item.rm_slug,
                ordered_qty: item.ordered_qty,
                manual_qty: item.manual_qty,
                unit_price: item.unit_price,
                expected_delivery_date: item.expected_delivery_date ?? null,
                notes: item.notes ?? null,
                override_reason: item.override_reason ?? null,
                allocations: item.allocations,
            })),
        };
        try {
            if (initial) {
                await replace.mutateAsync({
                    slug: initial.slug,
                    body: { ...payload, expected_version: initial.version },
                });
            } else {
                await create.mutateAsync(payload);
            }
            onSaved?.();
        } catch (error) {
            if (!handleApiFormError(error, form.setError)) {
                setError({ message: (error as ApiClientError).message || "Gagal menyimpan PO" });
            }
        }
    };

    return (
        <FormProvider {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-5">
                <Card className="rounded-md border-border shadow-none">
                    <CardContent className="flex flex-col gap-4 p-4 md:p-6">
                        {!initial && (
                            <SourceChoice
                                mode={mode}
                                onChange={setMode}
                                forecastAllowed={forecastAllowed}
                            />
                        )}

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                                <Label htmlFor="po-supplier">Supplier</Label>
                                <Input
                                    id="po-supplier"
                                    {...form.register("supplier_slug")}
                                    placeholder="supplier-slug"
                                />
                                {form.formState.errors.supplier_slug && (
                                    <p className="text-xs text-destructive">
                                        {form.formState.errors.supplier_slug.message}
                                    </p>
                                )}
                            </div>
                            <div>
                                <Label htmlFor="po-date">Tanggal PO</Label>
                                <Input
                                    id="po-date"
                                    type="date"
                                    {...form.register("po_date")}
                                />
                                {form.formState.errors.po_date && (
                                    <p className="text-xs text-destructive">
                                        {form.formState.errors.po_date.message}
                                    </p>
                                )}
                            </div>
                        </div>

                        {mode === "forecast" && !initial && (
                            <div className="rounded-md border border-border p-3">
                                <WorkOrderPicker onSelectionChange={setWorkOrders} />
                            </div>
                        )}

                        {workOrders.length > 0 && mode === "forecast" && (
                            <p className="text-xs text-muted-foreground">
                                {workOrders.length} Work Order terpilih — jumlah total{" "}
                                <span className="font-mono">
                                    {workOrders.reduce((sum, w) => sum + w.remaining_qty, 0)}
                                </span>{" "}
                                akan di-alokasikan saat publish.
                            </p>
                        )}

                        <div className="flex flex-col gap-3">
                            <Label>Baris PO</Label>
                            {form.watch("items")?.map((_, index) => (
                                <PoLineEditor
                                    key={index}
                                    index={index}
                                    onRemove={form.watch("items").length > 1 ? () => removeLine(index) : undefined}
                                />
                            ))}
                            <Button type="button" variant="outline" size="sm" onClick={addLine}>
                                + Tambah Baris
                            </Button>
                        </div>

                        <div>
                            <Label htmlFor="po-notes">Catatan</Label>
                            <Textarea id="po-notes" {...form.register("notes")} placeholder="Opsional..." />
                        </div>
                    </CardContent>
                </Card>

                <div className="flex items-center justify-end gap-2">
                    <Button type="submit" disabled={create.isPending || replace.isPending}>
                        {initial ? "Simpan Perubahan" : "Simpan Draft"}
                    </Button>
                </div>
            </form>
        </FormProvider>
    );
}