import { useRef, useState, type FormEvent } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import { Factory } from "lucide-react";
import {
    PURCHASE_TRACKING_ERROR_CODE,
    type ResponsePurchaseTrackingBatchDTO,
    type ResponsePurchaseTrackingDetailDTO,
    type ResponsePurchaseTrackingItemDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InputForm } from "@/components/ui/form/input";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { todayInJakarta } from "@/features/purchase/po/payment-form.schema";
import { setNotificationAtom } from "@/shared/store";
import { Can } from "@/components/auth/can";
import { TRACKING_WRITE, useTrackingWriteAccess } from "../tracking-access";
import { applyTrackingApiError } from "../tracking-form-errors";
import { formatDayText, formatTrackingDate, formatTrackingQuantity } from "../tracking-format";
import { trackingItemName, trackingItemSku } from "../tracking-item-display";
import {
    batchFormDefaults,
    batchFormSchema,
    batchFormToCreateRequest,
    batchFormToUpdateRequest,
    dateInputValue,
    productionEstimatedFinish,
    type BatchFormValues,
} from "../tracking-form.schema";
import { useActionTrackingBatchDelete, useFormTrackingBatchCreate, useFormTrackingBatchUpdate } from "../use.tracking";
import { TRACKING_RELOAD_FAILED_MESSAGE, TrackingStaleNotice } from "./tracking-stale-notice";

const FORM_FIELDS: ReadonlySet<string> = new Set(["quantity", "production_days", "blocker_note", "reason"]);
const fieldOfPath = (path: string | Array<string | number>): keyof BatchFormValues | null => {
    const head = String(Array.isArray(path) ? path[0] : path);
    return FORM_FIELDS.has(head) ? (head as keyof BatchFormValues) : null;
};

export type TrackingBatchDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    poSlug: string;
    /** The item as shown when the dialog opened. */
    item: ResponsePurchaseTrackingItemDTO;
    /** The batch to change, or null to add a new batch (`Tambah Batch`, `Atur Produksi`). Its revision stays the base until a reload succeeds. */
    batch: ResponsePurchaseTrackingBatchDTO | null;
    /** The same item in the latest detail, or null when it is gone. It decides whether a correction is still allowed. */
    liveItem: ResponsePurchaseTrackingItemDTO | null;
    /** Live capabilities of the PO: they can change while the dialog is open. */
    capabilities: ResponsePurchaseTrackingDetailDTO["capabilities"];
    /** Refetches the detail and returns the fresh item. Rejects when the refetch fails. */
    onReload: (itemSlug: string) => Promise<ResponsePurchaseTrackingItemDTO | null>;
    /** The control that opened the dialog. Focus returns to it on close, because the dialog has no Radix trigger. */
    restoreFocusTo?: HTMLElement | null;
};

/** Add, change, or remove one production batch (PB-BR1, PB-BR2, PB-BR9, PB-BR12). The stage and the dates are the server's. */
export function TrackingBatchDialog({ open, onOpenChange, poSlug, item, batch, liveItem, capabilities, onReload, restoreFocusTo = null }: TrackingBatchDialogProps) {
    const create = useFormTrackingBatchCreate();
    const update = useFormTrackingBatchUpdate();
    const remove = useActionTrackingBatchDelete();
    const notify = useSetAtom(setNotificationAtom);
    const hasWriteAccess = useTrackingWriteAccess(capabilities);
    const correction = capabilities.mode === "CORRECTION";
    const [base, setBase] = useState({ item, batch });
    const adding = base.batch === null;
    // An active PO takes a new batch and any change. A completed PO only corrects a batch that the latest detail still holds.
    const liveBatch = base.batch === null ? null : (liveItem?.batches?.find((row) => row.slug === base.batch?.slug) ?? null);
    const writable = hasWriteAccess && (capabilities.mode === "EDIT" || (correction && !adding && liveBatch !== null));
    const submitting = useRef(false);
    const [stale, setStale] = useState(false);
    const [reloading, setReloading] = useState(false);
    const [reloadError, setReloadError] = useState<string | null>(null);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    // A lost answer, a server error, or an answer without a body leaves the outcome unknown (FS12, PB-BR10). The form stays
    // locked until `Muat ulang` reads the item again, so a changed payload cannot send a second create under a new key.
    const [uncertain, setUncertain] = useState(false);
    const locked = create.isPending || update.isPending || remove.isPending;
    const unallocated = base.item.unallocated_qty ?? 0;
    const unit = base.item.unit;
    const canRemove = writable && !adding && capabilities.mode === "EDIT" && base.batch?.actual_finish_date === null;

    const form = useForm<BatchFormValues>({
        resolver: zodResolver(batchFormSchema({ requireReason: correction })),
        defaultValues: batchFormDefaults(base.batch, unallocated),
    });
    const days = form.watch("production_days");
    const label = base.batch === null ? `batch baru ${trackingItemName(base.item)}` : `batch ${base.batch.batch_no} ${trackingItemName(base.item)}`;

    const onError = (error: unknown) => {
        if (!(error instanceof ApiClientError)) {
            setUncertain(true);
            return;
        }
        if (error.status === 409 && apiErrorCode(error) === PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION) {
            setStale(true);
            return;
        }
        if (error.status >= 400 && error.status < 500 && error.body !== undefined) {
            applyTrackingApiError(error, form.setError, fieldOfPath);
            return;
        }
        setUncertain(true);
    };
    const done = (message: string) => {
        notify({ title: "PO Tracking", message });
        onOpenChange(false);
    };

    const send = (values: BatchFormValues) => {
        if (!writable || locked || stale || uncertain) {
            submitting.current = false;
            return;
        }
        const settle = { onSettled: () => { submitting.current = false; }, onError };
        if (base.batch === null) {
            create.mutate({ poSlug, poItemSlug: base.item.slug, body: batchFormToCreateRequest(values) }, { ...settle, onSuccess: () => done(`Batch produksi ${trackingItemName(base.item)} ditambahkan.`) });
            return;
        }
        update.mutate(
            { poSlug, poItemSlug: base.item.slug, batchSlug: base.batch.slug, body: batchFormToUpdateRequest(values, base.batch.revision) },
            { ...settle, onSuccess: () => done(`Progres ${label} disimpan.`) },
        );
    };
    // The guard is a ref, set before the asynchronous validation: two quick submits in one render cannot both pass.
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (submitting.current || locked || stale || uncertain || !writable) return;
        submitting.current = true;
        void form.handleSubmit(send, () => { submitting.current = false; })(event);
    };

    const removeBatch = async () => {
        if (base.batch === null) return;
        try {
            await remove.mutateAsync({ poSlug, poItemSlug: base.item.slug, batchSlug: base.batch.slug, body: { expected_revision: base.batch.revision } });
            setConfirmingDelete(false);
            done(`Batch ${base.batch.batch_no} ${trackingItemName(base.item)} dihapus.`);
        } catch (error) {
            setConfirmingDelete(false);
            onError(error);
        }
    };

    // Explicit reload: the fresh batch replaces the base and the form only when the refetch succeeds. A failure keeps the draft.
    const reload = async () => {
        setReloading(true);
        setReloadError(null);
        try {
            const fresh = await onReload(base.item.slug);
            const freshBatch = base.batch === null ? null : (fresh?.batches?.find((row) => row.slug === base.batch?.slug) ?? null);
            if (fresh === null || (base.batch !== null && freshBatch === null)) {
                setReloadError("Batch tidak ditemukan lagi. Tutup form ini.");
                return;
            }
            setBase({ item: fresh, batch: freshBatch });
            form.reset(batchFormDefaults(freshBatch, fresh.unallocated_qty ?? 0));
            setStale(false);
            setUncertain(false);
        } catch {
            setReloadError(TRACKING_RELOAD_FAILED_MESSAGE);
        } finally {
            setReloading(false);
        }
    };

    const requestOpenChange = (next: boolean) => {
        // A save in flight cannot be dismissed: its result would close the form under the user. An uncertain answer cannot be
        // dismissed either: a reopened dialog would start without the lock and could send a second create (FS12).
        if (!next && (locked || uncertain)) return;
        onOpenChange(next);
    };

    return (
        <Dialog open={open} onOpenChange={requestOpenChange}>
            <DialogContent
                className="max-h-[90vh] max-w-lg overflow-y-auto"
                onCloseAutoFocus={(event) => {
                    // The opener can leave the page while the dialog is open: focus then goes to the stable heading of the detail.
                    const target = restoreFocusTo?.isConnected ? restoreFocusTo : document.querySelector<HTMLElement>("[data-tracking-focus-fallback]");
                    if (target === null) return;
                    event.preventDefault();
                    target.focus();
                }}
            >
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><Factory className="size-5 text-primary" aria-hidden /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">{adding ? "Tambah Batch Produksi" : "Progres Produksi Supplier"}</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            {trackingItemName(base.item)}{base.item.item ? ` · ${trackingItemSku(base.item)}` : ""}{base.batch ? ` · Batch ${base.batch.batch_no}` : ""}
                        </DialogDescription>
                        <p className="text-[11px] text-muted-foreground">Diisi dari kabar supplier. Bukan produksi internal perusahaan.</p>
                    </div>
                </DialogHeader>

                {!writable ? (
                    <div className="flex flex-col gap-4">
                        <p role="note" className="rounded-md border border-border bg-muted/50 p-3 text-xs text-muted-foreground">
                            PO ini tidak dapat diubah lagi atau Anda tidak memiliki izin tulis. Progres hanya dapat dilihat.
                        </p>
                        {base.batch === null ? (
                            <p className="text-sm text-muted-foreground">Belum ada progres produksi supplier.</p>
                        ) : (
                            <dl className="grid gap-2 text-sm">
                                <div><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Kuantitas</dt><dd>{formatTrackingQuantity(base.batch.quantity, unit)}</dd></div>
                                <div><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Estimasi Selesai</dt><dd>{formatTrackingDate(base.batch.planned_finish_date)}</dd></div>
                                <div><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Selesai aktual (supplier)</dt><dd>{formatTrackingDate(base.batch.actual_finish_date)}</dd></div>
                                <div><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Catatan kendala supplier</dt><dd className="whitespace-pre-wrap break-words">{base.batch.blocker_note ?? "—"}</dd></div>
                            </dl>
                        )}
                        <div className="flex justify-end"><Button type="button" variant="outline" disabled={locked} onClick={() => requestOpenChange(false)}>Tutup</Button></div>
                    </div>
                ) : (
                    <>
                        {base.batch?.check_required === true && (
                            <Alert role="status">
                                <AlertDescription>
                                    Dimulai otomatis dari pembayaran {formatDayText(dateInputValue(base.batch.actual_start_date) || null)}. Periksa lalu simpan.
                                </AlertDescription>
                            </Alert>
                        )}
                        {stale && <TrackingStaleNotice reloading={reloading} reloadError={reloadError} onReload={() => void reload()} />}
                        {uncertain && (
                            <Alert role="alert">
                                <AlertDescription className="flex flex-col items-start gap-2">
                                    <span>Hasil belum pasti. Muat ulang untuk memeriksa batch sebelum menyimpan lagi. Form ini tidak dapat ditutup sebelum itu.</span>
                                    {reloadError !== null && <span className="text-destructive">{reloadError}</span>}
                                    <Button type="button" variant="outline" size="sm" disabled={reloading} onClick={() => void reload()}>Muat ulang</Button>
                                </AlertDescription>
                            </Alert>
                        )}

                        <Form methods={form} onSubmit={submit} noValidate className="space-y-4">
                            <fieldset disabled={locked || uncertain} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
                                <InputForm
                                    control={form.control}
                                    name="quantity"
                                    label={`Kuantitas${unit ? ` (${unit})` : ""}`}
                                    inputMode="decimal"
                                    autoComplete="off"
                                    disabled={locked}
                                    error={form.formState.errors.quantity}
                                />
                                {adding && unallocated > 0 && <p className="-mt-2 text-[11px] text-muted-foreground">Belum dialokasikan {formatTrackingQuantity(unallocated, unit)}.</p>}
                                {/* BR35 per batch: the start is set by the system: text, never a date input. */}
                                <div className="space-y-1.5">
                                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Mulai Produksi</p>
                                    <p className="text-sm tabular-nums">{base.batch?.planned_start_date ? formatDayText(dateInputValue(base.batch.planned_start_date)) : "Mulai saat disimpan"}</p>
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
                                    <p className="text-sm tabular-nums">
                                        {formatDayText(productionEstimatedFinish(base.batch?.planned_start_date ? dateInputValue(base.batch.planned_start_date) : todayInJakarta(), days))}
                                    </p>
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

                            <div className="mt-2 flex items-center justify-between gap-2">
                                <div>
                                    {canRemove && (
                                        <Can perm={TRACKING_WRITE}>
                                            <Button type="button" variant="outline" className="text-destructive" disabled={locked || reloading || stale || uncertain} onClick={() => setConfirmingDelete(true)}>Hapus Batch</Button>
                                        </Can>
                                    )}
                                </div>
                                <div className="flex items-center gap-2">
                                    <Button type="button" variant="outline" disabled={locked || uncertain} onClick={() => requestOpenChange(false)}>Batal</Button>
                                    <Can perm={TRACKING_WRITE}>
                                        <Button type="submit" variant="success" disabled={locked || reloading || stale || uncertain}>{create.isPending || update.isPending ? "Menyimpan..." : "Simpan"}</Button>
                                    </Can>
                                </div>
                            </div>
                        </Form>
                        <ConfirmDialog
                            open={confirmingDelete}
                            onOpenChange={setConfirmingDelete}
                            variant="destructive"
                            title={`Hapus ${label}?`}
                            description="Kuantitas batch kembali menjadi belum dialokasikan."
                            confirmLabel="Hapus"
                            isPending={remove.isPending}
                            onConfirm={removeBatch}
                        />
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}
