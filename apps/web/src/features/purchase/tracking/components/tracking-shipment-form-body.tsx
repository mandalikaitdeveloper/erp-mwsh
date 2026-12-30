import { useEffect, useRef, useState, type FormEvent } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type Resolver } from "react-hook-form";
import { useSetAtom } from "jotai";
import {
    PURCHASE_TRACKING_ERROR_CODE,
    type ResponsePurchaseTrackingDetailDTO,
    type ResponsePurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { setNotificationAtom } from "@/shared/store";
import { useFormTrackingShipment, type TrackingShipmentAttemptSlot } from "../use.tracking";
import { Can } from "@/components/auth/can";
import { TRACKING_WRITE, useTrackingDocumentAccess, useTrackingWriteAccess } from "../tracking-access";
import { useDestinationWarehouseOptions } from "@/features/qc/incoming/use.incoming";
import { applyTrackingApiError } from "../tracking-form-errors";
import { WAREHOUSE_MAIN_NOT_SET_MESSAGE, isQcDestinationNotAllowedError, isWarehouseMainNotSetError } from "../tracking-errors";
import {
    changesExistingDate,
    dateInputValue,
    shipmentEtaView,
    shipmentShipDay,
    shipmentSheetItems,
    shipmentTransitDaysAvailable,
    shipmentFieldForApiPath,
    shipmentFormDefaults,
    shipmentFormSchema,
    shipmentFormToCreateRequest,
    shipmentFormToUpdateRequest,
    shipmentFormWithAttempt,
    splitShipmentDocuments,
    type ShipmentFormValues,
} from "../tracking-form.schema";
import { TrackingRefreshNotice } from "./tracking-refresh-notice";
import { TrackingShipmentDateField } from "./tracking-shipment-date-field";
import { TrackingShipmentDocuments } from "./tracking-shipment-documents";
import { TrackingShipmentItems } from "./tracking-shipment-items";
import { TrackingShipmentSummary } from "./tracking-shipment-summary";
import { TRACKING_RELOAD_FAILED_MESSAGE, TrackingStaleNotice } from "./tracking-stale-notice";
import { TRACKING_LEGACY_ETA_LABEL as LEGACY_ETA_LABEL, TRACKING_TRANSPORT_OPTIONS } from "../tracking.labels";
import { formatTrackingDay } from "../tracking-format";
import { TrackingShipmentUncertainFooter, TrackingShipmentUncertainNotice, trackingShipmentFailureMessage, trackingShipmentOutcomeDescription, trackingShipmentSavedMessage as savedMessage } from "./tracking-shipment-outcome";
import { TrackingShipmentCloseDialog } from "./tracking-shipment-close-dialog";

export const RECEIVED_NOTE = "Sudah diterima QC. Hanya Metode, No. Referensi / BL, dan Catatan yang dapat diubah.";
const REFERENCE_HINT = "Isi nomor BL bila ada. Nomor ini bisa dicari di PO Tracking dan PO Delivery.";

export type Loaded = { detail: ResponsePurchaseTrackingDetailDTO; shipment: ResponsePurchaseTrackingShipmentDTO | null };

export type TrackingShipmentFormBodyProps = {
    poSlug: string;
    shipmentSlug?: string;
    /** BR38: the item `Kirim` was pressed on. A new shipment opens with this item filled at its shippable quantity. */
    prefillItemSlug?: string;
    /** The attempt slot of the page: the sheet reads its pending command from it and never owns one. */
    slot: TrackingShipmentAttemptSlot;
    /** Another shipment of this PO holds the pending save: this one is shown read-only and cannot be saved. */
    otherAttemptPending: boolean;
    onRefreshResult: (fresh: boolean) => void;
    /** Live records. Capabilities and "Sisa dapat dikirim" follow them; the form base does not. */
    detail: ResponsePurchaseTrackingDetailDTO;
    shipment: ResponsePurchaseTrackingShipmentDTO | null;
    /** Refetches the detail and the shipment and returns the fresh records. Rejects when a refetch fails. */
    onReload: () => Promise<Loaded>;
    /** A temporary failure of the latest background read: the cached records and the draft stay, with a retry notice. */
    refreshFailed: boolean;
    /** Retries the failed read. The form and its draft are not reset. */
    onRetryRefresh: () => void;
    /** A retry is running: the action stays disabled. */
    retrying: boolean;
    open: boolean;
    onOpenChange: (open: boolean) => void;
};

export function TrackingShipmentFormBody({ poSlug, shipmentSlug, prefillItemSlug, slot, otherAttemptPending, onRefreshResult, detail, shipment, onReload, refreshFailed, onRetryRefresh, retrying, open, onOpenChange }: TrackingShipmentFormBodyProps) {
    const { create, update } = useFormTrackingShipment({ poSlug, shipmentSlug, slot, onRefreshResult });
    const opener = useRef<HTMLElement | null>(null);
    const submitting = useRef(false);
    // Set when the user chose to leave: after a successful save, or through the discard confirmation.
    const allowClose = useRef(false);
    const closing = useRef(false);
    const notify = useSetAtom(setNotificationAtom);
    // The base of this edit: the shipment revision a save is sent against and the items the rows were built from.
    // It changes only after a successful explicit reload, never because a background refetch brought newer data.
    const [base, setBase] = useState<Loaded>({ detail, shipment });
    const [stale, setStale] = useState(false);
    const [reloading, setReloading] = useState(false);
    const [reloadError, setReloadError] = useState<string | null>(null);
    const [confirmDiscard, setConfirmDiscard] = useState(false);
    const [checkingData, setCheckingData] = useState(false);

    const writable = useTrackingWriteAccess(detail.capabilities);
    const mode = detail.capabilities.mode;
    const isNew = base.shipment === null;
    // A new shipment is added to an active PO only. A completed PO allows corrections of an existing shipment.
    const readOnly = !writable || (isNew && mode !== "EDIT") || otherAttemptPending;
    // After `Terima Fisik` the items, dates, destination, and documents lock; only the method, the reference, and
    // the note stay editable (shipment-arrival BR6).
    const liveShipment = shipment ?? base.shipment;
    const received = liveShipment !== null && (liveShipment.is_received ?? liveShipment.arrived_on !== null);
    const correction = mode === "CORRECTION";
    const { canSend } = useTrackingDocumentAccess(detail.category);
    // BR36: an unreceived shipment is saved with a document. Without the document keys it can never save; the group says why.
    const noDocumentAccess = !canSend && !received;
    const warehouses = useDestinationWarehouseOptions({ enabled: open && canSend && writable });
    const saving = create.isSaving || update.isSaving;
    const outcome = isNew ? create : update;
    const uncertain = outcome.status === "uncertain" || outcome.resending;
    // The live shipment moved to a newer revision than the one this draft was built on (another user saved). That is a
    // conflict: the draft stays, Simpan is blocked, and only an explicit reload recalculates against the new data.
    const liveConflict = base.shipment !== null && shipment !== null && shipment.revision !== base.shipment.revision;
    // While the save outcome is uncertain the form stays as the attempt sent it: no conflict notice, no reload.
    const isStale = !uncertain && (stale || liveConflict);
    const locked = saving || uncertain || readOnly || reloading;

    // The pending command this sheet was opened on (a restored sheet), read once from the slot of the page.
    const [restoredAttempt] = useState(() => outcome.attempt);
    // A restored sheet closes when its own command is confirmed by the send that ran elsewhere. Its form would
    // otherwise offer the same shipment again with a new key. Only the sheet restored on that key closes.
    const restoredKey = restoredAttempt?.key ?? null;
    const committedKey = slot.committedKey;
    useEffect(() => {
        if (restoredKey !== null && committedKey === restoredKey && !closing.current) onOpenChange(false);
    }, [restoredKey, committedKey, onOpenChange]);

    // BR10: only an active Packing List file counts. A legacy Surat Jalan file never satisfies the minimum.
    const storedDocumentCount = (base.shipment?.documents ?? []).filter((entry) => entry.document_type === "PACKING_LIST").length;
    const resolver: Resolver<ShipmentFormValues> = async (values, context, options) => {
        const result = await zodResolver(shipmentFormSchema({ requireNote: correction, saved: base.shipment, storedDocumentCount, received }))(values, context, options);
        const transportError = result.errors.transport_method;
        if (transportError) {
            if (values.transport_choice === "OTHER") result.errors.other_transport_method = transportError;
            else result.errors.transport_choice = transportError;
            delete result.errors.transport_method;
        }
        return result;
    };
    // A restored sheet shows the pending payload. The saved shipment stays the base of the dirty check, so a form that
    // unlocks after a rejected resend still asks before it drops what the user entered.
    const baseValues = shipmentFormDefaults(base.shipment, base.detail.items, prefillItemSlug);
    // The restored form holds the body and the Packing List files of the pending attempt.
    const [restoredValues] = useState(() => {
        const command = restoredAttempt?.payload;
        if (command === undefined) return undefined;
        const { body, packing_list_files } = command.variables;
        return shipmentFormWithAttempt(baseValues, body, { packing_list_files });
    });
    const form = useForm<ShipmentFormValues>({
        resolver,
        defaultValues: baseValues,
        values: restoredValues,
        resetOptions: { keepDefaultValues: true },
    });

    // Read during render: the form only tracks a flag that is read here.
    const isDirty = form.formState.isDirty;
    const watched = form.watch();
    // BR12: the note is required when a save changes an existing ship date or ETA, and for every change of a completed PO.
    const noteRequired = correction || changesExistingDate(watched, base.shipment);
    // BR26: the ETA is read-only text, computed from the ship date and the transit days.
    const etaView = shipmentEtaView(watched, base.shipment);
    const shipDay = shipmentShipDay(base.shipment);

    const requestOpenChange = (nextOpen: boolean) => {
        if (nextOpen) { onOpenChange(true); return; }
        if (saving || submitting.current || closing.current) return;
        if (uncertain) { closing.current = true; setConfirmDiscard(true); return; }
        if (isDirty && !readOnly && !allowClose.current) { setConfirmDiscard(true); return; }
        onOpenChange(false);
    };
    // An error on the whole item list is stored under `root` when the rows register their own fields.
    const itemsErrors = form.formState.errors.items;
    const itemsError = itemsErrors?.message ?? itemsErrors?.root?.message;

    // The detail replaces this page in the history, so the back button never reopens a finished form.
    const done = (message: string) => {
        notify({ title: "PO Tracking", message });
        allowClose.current = true;
        onOpenChange(false);
    };
    const fail = (error: ApiClientError, submittedSlugs: readonly string[]) => {
        if (error.status === 409 && apiErrorCode(error) === PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION) {
            // The conflict notice belongs to the writable form. A read-only sheet shows the message instead.
            if (readOnly) form.setError("root", { message: error.message });
            else setStale(true);
            return;
        }
        // BR13, BR34: no main holder answers 409 before any write. The sheet stays open with its data and the fixed text.
        if (isWarehouseMainNotSetError(error)) {
            form.setError("root", { message: WAREHOUSE_MAIN_NOT_SET_MESSAGE });
            return;
        }
        // BR13: a destination that is not allowed belongs to the destination field, with or without validation details.
        if (isQcDestinationNotAllowedError(error) && !readOnly) {
            form.setError("destination_warehouse_slug", { type: "server", message: error.message });
            return;
        }
        // A read-only sheet renders no field: every detail of the rejection goes to the form-level message.
        applyTrackingApiError(error, form.setError, (path) => (readOnly ? null : shipmentFieldForApiPath(path, submittedSlugs, form.getValues("items"), form.getValues("transport_choice"))));
    };

    const send = async (values: ShipmentFormValues) => {
        if (locked || isStale) {
            submitting.current = false;
            return;
        }
        // The guard is released when the request settles, not when validation ends.
        try {
        // A refused send (`sent: false`) shows no success: the outcome notice or the failure message tells why.
        const files = splitShipmentDocuments(values.documents);
        // D4: the web sends no `sj_files`.
        const withFiles = files.packing_list_files.length > 0 ? { packing_list_files: files.packing_list_files } : {};
        if (base.shipment === null) {
            const body = shipmentFormToCreateRequest(values);
            const sent = await create.submit({ poSlug, body, ...withFiles });
            if (sent.sent) done(savedMessage(sent.response));
            return;
        }
        const body = shipmentFormToUpdateRequest(values, base.shipment);
        if (body === null) {
            form.setError("root", { message: "Minimal satu data pengiriman harus diubah" });
            submitting.current = false;
            return;
        }
        const slug = base.shipment.slug;
        const sent = await update.submit({ poSlug, shipmentSlug: slug, body, ...withFiles });
        if (sent.sent) done(savedMessage(sent.response));
        } catch {
            // A confirmed rejection is held by the slot and shown below, also when this sheet was closed meanwhile.
        } finally {
            submitting.current = false;
        }
    };

    const resend = async () => {
        if (!uncertain || !outcome.canResend || submitting.current || closing.current) return;
        submitting.current = true;
        try {
            const sent = await outcome.resend();
            if (sent.sent) done(savedMessage(sent.response));
        } catch {
            // The slot holds the answer: a block hides Kirim Ulang, a listed post-replay code is shown below, and any
            // other rejection stays uncertain with its message.
        } finally {
            submitting.current = false;
        }
    };

    // A confirmed rejection (a resend answered with a listed post-replay code, or the first send rejected for sure), also
    // one that arrived while this sheet was closed: the sheet that is mounted shows it. Validation details go to the
    // fields of the draft, other messages to the form, the form unlocks with the pending payload, then the slot is freed.
    const rejection = outcome.postReplayRejection ?? outcome.firstSendFailure;
    const rejectionKey = rejection?.key;
    const [shownRejectionKey, setShownRejectionKey] = useState<string | null>(null);
    useEffect(() => {
        if (rejection === null) return;
        const { payload } = rejection.attempt;
        const submittedSlugs = (payload.variables.body.items ?? []).map((entry) => entry.po_item_slug);
        fail(rejection.error, submittedSlugs);
        setShownRejectionKey(rejection.key);
    }, [rejectionKey]);
    // The slot is freed in the effect after the render that holds the message, never before the user can see it.
    useEffect(() => {
        if (shownRejectionKey === null) return;
        outcome.acknowledge(shownRejectionKey);
        setShownRejectionKey(null);
    }, [shownRejectionKey]);

    const checkData = async () => {
        setCheckingData(true);
        try { await outcome.checkData(); } finally { setCheckingData(false); }
    };

    const outcomeDescription = trackingShipmentOutcomeDescription(outcome.reloadError, outcome.error);
    // A failure without a server answer (the session changed, or an unexpected error) that no field or notice shows.
    const failureMessage = outcome.status === "failure" ? trackingShipmentFailureMessage(outcome.error) : null;

    // The guard is a ref, set before the asynchronous validation: two quick submits in one render cannot both pass, and
    // a create cannot be sent twice with two different payloads (two keys, two shipments).
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (submitting.current || locked || isStale) return;
        submitting.current = true;
        void form.handleSubmit(send, () => { submitting.current = false; })(event);
    };

    // Explicit reload: the fresh records replace the base and the form only when every refetch succeeds. A failure keeps
    // the draft, the base revision and the retry action.
    const reload = async () => {
        if (uncertain) return;
        setReloading(true);
        setReloadError(null);
        try {
            const fresh = await onReload();
            setBase(fresh);
            form.reset(shipmentFormDefaults(fresh.shipment, fresh.detail.items, prefillItemSlug));
            setStale(false);
        } catch {
            setReloadError(TRACKING_RELOAD_FAILED_MESSAGE);
        } finally {
            setReloading(false);
        }
    };

    return (
        <Sheet open={open} onOpenChange={requestOpenChange}>
            <SheetContent
                onOpenAutoFocus={() => {
                    opener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
                }}
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    const target = opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>("[data-tracking-focus-fallback]");
                    target?.focus();
                }}
                className={cn(
                    "w-full gap-0 overflow-clip bg-card p-0 sm:max-w-3xl [&>button]:right-1 [&>button]:top-1 [&>button]:grid [&>button]:size-11 [&>button]:place-items-center",
                    import.meta.env.DEV && "[&_[data-slot=sheet-footer]]:pr-16",
                )}
            >
                <SheetHeader className="gap-1 border-b px-4 py-3 pr-12 sm:pl-5">
                    <SheetTitle className="text-base font-semibold text-foreground [overflow-wrap:anywhere] sm:text-lg">{readOnly ? "Lihat Pengiriman" : isNew ? "Tambah Pengiriman" : "Ubah Pengiriman"} · {detail.po_number ?? detail.slug}</SheetTitle>
                    <SheetDescription className="text-xs">{readOnly ? (isNew ? "Pengiriman baru tidak dapat ditambahkan pada PO ini." : "Hanya baca") : isNew ? "Catat pengiriman baru dari supplier." : correction ? "PO sudah selesai. Perubahan membutuhkan catatan koreksi." : "Ubah data pengiriman."}</SheetDescription>
                </SheetHeader>

            {readOnly && !uncertain ? (
                <>
                <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:px-5">
                    {refreshFailed && <TrackingRefreshNotice onRetry={onRetryRefresh} disabled={retrying} />}
                    {isNew ? <p className="text-sm text-muted-foreground">Pengiriman baru tidak dapat ditambahkan pada PO ini.</p> : <TrackingShipmentSummary shipment={shipment} items={detail.items} />}
                    {/* A confirmed rejection (for example PO_NOT_EDITABLE after the PO became read-only) stays visible here too. */}
                    {form.formState.errors.root && <p role="alert" className="mt-3 text-sm text-destructive">{form.formState.errors.root.message}</p>}
                </div>
                <SheetFooter className="flex-row justify-end border-t px-4 py-3 sm:px-5 max-lg:[&_button]:h-11"><Button type="button" variant="outline" onClick={() => requestOpenChange(false)}>Tutup</Button></SheetFooter>
                </>
            ) : (
                <Form methods={form} onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
                    <div className="relative min-h-0 flex-1 space-y-4 overflow-y-auto p-4 [overflow-wrap:anywhere] sm:px-5">
                    {refreshFailed && <TrackingRefreshNotice onRetry={onRetryRefresh} disabled={retrying} />}
                    {/* A reader cannot save, so the conflict notice only applies to a writable form. */}
                    {isStale && <TrackingStaleNotice reloading={reloading} reloadError={reloadError} onReload={() => void reload()} />}
                    {uncertain && <TrackingShipmentUncertainNotice description={outcomeDescription} checking={checkingData} onCheckData={() => void checkData()} />}
                    {received && <p role="note" className="rounded-md border border-border bg-muted/50 p-3 text-sm text-muted-foreground">{RECEIVED_NOTE}</p>}
                    <fieldset disabled={locked} className="m-0 min-w-0 space-y-4 border-0 p-0 [&_label]:text-xs [&_label]:font-medium [&_label]:normal-case max-lg:[&_input]:min-h-11 max-lg:[&_button[role=combobox]]:min-h-11 max-lg:[&_button[aria-haspopup=dialog]]:min-h-11 [&_span.uppercase]:normal-case [&_span.uppercase]:text-xs [&_span.uppercase]:font-medium">
                        <h2 className="mb-3 text-base font-semibold">Pengiriman</h2>
                        <div className="grid min-w-0 grid-cols-1 items-start gap-3 sm:grid-cols-2 [&>div]:min-w-0">
                            <SelectForm control={form.control} name="transport_choice" label="Metode" required disabled={locked} options={TRACKING_TRANSPORT_OPTIONS.map((option) => ({ ...option }))} error={form.formState.errors.transport_choice} />
                            {watched.transport_choice === "OTHER" && <InputForm control={form.control} name="other_transport_method" label="Metode lainnya" required disabled={locked} maxLength={30} error={form.formState.errors.other_transport_method} />}
                            <InputForm control={form.control} name="reference" label="No. Referensi / BL" description={REFERENCE_HINT} maxLength={100} error={form.formState.errors.reference} />
                            {/* BR39: a date picker until `Terima Fisik`. Old data without a ship date stays text. */}
                            <TrackingShipmentDateField
                                control={form.control}
                                editable={!received && (isNew || shipDay !== "")}
                                textDay={shipDay}
                                minDay={dateInputValue(detail.po_date)}
                                disabled={locked}
                                error={form.formState.errors.shipped_on}
                            />
                            {shipmentTransitDaysAvailable(base.shipment) ? (
                                <InputForm
                                    control={form.control}
                                    name="transit_days"
                                    label="Lama Pengiriman (hari)"
                                    inputMode="numeric"
                                    maxLength={3}
                                    disabled={received}
                                    aria-invalid={form.formState.errors.transit_days ? true : undefined}
                                    error={form.formState.errors.transit_days}
                                />
                            ) : (
                                <div className="space-y-1.5">
                                    <span className="block text-xs font-medium text-muted-foreground">Lama Pengiriman (hari)</span>
                                    <p className="text-sm text-muted-foreground">Pengiriman lama tanpa tanggal kirim: lama pengiriman tidak dapat diisi.</p>
                                </div>
                            )}
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border bg-background px-3 py-2 sm:col-span-2">
                                <span className="block text-xs font-medium text-muted-foreground">ETA</span>
                                <p data-testid="shipment-eta" className="flex flex-wrap items-center text-sm font-semibold tabular-nums">
                                    {etaView.date === "" ? "—" : formatTrackingDay(etaView.date)}
                                    {etaView.legacy && <>{" "}<span className="ml-1 text-muted-foreground">{LEGACY_ETA_LABEL}</span></>}
                                </p>
                                <p className="text-xs text-muted-foreground">ETA dihitung dari tanggal kirim dan lama pengiriman. Jika belum tiba setelah ETA, pengiriman terlambat.</p>
                            </div>
                        </div>

                        <section aria-label="Item pengiriman" className="flex min-w-0 flex-col gap-3 border-t pt-4">
                            <h2 className="text-base font-semibold">Item PO</h2>
                            <TrackingShipmentItems
                                control={form.control}
                                items={shipmentSheetItems(base.detail.items, base.shipment)}
                                liveItems={detail.items}
                                savedShipment={base.shipment}
                                rowSlugs={watched.items.map((entry) => entry.po_item_slug)}
                                isStale={isStale}
                                disabled={locked || received}
                                destinations={canSend ? { shipmentDestination: watched.destination_warehouse_slug, rmOptions: warehouses.options, fgOptions: warehouses.finishGoodsOptions } : null}
                            />
                            {itemsError && <p role="alert" className="text-sm text-destructive">{itemsError}</p>}
                        </section>

                        <TrackingShipmentDocuments form={form} category={detail.category} saved={liveShipment} warehouses={warehouses} locked={received} disabled={locked} />

                        <div className="flex flex-col gap-1">
                            <TextareaForm
                                control={form.control}
                                name="note"
                                label="Catatan"
                                required={noteRequired}
                                maxLength={500}
                                placeholder="Tulis catatan pengiriman"
                                error={form.formState.errors.note}
                            />
                            <p className="text-xs text-muted-foreground">Wajib jika Tanggal Kirim atau Lama Pengiriman diubah. Catatan menjadi alasan revisi ETA.</p>
                        </div>
                    </fieldset>

                    {form.formState.errors.root && <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>}
                    {failureMessage && <p role="alert" className="text-sm text-destructive">{failureMessage}</p>}

                    </div>
                    {uncertain ? (
                        <TrackingShipmentUncertainFooter saving={saving} canResend={outcome.canResend} onCancel={() => requestOpenChange(false)} onResend={() => void resend()} />
                    ) : (
                        <SheetFooter className="flex-row justify-end border-t px-4 py-3 sm:px-5 max-lg:[&_button]:h-11">
                            <Button type="button" variant="outline" disabled={saving} onClick={() => requestOpenChange(false)}>Batal</Button>
                            <Can perm={TRACKING_WRITE}><Button type="submit" variant="success" disabled={saving || reloading || isStale || noDocumentAccess}>{saving ? "Menyimpan..." : "Simpan"}</Button></Can>
                        </SheetFooter>
                    )}
                </Form>
            )}

            <TrackingShipmentCloseDialog
                open={confirmDiscard}
                uncertain={uncertain}
                onOpenChange={(next) => { setConfirmDiscard(next); if (!next) closing.current = false; }}
                onConfirm={() => {
                    // A send that is still running cannot be discarded: its key and payload stay with the page.
                    if (uncertain && !outcome.discard()) { closing.current = false; setConfirmDiscard(false); return; }
                    allowClose.current = true; closing.current = false; setConfirmDiscard(false); onOpenChange(false);
                }}
            />
            </SheetContent>
        </Sheet>
    );
}
