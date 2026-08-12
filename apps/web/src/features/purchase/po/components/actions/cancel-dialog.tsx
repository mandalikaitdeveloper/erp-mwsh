import { useEffect } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { handleApiFormError } from "@/lib/utils/error";
import { useActionPurchaseOrder } from "../../use.po";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

type CancelForm = {
    reason: string;
    cancellations: Array<{
        item_slug: string;
        cancel_qty: number;
        allocation_cancellations: Array<{ work_order_id: number; cancel_qty: number }>;
        manual_cancel_qty: number;
    }>;
};

const cancelSchema = z.object({
    reason: z.string().trim().min(1, "Alasan wajib diisi"),
    cancellations: z.array(z.object({
        item_slug: z.string(),
        cancel_qty: z.number().positive(),
        allocation_cancellations: z.array(z.object({
            work_order_id: z.number(),
            cancel_qty: z.number().nonnegative(),
        })),
        manual_cancel_qty: z.number().nonnegative(),
    })).superRefine((items, ctx) => {
        items.forEach((item, index) => {
            const alloc = item.allocation_cancellations.reduce((sum, a) => sum + a.cancel_qty, 0);
            if (Math.abs(item.cancel_qty - (alloc + item.manual_cancel_qty)) > 1e-6) {
                ctx.addIssue({
                    code: "custom",
                    path: ["cancellations", index, "manual_cancel_qty"],
                    message: "Distribusi pembatalan harus sama dengan qty batal",
                });
            }
        });
    }),
});

export function CancelDialog({
    open,
    onOpenChange,
    po,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
}) {
    const { cancel } = useActionPurchaseOrder();
    const effective = po.items.filter((item) => item.open_qty > 0);

    const buildDefaults = (): CancelForm => ({
        reason: "",
        cancellations: effective.map((item) => ({
            item_slug: item.slug,
            cancel_qty: 0,
            allocation_cancellations: item.allocations.map((a) => ({
                work_order_id: a.work_order_id,
                cancel_qty: 0,
            })),
            manual_cancel_qty: 0,
        })),
    });

    const form = useForm<CancelForm>({
        resolver: zodResolver(cancelSchema),
        defaultValues: buildDefaults(),
    });

    useFieldArray({ control: form.control, name: "cancellations" });
    const cancellations = form.watch("cancellations") ?? [];

    useEffect(() => {
        if (open) form.reset(buildDefaults());
    }, [open, po]);

    const submit = form.handleSubmit((values) => {
        cancel.mutate(
            { slug: po.slug, body: { expected_version: po.version, reason: values.reason, cancellations: values.cancellations } },
            {
                onSuccess: () => onOpenChange(false),
                onError: (error) => handleApiFormError(error, form.setError),
            },
        );
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Cancel Sisa PO</DialogTitle>
                    <DialogDescription>
                        Batalkan sisa komitmen per baris. Total alokasi + manual harus sama dengan qty batal.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="flex flex-col gap-4">
                    <div>
                        <Label htmlFor="cancel-reason">Alasan</Label>
                        <Textarea id="cancel-reason" {...form.register("reason")} placeholder="Alasan pembatalan..." />
                        {form.formState.errors.reason && (
                            <p className="text-xs text-destructive">{form.formState.errors.reason.message}</p>
                        )}
                    </div>

                    {cancellations.map((field, index) => {
                        const err = form.formState.errors.cancellations?.[index];
                        return (
                            <div key={field.item_slug ?? index} className="rounded-md border border-border p-3">
                                <p className="text-sm font-semibold">
                                    {po.items.find((i) => i.slug === field.item_slug)?.rm.name ?? ""}
                                </p>
                                <div className="mt-2 flex items-center gap-3">
                                    <label className="flex items-center gap-2 text-xs">
                                        <Checkbox
                                            checked={(form.watch(`cancellations.${index}.cancel_qty`) ?? 0) > 0}
                                            onCheckedChange={(checked) => {
                                                const max = effective[index]?.open_qty ?? 0;
                                                form.setValue(`cancellations.${index}.cancel_qty`, checked ? max : 0);
                                                form.setValue(`cancellations.${index}.manual_cancel_qty`, checked ? max : 0);
                                            }}
                                        />
                                        <span>Batalkan sisa ({effective[index]?.open_qty ?? 0})</span>
                                    </label>
                                    <Input
                                        type="number"
                                        min="0"
                                        className="w-28"
                                        {...form.register(`cancellations.${index}.manual_cancel_qty`, { valueAsNumber: true, setValueAs: (v) => Number(v) || 0 })}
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
                        <Button type="submit" size="sm" disabled={cancel.isPending}>
                            {cancel.isPending ? "Memproses..." : "Simpan Cancel"}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}