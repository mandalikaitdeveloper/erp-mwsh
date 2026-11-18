import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import { Factory } from "lucide-react";
import { PurchaseTrackingProductionStage } from "@erp/shared/enums";
import {
    PURCHASE_TRACKING_ERROR_CODE,
    type ResponsePurchaseTrackingDetailDTO,
    type ResponsePurchaseTrackingItemDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Form } from "@/components/ui/form/main";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorCode } from "@/lib/api";
import { setNotificationAtom } from "@/shared/store";
import { useFormTrackingProduction } from "../use.tracking";
import { useTrackingWriteAccess } from "../tracking-access";
import { applyTrackingApiError } from "../tracking-form-errors";
import {
    productionFieldForApiPath,
    productionFormDefaults,
    productionFormSchema,
    productionFormToRequest,
    type ProductionFormValues,
} from "../tracking-form.schema";
import { TRACKING_STAGE_LABELS } from "../tracking.labels";
import { TRACKING_RELOAD_FAILED_MESSAGE, TrackingStaleNotice } from "./tracking-stale-notice";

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
    /** The item as shown when the dialog opened. Its revision and saved values stay the base until a reload succeeds. */
    item: ResponsePurchaseTrackingItemDTO;
    /** Live capabilities of the PO: they can change while the dialog is open (completed, cancelled, grant removed). */
    capabilities: ResponsePurchaseTrackingDetailDTO["capabilities"];
    /** Refetches the detail and returns the fresh item. Rejects when the refetch fails. */
    onReload: (itemSlug: string) => Promise<ResponsePurchaseTrackingItemDTO | null>;
};

export function TrackingProductionDialog({ open, onOpenChange, poSlug, item, capabilities, onReload }: TrackingProductionDialogProps) {
    const save = useFormTrackingProduction();
    const notify = useSetAtom(setNotificationAtom);
    const writable = useTrackingWriteAccess(capabilities);
    const correction = capabilities.mode === "CORRECTION";
    // The base of this edit: the revision a save is sent against and the values the form started from.
    const [base, setBase] = useState(item);
    const [stale, setStale] = useState(false);
    const [reloading, setReloading] = useState(false);
    const [reloadError, setReloadError] = useState<string | null>(null);
    const locked = save.isPending;

    const form = useForm<ProductionFormValues>({
        resolver: zodResolver(productionFormSchema({ requireReason: correction })),
        defaultValues: productionFormDefaults(base.production),
    });

    const submit = form.handleSubmit((values) => {
        if (!writable || locked || stale) return;
        save.mutate(
            { poSlug, poItemSlug: base.slug, body: productionFormToRequest(values, base.production?.revision ?? 0) },
            {
                onSuccess: () => {
                    notify({ title: "Pelacakan PO", message: `Progres produksi ${base.rm.name} disimpan.` });
                    onOpenChange(false);
                },
                onError: (error) => {
                    if (error.status === 409 && apiErrorCode(error) === PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION) {
                        setStale(true);
                        return;
                    }
                    applyTrackingApiError(error, form.setError, productionFieldForApiPath);
                },
            },
        );
    });

    // Explicit reload: the fresh record replaces the base and the form only when the refetch succeeds. A failure keeps
    // the draft, the base revision and the retry action.
    const reload = async () => {
        setReloading(true);
        setReloadError(null);
        try {
            const fresh = await onReload(base.slug);
            if (fresh === null) {
                setReloadError("Item PO tidak ditemukan lagi. Tutup form ini.");
                return;
            }
            setBase(fresh);
            form.reset(productionFormDefaults(fresh.production));
            setStale(false);
        } catch {
            setReloadError(TRACKING_RELOAD_FAILED_MESSAGE);
        } finally {
            setReloading(false);
        }
    };

    const requestOpenChange = (next: boolean) => {
        // A save in flight cannot be dismissed: its result would close the form under the user.
        if (!next && locked) return;
        onOpenChange(next);
    };

    return (
        <Dialog open={open} onOpenChange={requestOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><Factory className="size-5 text-primary" aria-hidden /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Progres Produksi</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">{base.rm.name}{base.rm.code ? ` · ${base.rm.code}` : ""}</DialogDescription>
                    </div>
                </DialogHeader>

                {!writable && (
                    <p role="note" className="rounded-md border border-border bg-muted/50 p-3 text-xs text-muted-foreground">
                        PO ini tidak dapat diubah lagi atau Anda tidak memiliki izin tulis. Form hanya dapat dilihat.
                    </p>
                )}
                {stale && <TrackingStaleNotice reloading={reloading} reloadError={reloadError} onReload={() => void reload()} />}

                <Form methods={form} onSubmit={submit} className="space-y-4">
                    <fieldset disabled={locked || !writable} className="m-0 min-w-0 space-y-4 border-0 p-0">
                        <FormField
                            control={form.control}
                            name="stage"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Tahap</FormLabel>
                                    <Select value={field.value} onValueChange={field.onChange} disabled={locked || !writable}>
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
                    </fieldset>

                    {form.formState.errors.root && <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>}

                    <div className="flex items-center justify-end gap-2">
                        <Button type="button" variant="outline" disabled={locked} onClick={() => onOpenChange(false)}>{writable ? "Batal" : "Tutup"}</Button>
                        {writable && <Button type="submit" disabled={locked || reloading || stale}>{locked ? "Menyimpan..." : "Simpan"}</Button>}
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
