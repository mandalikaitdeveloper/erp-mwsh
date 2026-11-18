import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import { Factory } from "lucide-react";
import { PurchaseTrackingProductionStage } from "@erp/shared/enums";
import { PURCHASE_TRACKING_ERROR_CODE, type ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Form } from "@/components/ui/form/main";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { setNotificationAtom } from "@/shared/store";
import { useFormTrackingProduction, useRefreshTracking } from "../use.tracking";
import {
    productionFormDefaults,
    productionFormSchema,
    productionFormToRequest,
    type ProductionFormValues,
} from "../tracking-form.schema";
import { TRACKING_STAGE_LABELS } from "../tracking.labels";
import { TrackingStaleNotice } from "./tracking-stale-notice";

const DATE_FIELDS = [
    ["planned_start_date", "Mulai (rencana)"],
    ["planned_finish_date", "Selesai (rencana)"],
    ["actual_start_date", "Mulai (aktual)"],
    ["actual_finish_date", "Selesai (aktual)"],
] as const;

export type TrackingProductionDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    poSlug: string;
    item: ResponsePurchaseTrackingItemDTO;
    /** CORRECTION (completed PO) makes the reason required. */
    correction: boolean;
};

export function TrackingProductionDialog({ open, onOpenChange, poSlug, item, correction }: TrackingProductionDialogProps) {
    const save = useFormTrackingProduction();
    const refresh = useRefreshTracking();
    const notify = useSetAtom(setNotificationAtom);
    const [stale, setStale] = useState(false);
    const [reloading, setReloading] = useState(false);
    const revision = item.production?.revision ?? 0;

    const form = useForm<ProductionFormValues>({
        resolver: zodResolver(productionFormSchema({ requireReason: correction })),
        defaultValues: productionFormDefaults(item.production),
    });

    // Opening the form, or a reload that brings a new revision, starts again from the saved values.
    // A background refetch of the same revision must not wipe what the user typed.
    const savedRef = useRef(item.production);
    savedRef.current = item.production;
    useEffect(() => {
        if (!open) return;
        form.reset(productionFormDefaults(savedRef.current));
        setStale(false);
    }, [open, revision, form]);

    const submit = form.handleSubmit((values) => {
        save.mutate(
            { poSlug, poItemSlug: item.slug, body: productionFormToRequest(values, revision) },
            {
                onSuccess: () => {
                    notify({ title: "Pelacakan PO", message: `Progres produksi ${item.rm.name} disimpan.` });
                    onOpenChange(false);
                },
                onError: (error) => {
                    if (error.status === 409 && apiErrorCode(error) === PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION) {
                        setStale(true);
                        return;
                    }
                    const handled = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root", { message }) });
                    if (!handled) form.setError("root", { message: error.message });
                },
            },
        );
    });

    const reload = async () => {
        setReloading(true);
        try {
            await refresh();
        } finally {
            setReloading(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><Factory className="size-5 text-primary" aria-hidden /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Progres Produksi</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">{item.rm.name}{item.rm.code ? ` · ${item.rm.code}` : ""}</DialogDescription>
                    </div>
                </DialogHeader>

                {stale && <TrackingStaleNotice reloading={reloading} onReload={() => void reload()} />}

                <Form methods={form} onSubmit={submit} className="space-y-4">
                    <FormField
                        control={form.control}
                        name="stage"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Tahap</FormLabel>
                                <Select value={field.value} onValueChange={field.onChange}>
                                    <FormControl><SelectTrigger aria-label="Tahap" className="w-full"><SelectValue /></SelectTrigger></FormControl>
                                    <SelectContent>
                                        {PurchaseTrackingProductionStage.map((stage) => <SelectItem key={stage} value={stage}>{TRACKING_STAGE_LABELS[stage]}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                                <FormMessage />
                            </FormItem>
                        )}
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                        {DATE_FIELDS.map(([name, label]) => (
                            <FormField
                                key={name}
                                control={form.control}
                                name={name}
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>{label}</FormLabel>
                                        <FormControl><Input type="date" {...field} /></FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                        ))}
                    </div>
                    <FormField
                        control={form.control}
                        name="blocker_note"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Catatan kendala</FormLabel>
                                <FormControl><Textarea {...field} maxLength={500} placeholder="Kosongkan bila tidak ada kendala" /></FormControl>
                                <FormMessage />
                            </FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="reason"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Alasan koreksi{correction && <span className="text-destructive"> *</span>}</FormLabel>
                                <FormControl><Textarea {...field} maxLength={500} placeholder={correction ? "PO sudah selesai. Jelaskan alasan koreksi" : "Opsional"} /></FormControl>
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                    {form.formState.errors.root && <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>}

                    <div className="flex items-center justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" disabled={save.isPending || reloading || stale}>{save.isPending ? "Menyimpan..." : "Simpan"}</Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
