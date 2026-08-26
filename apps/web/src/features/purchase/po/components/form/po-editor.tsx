import { useEffect, useMemo, useRef, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Card, CardContent } from "@/components/ui/card";
import { errorAtom } from "@/shared/store";
import { handleApiFormError } from "@/lib/utils/error";
import type { ApiClientError } from "@/lib/api";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useFormPurchaseOrder } from "../../use.po";
import { poQueries } from "../../po.queries";
import { useSupplierQuery } from "@/features/suppliers/use.supplier";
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

/** One PO line per selected Work Order, allocation pre-filled to its remaining
 * quantity (editable by the buyer afterwards) — see spec §7.1 step 4-9. */
const lineFromWorkOrder = (row: WorkOrderSelection): PurchaseOrderFormValues["items"][number] => ({
    rm_slug: row.rm_slug,
    ordered_qty: row.remaining_qty > 0 ? row.remaining_qty : 0.01,
    manual_qty: 0,
    unit_price: row.preferred_supplier?.unit_price ?? 0.01,
    override_reason: null,
    allocations: [{ work_order_id: row.work_order_id, allocated_qty: row.remaining_qty > 0 ? row.remaining_qty : 0.01 }],
    supplier_overridden: false,
    price_overridden: false,
});

const buildDefaultValues = (initial?: ResponsePurchaseOrderDTO): PurchaseOrderFormValues => {
    if (initial) {
        return {
            supplier_slug: initial.supplier.slug,
            po_date: new Date(initial.po_date).toISOString(),
            expected_delivery_date: initial.expected_delivery_date
                ? new Date(initial.expected_delivery_date).toISOString()
                : undefined,
            expected_version: initial.version,
            notes: initial.notes,
            currency: initial.currency,
            exchange_rate: initial.currency === "IDR" ? undefined : initial.exchange_rate,
            exchange_rate_date: initial.exchange_rate_date
                ? new Date(initial.exchange_rate_date).toISOString()
                : null,
            items: (initial.items ?? []).map((item) => ({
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
};

export function PurchaseOrderEditor({
    initial,
    onSaved,
}: {
    initial?: ResponsePurchaseOrderDTO;
    onSaved?: () => void;
}) {
    const { create, replace } = useFormPurchaseOrder();
    const setError = useSetAtom(errorAtom);
    const queryClient = useQueryClient();
    const { has } = usePermissions();
    const forecastAllowed = has(PERMISSIONS.forecastRm.read);
    const { data: suppliers, isLoading: suppliersLoading, isError: suppliersError, refetch: refetchSuppliers } = useSupplierQuery({ take: 50 });
    const [mode, setMode] = useState<PurchaseOrderSourceMode>("manual");
    const [workOrders, setWorkOrders] = useState<WorkOrderSelection[]>([]);
    const [conflict, setConflict] = useState(false);
    const [reloading, setReloading] = useState(false);
    // Authoritative `expected_version` for the next mutation. Starts from the
    // `initial` prop but is bumped after a 409 reload so a resubmit does not
    // immediately go stale again with the prop's original value.
    const [knownVersion, setKnownVersion] = useState<number | undefined>(initial?.version);

    const defaultValues = useMemo<PurchaseOrderFormValues>(() => buildDefaultValues(initial), [initial]);

    const form = useForm<PurchaseOrderFormValues>({
        resolver: zodResolver(PurchaseOrderFormSchema),
        defaultValues,
    });
    const { fields, append, remove, replace: replaceItems } = useFieldArray({
        control: form.control,
        name: "items",
    });
    const previousMode = useRef(mode);
    const supplierOptions = suppliers.map((supplier) => ({
        value: supplier.slug,
        label: [supplier.code, supplier.name].filter(Boolean).join(" - "),
    }));

    const supplierSlug = form.watch("supplier_slug");
    const selectedSupplier = suppliers.find((supplier) => supplier.slug === supplierSlug);
    const currency = form.watch("currency");
    const isForeignCurrency = currency !== undefined && currency !== "IDR";

    // Currency is server-derived from the selected Supplier (spec §9.2), never
    // buyer-chosen — keep the hidden form field in sync so the exchange-rate
    // requirement below tracks whichever supplier is currently selected, and
    // clear a stale non-IDR rate/date once the supplier goes back to IDR.
    useEffect(() => {
        if (!selectedSupplier) return;
        if (form.getValues("currency") === selectedSupplier.currency) return;
        form.setValue("currency", selectedSupplier.currency);
        if (selectedSupplier.currency === "IDR") {
            form.setValue("exchange_rate", undefined);
            form.setValue("exchange_rate_date", null);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedSupplier]);

    // Selecting/deselecting Work Orders drives the line items directly so the
    // "Dari Forecast Work Order" flow always submits real allocations instead
    // of an inert summary sentence (Critical fix — spec §7.1/§8.4).
    useEffect(() => {
        if (mode !== "forecast" || initial) return;
        if (workOrders.length === 0) {
            replaceItems([defaultLine()]);
            return;
        }
        replaceItems(workOrders.map(lineFromWorkOrder));
        const firstSupplier = workOrders[0]?.preferred_supplier?.slug;
        if (firstSupplier && !form.getValues("supplier_slug")) {
            form.setValue("supplier_slug", firstSupplier);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [workOrders, mode, initial, replaceItems]);

    useEffect(() => {
        if (!initial && previousMode.current === "forecast" && mode === "manual") {
            setWorkOrders([]);
            replaceItems([defaultLine()]);
        }
        previousMode.current = mode;
    }, [initial, mode, replaceItems]);

    const addLine = () => {
        append(defaultLine());
    };
    const removeLine = (index: number) => {
        if (fields.length > 1) remove(index);
    };

    const onSubmit = async (values: PurchaseOrderFormValues) => {
        const payload = {
            ...values,
            items: values.items.map((item) => {
                const allocatedQty = (item.allocations ?? []).reduce(
                    (sum, allocation) => sum + Number(allocation.allocated_qty ?? 0),
                    0,
                );
                return {
                    item_slug: item.item_slug,
                    rm_slug: item.rm_slug,
                    ordered_qty: item.ordered_qty,
                    // Backend invariant: ordered_qty = manual_qty + sum(allocations).
                    // Reconcile here so a manual (no allocation) line passes without
                    // forcing the buyer to hand-juggle two qty fields.
                    manual_qty: Number(item.ordered_qty) - allocatedQty,
                    unit_price: item.unit_price,
                    expected_delivery_date: item.expected_delivery_date ?? null,
                    notes: item.notes ?? null,
                    override_reason: item.override_reason ?? null,
                    allocations: item.allocations,
                };
            }),
        };
        try {
            if (initial) {
                await replace.mutateAsync({
                    slug: initial.slug,
                    body: { ...payload, expected_version: knownVersion ?? initial.version },
                });
            } else {
                await create.mutateAsync(payload);
            }
            onSaved?.();
        } catch (error) {
            const apiError = error as ApiClientError;
            if (apiError.status === 409) {
                setConflict(true);
                return;
            }
            if (!handleApiFormError(error, form.setError)) {
                setError({ message: apiError.message || "Gagal menyimpan PO" });
            }
        }
    };

    // A stale `expected_version` never overwrites silently: refetch the
    // current PO, reset the form to it, and let the buyer reapply their
    // intended changes on top (spec §12.4 409 stale-version UX).
    const reloadAfterConflict = async () => {
        if (!initial) return;
        setReloading(true);
        try {
            const fresh = await queryClient.fetchQuery(poQueries.detail(initial.slug));
            form.reset(buildDefaultValues(fresh));
            setKnownVersion(fresh.version);
            setConflict(false);
        } finally {
            setReloading(false);
        }
    };

    return (
        <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-5">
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
                                <EnhancedCreatableCombobox
                                    name="supplier_slug"
                                    label="Supplier"
                                    placeholder="Pilih supplier dari master data"
                                    options={supplierOptions}
                                    isLoading={suppliersLoading}
                                    isError={suppliersError}
                                    refetch={refetchSuppliers}
                                    allowCreate={false}
                                    required
                                />
                                {form.formState.errors.supplier_slug && (
                                    <p className="text-xs text-destructive">
                                        {form.formState.errors.supplier_slug.message}
                                    </p>
                                )}
                            </div>
                            <div>
                                <DatePickerForm
                                    name="po_date"
                                    control={form.control}
                                    label="Tanggal PO"
                                    error={form.formState.errors.po_date}
                                    required
                                />
                            </div>
                        </div>

                        {isForeignCurrency && (
                            <div className="grid grid-cols-1 gap-3 rounded-md border border-border bg-muted/40 p-3 sm:grid-cols-2">
                                <div className="sm:col-span-2">
                                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">
                                        Kurs {currency} — supplier ini menggunakan mata uang non-IDR
                                    </p>
                                </div>
                                <div>
                                    <label htmlFor="exchange_rate" className="mb-1.5 block text-[10px] font-extrabold uppercase text-muted-foreground">
                                        Kurs (ke IDR)<span className="ml-1 text-destructive">*</span>
                                    </label>
                                    {/* No native `required` here on purpose: InputForm forwards it to
                                        the underlying <input>, which triggers the browser's own HTML5
                                        constraint validation and silently blocks the form's submit
                                        event before React/zod ever sees it — zod (superRefine above)
                                        is the single source of truth for this rule. */}
                                    <InputForm
                                        name="exchange_rate"
                                        control={form.control}
                                        type="number"
                                        step="0.000001"
                                        min="0.000001"
                                        error={form.formState.errors.exchange_rate}
                                        aria-required="true"
                                    />
                                </div>
                                <DatePickerForm
                                    name="exchange_rate_date"
                                    control={form.control}
                                    label="Tanggal kurs"
                                    error={form.formState.errors.exchange_rate_date}
                                    required
                                />
                            </div>
                        )}

                        {mode === "forecast" && !initial && (
                            <div className="rounded-md border border-border bg-muted/40 p-3">
                                <WorkOrderPicker onSelectionChange={setWorkOrders} />
                            </div>
                        )}

                        {workOrders.length > 0 && mode === "forecast" && (
                            <p className="text-xs text-muted-foreground">
                                {workOrders.length} Work Order terpilih — sudah dibuat sebagai baris PO dengan{" "}
                                <span className="font-mono">
                                    {workOrders.reduce((sum, w) => sum + w.remaining_qty, 0)}
                                </span>{" "}
                                unit teralokasi. Qty dan harga baris dapat diubah sebelum disimpan.
                            </p>
                        )}

                        <div className="flex flex-col gap-3">
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Baris PO</p>
                            {fields.map((field, index) => (
                                <PoLineEditor
                                    key={field.id}
                                    index={index}
                                    onRemove={fields.length > 1 ? () => removeLine(index) : undefined}
                                />
                            ))}
                            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={addLine}>
                                + Tambah Baris
                            </Button>
                        </div>

                        <TextareaForm
                            name="notes"
                            control={form.control}
                            label="Catatan"
                            placeholder="Opsional..."
                            maxLength={500}
                        />
                    </CardContent>
                </Card>

                {conflict && (
                    <div role="alert" className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
                        <p className="font-semibold">Versi PO ini sudah berubah oleh pengguna lain.</p>
                        <p>
                            Data akan dimuat ulang ke versi terbaru dan formulir direset. Perubahan yang belum
                            disimpan perlu diterapkan ulang setelah data terbaru dimuat.
                        </p>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="w-fit"
                            onClick={reloadAfterConflict}
                            disabled={reloading}
                        >
                            {reloading ? "Memuat ulang..." : "Muat Ulang Data"}
                        </Button>
                    </div>
                )}

                <div className="flex items-center justify-end gap-2">
                    <Button type="submit" className="bg-success text-success-foreground hover:bg-success/90" disabled={create.isPending || replace.isPending || conflict}>
                        {initial ? "Simpan Perubahan" : "Simpan Draft"}
                    </Button>
                </div>
        </Form>
    );
}
