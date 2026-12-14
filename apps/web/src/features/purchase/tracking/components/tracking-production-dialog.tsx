import { useRef, useState, type FormEvent } from "react";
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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { InputForm } from "@/components/ui/form/input";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiErrorCode } from "@/lib/api";
import { setNotificationAtom } from "@/shared/store";
import { useFormTrackingProduction } from "../use.tracking";
import { Can } from "@/components/auth/can";
import { TRACKING_WRITE, useTrackingWriteAccess } from "../tracking-access";
import { applyTrackingApiError } from "../tracking-form-errors";
import { arrivalOfDates, formatDayText, formatTrackingDate } from "../tracking-format";
import { trackingItemName, trackingItemSku } from "../tracking-item-display";
import {
    dateInputValue,
    productionEstimatedFinish,
    productionFieldForApiPath,
    productionFormDefaults,
    productionFormSchema,
    productionFormToRequest,
    productionStartDay,
    type ProductionFormValues,
} from "../tracking-form.schema";
import { TRACKING_ARRIVAL_TONE, TRACKING_STAGE_LABELS, TRACKING_STATUS_PILL_CLASSES, trackingArrivalLabel } from "../tracking.labels";
import { TRACKING_RELOAD_FAILED_MESSAGE, TrackingStaleNotice } from "./tracking-stale-notice";

// Wording of the supplier's production (receipt flow BR14, ui.md → Produksi Supplier dialog).
const DATE_FIELDS = [
    ["planned_start_date", "Mulai Produksi"],
    ["planned_finish_date", "Estimasi Selesai"],
    ["actual_start_date", "Mulai aktual (supplier)"],
    ["actual_finish_date", "Selesai aktual (supplier)"],
] as const;
// The read-only view labels the same fields as the form (the form shows the estimate as text, not as a date input).

export type TrackingProductionDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    poSlug: string;
    /** The item as shown when the dialog opened. Its revision and saved values stay the base until a reload succeeds. */
    item: ResponsePurchaseTrackingItemDTO;
    /** The same item in the latest detail, or null when it is gone. It decides whether this save is still allowed. */
    liveItem: ResponsePurchaseTrackingItemDTO | null;
    /** Live capabilities of the PO: they can change while the dialog is open (completed, cancelled, grant removed). */
    capabilities: ResponsePurchaseTrackingDetailDTO["capabilities"];
    /** Refetches the detail and returns the fresh item. Rejects when the refetch fails. */
    onReload: (itemSlug: string) => Promise<ResponsePurchaseTrackingItemDTO | null>;
    /** The control that opened the dialog. Focus returns to it on close, because the dialog has no Radix trigger. */
    restoreFocusTo?: HTMLElement | null;
};

type SavedProductionProps = { item: ResponsePurchaseTrackingItemDTO };

/** Read-only view of the saved progress: values as text, not disabled controls. */
function SavedProduction({ item }: SavedProductionProps) {
    const production = item.production;
    if (production === null) return <p className="text-sm text-muted-foreground">Belum ada progres produksi supplier.</p>;
    return (
        <dl className="grid gap-2 text-sm">
            <div><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Tahap produksi supplier</dt><dd>{TRACKING_STAGE_LABELS[production.stage]}</dd></div>
            {DATE_FIELDS.map(([name, label]) => (
                <div key={name}><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">{label}</dt><dd>{formatTrackingDate(production[name])}</dd></div>
            ))}
            <div><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Catatan kendala supplier</dt><dd className="whitespace-pre-wrap break-words">{production.blocker_note ?? "—"}</dd></div>
        </dl>
    );
}

export function TrackingProductionDialog({ open, onOpenChange, poSlug, item, liveItem, capabilities, onReload, restoreFocusTo = null }: TrackingProductionDialogProps) {
    const save = useFormTrackingProduction();
    const notify = useSetAtom(setNotificationAtom);
    const hasWriteAccess = useTrackingWriteAccess(capabilities);
    const correction = capabilities.mode === "CORRECTION";
    // An active PO takes a first progress record. A completed PO only corrects a record that the latest detail holds,
    // so a dialog opened for an item without progress turns read-only when the PO completes.
    const writable = hasWriteAccess && (capabilities.mode === "EDIT" || (correction && liveItem?.production != null));
    const submitting = useRef(false);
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

    const productionDays = form.watch("production_days");
    // BR30: the first payment started this item on its own. Purchasing checks the values and saves once.
    const autoStarted = base.production?.check_required === true;
    // BR35: the system sets the start. A saved start shows as text; before it exists the first save sets it to today.
    const savedStart = base.production?.planned_start_date ?? null;
    const savedFinish = base.production?.actual_finish_date ?? null;
    const finishStatus = arrivalOfDates(base.production?.planned_finish_date, savedFinish);
    // `Tandai Selesai` needs a started production that is not finished yet; `Batalkan Selesai` needs a finish to clear.
    const canMarkFinished = savedStart !== null && savedFinish === null;
    const canUndoFinished = savedFinish !== null;

    const send = (values: ProductionFormValues, finished?: boolean) => {
        if (!writable || locked || stale) {
            submitting.current = false;
            return;
        }
        save.mutate(
            { poSlug, poItemSlug: base.slug, body: productionFormToRequest(values, base.production?.revision ?? 0, finished) },
            {
                onSettled: () => { submitting.current = false; },
                onSuccess: () => {
                    notify({ title: "PO Tracking",message: `Progres produksi ${trackingItemName(base)} disimpan.` });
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
    };

    // The guard is a ref, set before the asynchronous validation: two quick submits in one render cannot both pass.
    const run = (finished: boolean | undefined, event?: FormEvent) => {
        if (submitting.current || locked || stale || !writable) return;
        submitting.current = true;
        void form.handleSubmit((values) => send(values, finished), () => { submitting.current = false; })(event);
    };
    const submit = (event: FormEvent) => {
        event.preventDefault();
        run(undefined, event);
    };
    // BR35: one action sets or clears the actual finish. The stage follows: Siap kirim on finish, back to Diproduksi supplier on undo.
    const setFinished = (finished: boolean) => {
        form.setValue("stage", finished ? "READY_TO_SHIP" : "IN_PRODUCTION");
        run(finished);
    };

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
            <DialogContent
                className="max-h-[90vh] max-w-lg overflow-y-auto"
                onCloseAutoFocus={(event) => {
                    // The opener can leave the page while the dialog is open (the PO turned read-only): focus then
                    // goes to the stable heading of the detail instead of a node that is no longer there.
                    const target = restoreFocusTo?.isConnected ? restoreFocusTo : document.querySelector<HTMLElement>("[data-tracking-focus-fallback]");
                    if (target === null) return;
                    event.preventDefault();
                    target.focus();
                }}
            >
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><Factory className="size-5 text-primary" aria-hidden /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Progres Produksi Supplier</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            {trackingItemName(base)}{base.item ? ` · ${trackingItemSku(base)}` : ""}
                        </DialogDescription>
                        <p className="text-[11px] text-muted-foreground">Diisi dari kabar supplier. Bukan produksi internal perusahaan.</p>
                    </div>
                </DialogHeader>

                {!writable ? (
                    <div className="flex flex-col gap-4">
                        <p role="note" className="rounded-md border border-border bg-muted/50 p-3 text-xs text-muted-foreground">
                            PO ini tidak dapat diubah lagi atau Anda tidak memiliki izin tulis. Progres hanya dapat dilihat.
                        </p>
                        <SavedProduction item={base} />
                        <div className="flex justify-end"><Button type="button" variant="outline" disabled={locked} onClick={() => requestOpenChange(false)}>Tutup</Button></div>
                    </div>
                ) : (
                    <>
                        {autoStarted && (
                            <Alert role="status">
                                <AlertDescription>
                                    Dimulai otomatis dari pembayaran {formatDayText(dateInputValue(base.production?.actual_start_date ?? null) || null)}. Periksa lalu simpan.
                                </AlertDescription>
                            </Alert>
                        )}
                        {stale && <TrackingStaleNotice reloading={reloading} reloadError={reloadError} onReload={() => void reload()} />}

                        <Form methods={form} onSubmit={submit} noValidate className="space-y-4">
                            <fieldset disabled={locked} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
                                <FormField
                                    control={form.control}
                                    name="stage"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Tahap produksi supplier</FormLabel>
                                            <Select value={field.value} onValueChange={field.onChange} disabled={locked}>
                                                <FormControl><SelectTrigger aria-label="Tahap produksi supplier" className="w-full"><SelectValue /></SelectTrigger></FormControl>
                                                <SelectContent>
                                                    {PurchaseTrackingProductionStage.map((stage) => <SelectItem key={stage} value={stage}>{TRACKING_STAGE_LABELS[stage]}</SelectItem>)}
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                {/* BR35: the start is set by the system: text, never a date input. */}
                                <div className="space-y-1.5">
                                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Mulai Produksi</p>
                                    <p className="text-sm tabular-nums">{savedStart === null ? "Mulai saat disimpan" : formatDayText(dateInputValue(savedStart))}</p>
                                </div>
                                <InputForm
                                    control={form.control}
                                    name="production_days"
                                    label="Lama Produksi (hari)"
                                    inputMode="numeric"
                                    autoComplete="off"
                                    disabled={locked}
                                    error={form.formState.errors.production_days}
                                />
                                {/* BR17: the estimated finish is start + days. It is text, never a date input. */}
                                <div className="space-y-1.5">
                                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Estimasi Selesai</p>
                                    <p className="text-sm tabular-nums">{formatDayText(productionEstimatedFinish(productionStartDay(base.production), productionDays))}</p>
                                </div>
                                {/* BR33, BR35: the actual finish is text with its status and one action, never a date input. */}
                                <div className="space-y-1.5">
                                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Selesai Aktual</p>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <p className="text-sm tabular-nums">{savedFinish === null ? "—" : formatDayText(dateInputValue(savedFinish))}</p>
                                        {finishStatus !== null && (
                                            <span className={`inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest ${TRACKING_STATUS_PILL_CLASSES[TRACKING_ARRIVAL_TONE[finishStatus.status]]}`}>
                                                {trackingArrivalLabel(finishStatus.status, finishStatus.days)}
                                            </span>
                                        )}
                                        {canMarkFinished && <Button type="button" variant="outline" size="sm" disabled={locked || reloading || stale} onClick={() => setFinished(true)}>Tandai Selesai</Button>}
                                        {canUndoFinished && <Button type="button" variant="outline" size="sm" disabled={locked || reloading || stale} onClick={() => setFinished(false)}>Batalkan Selesai</Button>}
                                    </div>
                                </div>
                                <TextareaForm
                                    control={form.control}
                                    name="blocker_note"
                                    label="Catatan kendala supplier"
                                    maxLength={500}
                                    placeholder="Kosongkan bila tidak ada kendala"
                                    error={form.formState.errors.blocker_note}
                                />
                                <TextareaForm
                                    control={form.control}
                                    name="reason"
                                    label="Catatan koreksi"
                                    required={correction}
                                    maxLength={500}
                                    placeholder={correction ? "PO sudah selesai. Jelaskan catatan koreksi" : "Opsional"}
                                    error={form.formState.errors.reason}
                                />
                            </fieldset>

                            {form.formState.errors.root && <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>}

                            <div className="flex items-center justify-end gap-2">
                                <Button type="button" variant="outline" disabled={locked} onClick={() => requestOpenChange(false)}>Batal</Button>
                                <Can perm={TRACKING_WRITE}>
                                    <Button type="submit" variant="success" disabled={locked || reloading || stale}>{locked ? "Menyimpan..." : "Simpan"}</Button>
                                </Can>
                            </div>
                        </Form>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}
