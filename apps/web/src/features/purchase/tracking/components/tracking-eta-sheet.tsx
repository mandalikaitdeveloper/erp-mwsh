import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import {
    PURCHASE_TRACKING_ERROR_CODE,
    type ResponsePurchaseTrackingEtaDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { ApiClientError, ApiOutcomeUnknownError, apiErrorCode } from "@/lib/api";
import { setNotificationAtom } from "@/shared/store";
import { TRACKING_WRITE } from "../tracking-access";
import { applyTrackingApiError } from "../tracking-form-errors";
import { formatTrackingNumericDate } from "../tracking-format";
import { etaFieldForApiPath, etaFormDefaults, etaFormSchema, etaFormToRequest, etaPreviewDate, type EtaFormValues } from "../tracking-eta-form.schema";
import { useFormTrackingPoEta, type TrackingPoEtaTarget, type TrackingPoEtaVariables } from "../use.tracking";
import { TrackingShipmentCloseDialog } from "./tracking-shipment-close-dialog";
import { TrackingShipmentUncertainFooter, TrackingShipmentUncertainNotice, trackingShipmentOutcomeDescription } from "./tracking-shipment-outcome";
import { TRACKING_RELOAD_FAILED_MESSAGE } from "./tracking-stale-notice";

const ETA_FAILED_MESSAGE = "ETA PO gagal disimpan. Coba lagi.";
const UNCERTAIN_CLOSE_HINT = "Periksa ETA PO di halaman ini sebelum menyimpan lagi.";
export const TRACKING_ETA_STALE_MESSAGE = "ETA sudah diubah pengguna lain. Muat ulang untuk melihat ETA terbaru.";

export type TrackingEtaSheetProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    restoreFocus?: () => void;
    poSlug: string;
    poNumber: string;
    /** The PO date of the detail: `ETA PO baru` counts the entered days from it. */
    poDate: Date;
    /** The ETA block as shown when the panel opened. Its version stays the base of a save until a reload succeeds. */
    eta: ResponsePurchaseTrackingEtaDTO;
    /** Refetches the detail and returns its ETA block. Rejects when the refetch fails. */
    onReload?: () => Promise<ResponsePurchaseTrackingEtaDTO | null>;
};

/** Side panel `Ubah ETA` (ui.md → `Ubah ETA` side panel, DS-F04). It holds the attempt while it is mounted: closing it drops a pending save. */
export function TrackingEtaSheet({ open, onOpenChange, poSlug, poNumber, poDate, eta, onReload, restoreFocus }: TrackingEtaSheetProps) {
    const slot = useCommandAttemptSlot<TrackingPoEtaVariables, string, TrackingPoEtaTarget>();
    const outcome = useFormTrackingPoEta({ poSlug, slot });
    const notify = useSetAtom(setNotificationAtom);
    const submitting = useRef(false);
    const [base, setBase] = useState(eta);
    const [stale, setStale] = useState(false);
    const [notRevisable, setNotRevisable] = useState<string | null>(null);
    const [reloading, setReloading] = useState(false);
    const [reloadError, setReloadError] = useState<string | null>(null);
    const [confirmClose, setConfirmClose] = useState(false);
    const [checkingData, setCheckingData] = useState(false);
    const saving = outcome.isSaving;
    // While the outcome is uncertain the form stays as the attempt sent it (FS12, DS-M07).
    const uncertain = outcome.status === "uncertain" || outcome.resending;
    const locked = saving || uncertain;

    const hasEta = base.po_eta_date !== null;
    const currentDays = base.po_eta_lead_days ?? null;
    // BR8: a reason is required when the PO already has a PO ETA.
    const schema = useMemo(() => etaFormSchema({ requireReason: hasEta, currentDays }), [hasEta, currentDays]);
    const form = useForm<EtaFormValues>({ resolver: zodResolver(schema), defaultValues: etaFormDefaults(eta.po_eta_lead_days) });
    // Read during render so the form state proxy subscribes to it.
    const { isDirty } = form.formState;
    const preview = etaPreviewDate(poDate, form.watch("lead_time_days"));
    const daysFromPo = currentDays === null ? "" : ` (${currentDays} hari dari tanggal PO ${formatTrackingNumericDate(poDate)})`;

    const done = () => {
        notify({ title: "PO Tracking", message: "ETA PO diubah." });
        onOpenChange(false);
    };

    const fail = (error: ApiClientError) => {
        const code = apiErrorCode(error);
        if (error.status === 409 && code === PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION) {
            setStale(true);
            return;
        }
        if (error.status === 409 && code === PURCHASE_TRACKING_ERROR_CODE.ETA_NOT_REVISABLE) {
            setNotRevisable(error.message);
            return;
        }
        applyTrackingApiError(error, form.setError, etaFieldForApiPath);
    };

    const send = async (values: EtaFormValues) => {
        if (locked || stale || notRevisable !== null) {
            submitting.current = false;
            return;
        }
        try {
            const sent = await outcome.submit({ poSlug, body: etaFormToRequest(values, base.version) });
            if (sent.sent) done();
        } catch {
            // The slot holds the answer: a confirmed rejection is shown below, an uncertain one shows the notice.
        } finally {
            submitting.current = false;
        }
    };

    const resend = async () => {
        if (!uncertain || !outcome.canResend || submitting.current) return;
        submitting.current = true;
        try {
            const sent = await outcome.resend();
            if (sent.sent) done();
        } catch {
            // The slot holds the answer: a listed post-replay code is shown below, any other rejection stays uncertain.
        } finally {
            submitting.current = false;
        }
    };

    // A confirmed rejection goes to the fields and the panel, the form unlocks with the pending payload, then the slot is freed.
    const rejection = outcome.postReplayRejection ?? outcome.firstSendFailure;
    const rejectionKey = rejection?.key;
    const [shownRejectionKey, setShownRejectionKey] = useState<string | null>(null);
    useEffect(() => {
        if (rejection === null) return;
        fail(rejection.error);
        setShownRejectionKey(rejection.key);
    }, [rejectionKey]);
    useEffect(() => {
        if (shownRejectionKey === null) return;
        outcome.acknowledge(shownRejectionKey);
        setShownRejectionKey(null);
    }, [shownRejectionKey]);

    // The guard is a ref, set before the asynchronous validation: two quick submits cannot both pass.
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (submitting.current || locked || stale || notRevisable !== null) return;
        submitting.current = true;
        void form.handleSubmit(send, () => { submitting.current = false; })(event);
    };

    const checkData = async () => {
        setCheckingData(true);
        try { await outcome.checkData(); } finally { setCheckingData(false); }
    };

    // The fresh ETA block replaces the base only when the refetch succeeds; the draft stays in both cases.
    const reload = async () => {
        if (onReload === undefined) return;
        setReloading(true);
        setReloadError(null);
        try {
            const fresh = await onReload();
            if (fresh !== null) setBase(fresh);
            setStale(false);
            setNotRevisable(null);
        } catch {
            setReloadError(TRACKING_RELOAD_FAILED_MESSAGE);
        } finally {
            setReloading(false);
        }
    };

    // A save in flight cannot be dismissed. An uncertain save asks first; a changed form asks "Buang perubahan?" (DS-O05).
    const requestOpenChange = (next: boolean) => {
        if (next) { onOpenChange(true); return; }
        if (saving || submitting.current) return;
        if (uncertain || isDirty) { setConfirmClose(true); return; }
        onOpenChange(false);
    };

    // A failure without a server answer (the session changed, or an unexpected error) that no field or notice shows.
    const failureError = outcome.status === "failure" ? outcome.error : null;
    const failureMessage = failureError === null || failureError instanceof ApiClientError
        ? null
        : failureError instanceof ApiOutcomeUnknownError && failureError.reason === "identity" ? "Sesi berubah. Muat ulang halaman." : ETA_FAILED_MESSAGE;

    return (
        <Sheet open={open} onOpenChange={requestOpenChange}>
            <SheetContent
                className="w-full gap-0 overflow-hidden p-0 sm:max-w-md"
                closeLabel="Tutup"
                onCloseAutoFocus={event => {
                    if (!restoreFocus) return;
                    event.preventDefault();
                    restoreFocus();
                }}
            >
                <SheetHeader className="border-b border-border p-4 pr-12">
                    <SheetTitle className="text-base font-bold text-foreground">Ubah ETA · {poNumber}</SheetTitle>
                    <SheetDescription>{`ETA saat ini: ${hasEta ? `${formatTrackingNumericDate(base.po_eta_date)}${daysFromPo}` : "Belum ada"}`}</SheetDescription>
                </SheetHeader>
                <Form methods={form} onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
                    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
                        {stale && (
                            <Alert variant="warning">
                                <AlertDescription className="flex flex-col items-start gap-2">
                                    <span className="font-semibold">{TRACKING_ETA_STALE_MESSAGE}</span>
                                    {reloadError && <span>{reloadError}</span>}
                                    {onReload && <Button type="button" size="sm" variant="outline" disabled={reloading} onClick={() => void reload()}>{reloading ? "Memuat ulang..." : "Muat Ulang"}</Button>}
                                </AlertDescription>
                            </Alert>
                        )}
                        {notRevisable !== null && (
                            <Alert variant="destructive">
                                <AlertDescription>{notRevisable}</AlertDescription>
                            </Alert>
                        )}
                        {uncertain && <TrackingShipmentUncertainNotice description={trackingShipmentOutcomeDescription(outcome.reloadError, outcome.error)} checking={checkingData} onCheckData={() => void checkData()} />}
                        <fieldset disabled={locked} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
                            <div className="space-y-1">
                                <InputForm
                                    control={form.control}
                                    name="lead_time_days"
                                    label="Lead time (hari)"
                                    type="number"
                                    numberAsString
                                    inputMode="numeric"
                                    min={0}
                                    max={365}
                                    step={1}
                                    required
                                    error={form.formState.errors.lead_time_days}
                                />
                                {preview !== null && <p className="text-xs text-muted-foreground">{`ETA PO baru: ${formatTrackingNumericDate(preview)}`}</p>}
                            </div>
                            <TextareaForm
                                control={form.control}
                                name="reason"
                                label="Alasan perubahan"
                                required={hasEta}
                                maxLength={500}
                                placeholder="Contoh: Keterlambatan pengiriman"
                                error={form.formState.errors.reason}
                            />
                        </fieldset>
                        <p className="text-xs text-muted-foreground">
                            Riwayat ETA lama tetap tersimpan.{base.initial_eta_date !== null && ` ETA Awal ${formatTrackingNumericDate(base.initial_eta_date)} tidak berubah.`}
                        </p>
                        {form.formState.errors.root && <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>}
                        {failureMessage && <p role="alert" className="text-sm text-destructive">{failureMessage}</p>}
                    </div>
                    {uncertain ? (
                        <TrackingShipmentUncertainFooter saving={saving} canResend={outcome.canResend} onCancel={() => requestOpenChange(false)} onResend={() => void resend()} />
                    ) : (
                        <SheetFooter className="border-t border-border p-4 sm:flex-row sm:justify-end">
                            <Button type="button" variant="outline" disabled={saving} onClick={() => requestOpenChange(false)}>Batal</Button>
                            <Can perm={TRACKING_WRITE}>
                                <Button type="submit" variant="success" disabled={saving || reloading || stale || notRevisable !== null}>{saving ? "Menyimpan..." : "Simpan"}</Button>
                            </Can>
                        </SheetFooter>
                    )}
                </Form>
            </SheetContent>
            <TrackingShipmentCloseDialog
                open={confirmClose}
                uncertain={uncertain}
                uncertainHint={UNCERTAIN_CLOSE_HINT}
                onOpenChange={setConfirmClose}
                onConfirm={() => {
                    // A send that is still running cannot be discarded: its key and payload stay.
                    setConfirmClose(false);
                    if (uncertain ? outcome.discard() : true) onOpenChange(false);
                }}
            />
        </Sheet>
    );
}
