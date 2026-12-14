import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useSetAtom } from "jotai";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { useActionPurchaseOrder } from "@/features/purchase/po/use.po";
import { RequestPurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { lineItemName, lineSku } from "@/features/purchase/po/po-item-display";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";

// Local schema, not the shared wire one: unchecked lines sit in the form at
// cancel_qty 0 (buildDefaults seeds every eligible line), so this must allow
// 0 — the shared PurchaseQuantitySchema (min 0.01) is for the filtered
// submit payload only. Duplicate item_slug/work_order_id guards from the
// shared schema are skipped: this array is always built from po.items/
// allocations, which are already unique — the UI has no path to duplicate a row.
const cancelSchema = z.object({
    reason: z.string().trim().min(1, "Catatan pembatalan wajib diisi").max(500),
    cancellations: z.array(z.object({
        item_slug: z.string().trim().min(1).max(255),
        cancel_qty: z.number().finite().min(0).max(1_000_000_000),
        allocation_cancellations: z.array(z.object({
            work_order_id: z.number().int().positive(),
            cancel_qty: z.number().finite().min(0).max(1_000_000_000),
        })),
        manual_cancel_qty: z.number().finite().min(0).max(1_000_000_000),
    })).min(1),
})
    .superRefine(({ cancellations }, ctx) => {
        cancellations.forEach((item, index) => {
            const alloc = item.allocation_cancellations.reduce((sum, a) => sum + a.cancel_qty, 0);
            if (Math.abs(item.cancel_qty - (alloc + item.manual_cancel_qty)) > 1e-6) {
                ctx.addIssue({
                    code: "custom",
                    path: ["cancellations", index, "manual_cancel_qty"],
                    message: "Distribusi pembatalan harus sama dengan qty batal",
                });
            }
        });
    });
type CancelForm = z.input<typeof cancelSchema>;

/**
 * Allocation-first distribution: fill each allocation's cancel_qty up to its
 * remaining `active_qty` before any remainder falls into manual_cancel_qty.
 * Mirrors the server invariant (spec §8.4) that cancelling allocation
 * quantity releases Work Order coverage before touching the manual bucket.
 */
function distributeAllocationFirst(
    target: number,
    allocations: NonNullable<ResponsePurchaseOrderDTO["items"]>[number]["allocations"],
): { allocation_cancellations: Array<{ work_order_id: number; cancel_qty: number }>; manual_cancel_qty: number } {
    let remaining = target;
    const allocation_cancellations = allocations.map((allocation) => {
        const take = Math.max(0, Math.min(allocation.active_qty, remaining));
        remaining -= take;
        return { work_order_id: allocation.work_order_id, cancel_qty: take };
    });
    return { allocation_cancellations, manual_cancel_qty: Math.max(0, remaining) };
}

function buildDefaults(po: ResponsePurchaseOrderDTO): CancelForm {
    return {
        reason: "",
        cancellations: (po.items ?? []).filter((item) => item.open_qty > 0).map((item) => ({
            item_slug: item.slug,
            cancel_qty: 0,
            allocation_cancellations: item.allocations.map((allocation) => ({
                work_order_id: allocation.work_order_id,
                cancel_qty: 0,
            })),
            manual_cancel_qty: 0,
        })),
    };
}

export function CancelDialog({
    open,
    onOpenChange,
    po,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
}) {
    const { cancel, refreshAfterConflict } = useActionPurchaseOrder();
    const setError = useSetAtom(errorAtom);
    const [currentPo, setCurrentPo] = useState(po);
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({
        open,
        slug: po.slug,
        version: po.version,
        refreshAfterConflict,
    });
    const effective = (currentPo.items ?? []).filter((item) => item.open_qty > 0);
    const cancelLine = (slug: string | undefined) => (currentPo.items ?? []).find((line) => line.slug === slug) ?? {};

    const form = useForm<CancelForm>({
        resolver: zodResolver(cancelSchema),
        defaultValues: buildDefaults(currentPo),
    });

    const cancellations = form.watch("cancellations") ?? [];

    useEffect(() => {
        if (open) {
            setCurrentPo(po);
            form.reset(buildDefaults(po));
        }
    }, [open, po, form]);

    /** Recompute item.cancel_qty as the sum of its allocation + manual buckets. */
    const syncCancelQty = (index: number) => {
        const item = form.getValues(`cancellations.${index}`);
        const allocSum = item.allocation_cancellations.reduce((sum, a) => sum + (Number(a.cancel_qty) || 0), 0);
        const total = allocSum + (Number(item.manual_cancel_qty) || 0);
        form.setValue(`cancellations.${index}.cancel_qty`, total, { shouldValidate: true });
    };

    const setAllocationQty = (index: number, allocIndex: number, value: number) => {
        form.setValue(`cancellations.${index}.allocation_cancellations.${allocIndex}.cancel_qty`, value, {
            shouldValidate: false,
        });
        syncCancelQty(index);
    };

    const setManualQty = (index: number, value: number) => {
        form.setValue(`cancellations.${index}.manual_cancel_qty`, value, { shouldValidate: false });
        syncCancelQty(index);
    };

    const toggleCancelAll = (index: number, checked: boolean) => {
        const item = effective[index];
        if (!item) return;
        if (!checked) {
            form.setValue(
                `cancellations.${index}.allocation_cancellations`,
                item.allocations.map((a) => ({ work_order_id: a.work_order_id, cancel_qty: 0 })),
            );
            form.setValue(`cancellations.${index}.manual_cancel_qty`, 0);
            syncCancelQty(index);
            return;
        }
        const { allocation_cancellations, manual_cancel_qty } = distributeAllocationFirst(
            item.open_qty,
            item.allocations,
        );
        form.setValue(`cancellations.${index}.allocation_cancellations`, allocation_cancellations);
        form.setValue(`cancellations.${index}.manual_cancel_qty`, manual_cancel_qty);
        syncCancelQty(index);
    };

    const submit = form.handleSubmit((values) => {
        const cancellations = values.cancellations.filter((item) => item.cancel_qty > 0);
        if (cancellations.length === 0) {
            form.setError("root", { message: "Pilih minimal satu baris untuk dibatalkan" });
            return;
        }
        let body;
        try {
            body = RequestPurchaseOrderSchema.parse({ expected_version: currentVersion, reason: values.reason, cancellations });
        } catch (error) {
            form.setError("root", { type: "validation", message: error instanceof Error ? error.message : "Periksa data pembatalan" });
            return;
        }
        cancel.mutate(
            { slug: currentPo.slug, body: { expected_version: body.expected_version ?? currentVersion, reason: body.reason ?? values.reason, cancellations: body.cancellations ?? cancellations } },
            {
                onSuccess: () => onOpenChange(false),
                onError: (error) => {
                    handleApiFormError(error, form.setError, {
                        onUnmappedIssue: (message) => setError({ message }),
                    });
                    if (error.status === 409) markStale();
                },
            },
        );
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Batalkan Sisa PO</DialogTitle>
                    <DialogDescription>
                        Batalkan sisa komitmen per baris. Total alokasi + manual harus sama dengan qty batal.
                    </DialogDescription>
                </DialogHeader>
                {isStale && (
                    <PoConflictNotice
                        reloading={isReloading}
                        onReload={() => void reload().then((latest) => {
                            if (latest) {
                                setCurrentPo(latest);
                                form.reset(buildDefaults(latest));
                            }
                        }).catch(() => undefined)}
                    />
                )}
                <Form methods={form} onSubmit={submit} className="flex flex-col gap-4">
                    <TextareaForm
                        name="reason"
                        control={form.control}
                        label="Catatan pembatalan"
                        placeholder="Catatan pembatalan..."
                        error={form.formState.errors.reason}
                        maxLength={500}
                    />
                    {form.formState.errors.root && (
                        <p role="alert" className="text-xs text-destructive">
                            {form.formState.errors.root.message}
                        </p>
                    )}

                    {cancellations.map((field, index) => {
                        const err = form.formState.errors.cancellations?.[index];
                        const item = effective[index];
                        return (
                            <div key={field.item_slug ?? index} className="rounded-md border border-border p-3">
                                <p className="text-sm font-semibold">
                                    {[lineSku(cancelLine(field.item_slug)), lineItemName(cancelLine(field.item_slug))].join(" · ")}
                                </p>
                                <Label className="mt-2 flex items-center gap-2 text-xs">
                                    <Checkbox
                                        checked={(form.watch(`cancellations.${index}.cancel_qty`) ?? 0) >= (item?.open_qty ?? 0) && (item?.open_qty ?? 0) > 0}
                                        onCheckedChange={(checked) => toggleCancelAll(index, checked === true)}
                                    />
                                    <span>Batalkan sisa ({item?.open_qty ?? 0})</span>
                                </Label>

                                {(item?.allocations.length ?? 0) > 0 && (
                                    <div className="mt-2 flex flex-col gap-2">
                                        <p className="text-[10px] font-semibold uppercase text-muted-foreground">
                                            Alokasi Work Order (dibatalkan lebih dulu)
                                        </p>
                                        {item?.allocations.map((allocation, allocIndex) => (
                                            <div key={allocation.work_order_id} className="flex items-center gap-2">
                                                <span className="w-32 shrink-0 text-xs text-muted-foreground">
                                                    WO #{allocation.work_order_id} ({allocation.month}/{allocation.year}) · sisa {allocation.active_qty}
                                                </span>
                                                <Input
                                                    type="number"
                                                    min="0"
                                                    max={allocation.active_qty}
                                                    step="0.01"
                                                    className="w-28"
                                                    aria-label={`Batal alokasi WO ${allocation.work_order_id}`}
                                                    value={form.watch(`cancellations.${index}.allocation_cancellations.${allocIndex}.cancel_qty`) ?? 0}
                                                    onChange={(e) => setAllocationQty(index, allocIndex, Number(e.target.value) || 0)}
                                                />
                                            </div>
                                        ))}
                                    </div>
                                )}

                                <div className="mt-2 flex items-center gap-3">
                                    <Label className="w-32 shrink-0 text-xs text-muted-foreground" htmlFor={`cancel-manual-${index}`}>
                                        Manual
                                    </Label>
                                    <Input
                                        id={`cancel-manual-${index}`}
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        className="w-28"
                                        value={form.watch(`cancellations.${index}.manual_cancel_qty`) ?? 0}
                                        onChange={(e) => setManualQty(index, Number(e.target.value) || 0)}
                                    />
                                    {err?.manual_cancel_qty && (
                                        <p className="text-xs text-destructive">{err.manual_cancel_qty.message}</p>
                                    )}
                                </div>
                            </div>
                        );
                    })}

                    <div className="flex items-center justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Button type="submit" size="sm" disabled={cancel.isPending || isReloading}>
                            {cancel.isPending ? "Memproses..." : "Simpan Pembatalan"}
                        </Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
