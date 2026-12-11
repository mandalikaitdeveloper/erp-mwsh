import { useEffect, useRef, useState, type FormEvent } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import { MessageSquareText } from "lucide-react";
import {
    PURCHASE_TRACKING_ERROR_CODE,
    type ResponsePurchaseTrackingDetailDTO,
    type ResponsePurchaseTrackingRemarkDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { ApiClientError, ApiOutcomeUnknownError, apiErrorCode } from "@/lib/api";
import { setNotificationAtom } from "@/shared/store";
import { TRACKING_WRITE, useTrackingWriteAccess } from "../tracking-access";
import { applyTrackingApiError } from "../tracking-form-errors";
import { remarkFieldForApiPath, remarkFormDefaults, remarkFormSchema, remarkFormToRequest, type RemarkFormValues } from "../tracking-remark-form.schema";
import { useFormTrackingRemark, type TrackingRemarkTarget, type TrackingRemarkVariables } from "../use.tracking";
import { TrackingShipmentCloseDialog } from "./tracking-shipment-close-dialog";
import { TrackingShipmentUncertainNotice, trackingShipmentOutcomeDescription } from "./tracking-shipment-outcome";
import { TRACKING_RELOAD_FAILED_MESSAGE } from "./tracking-stale-notice";

const REMARK_FAILED_MESSAGE = "Keterangan gagal disimpan. Coba lagi.";
const UNCERTAIN_CLOSE_HINT = "Periksa Keterangan PO sebelum menyimpan lagi.";

export const TRACKING_REMARK_STALE_MESSAGE = "Keterangan sudah diubah pengguna lain. Muat ulang untuk melihat versi terbaru.";

export type TrackingRemarkDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    poSlug: string;
    /** The remark as shown when the dialog opened. Its version stays the base of a save until a reload succeeds. */
    remark: ResponsePurchaseTrackingRemarkDTO | null;
    /** Live capabilities: they can change while the dialog is open (cancelled, grant removed). */
    capabilities: ResponsePurchaseTrackingDetailDTO["capabilities"];
    /** Refetches the detail and returns its remark. Rejects when the refetch fails. */
    onReload?: () => Promise<ResponsePurchaseTrackingRemarkDTO | null>;
};

/** Dialog `Ubah Keterangan` (ui.md → Keterangan dialog). The hook keeps one idempotency key per payload while it is mounted, so one key serves one open. */
export function TrackingRemarkDialog({ open, onOpenChange, poSlug, remark, capabilities, onReload }: TrackingRemarkDialogProps) {
    // The dialog stays mounted while it is open, so it holds the attempt: closing it drops a pending save.
    const slot = useCommandAttemptSlot<TrackingRemarkVariables, string, TrackingRemarkTarget>();
    const outcome = useFormTrackingRemark({ poSlug, slot });
    const notify = useSetAtom(setNotificationAtom);
    const writable = useTrackingWriteAccess(capabilities);
    const correction = capabilities.mode === "CORRECTION";
    const submitting = useRef(false);
    const [base, setBase] = useState(remark);
    const [stale, setStale] = useState(false);
    const [reloading, setReloading] = useState(false);
    const [reloadError, setReloadError] = useState<string | null>(null);
    const [confirmClose, setConfirmClose] = useState(false);
    const [checkingData, setCheckingData] = useState(false);
    const saving = outcome.isSaving;
    // While the outcome is uncertain the form stays as the attempt sent it (FS12, DS-M07).
    // The uncertain state does not depend on `writable`: the locked payload stays and the server answers a resend.
    const uncertain = outcome.status === "uncertain" || outcome.resending;
    const locked = saving || uncertain;

    const form = useForm<RemarkFormValues>({
        resolver: zodResolver(remarkFormSchema({ requireNote: correction })),
        defaultValues: remarkFormDefaults(base?.text ?? null),
    });

    const done = () => {
        notify({ title: "PO Tracking", message: "Keterangan disimpan." });
        onOpenChange(false);
    };

    const fail = (error: ApiClientError) => {
        if (error.status === 409 && apiErrorCode(error) === PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION) {
            setStale(true);
            return;
        }
        applyTrackingApiError(error, form.setError, remarkFieldForApiPath);
    };

    const send = async (values: RemarkFormValues) => {
        if (!writable || locked || stale) {
            submitting.current = false;
            return;
        }
        try {
            const sent = await outcome.submit({ poSlug, body: remarkFormToRequest(values, base?.version ?? null) });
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

    // A confirmed rejection (the first send rejected for sure, or a resend answered with a listed post-replay code) goes to
    // the fields and the form, the form unlocks with the pending payload, then the slot is freed after the render.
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
        if (submitting.current || locked || stale || !writable) return;
        submitting.current = true;
        void form.handleSubmit(send, () => { submitting.current = false; })(event);
    };

    const checkData = async () => {
        setCheckingData(true);
        try { await outcome.checkData(); } finally { setCheckingData(false); }
    };

    // The fresh remark replaces the base and the form only when the refetch succeeds; a failure keeps the draft.
    const reload = async () => {
        if (onReload === undefined) return;
        setReloading(true);
        setReloadError(null);
        try {
            const fresh = await onReload();
            setBase(fresh);
            form.reset(remarkFormDefaults(fresh?.text ?? null));
            setStale(false);
        } catch {
            setReloadError(TRACKING_RELOAD_FAILED_MESSAGE);
        } finally {
            setReloading(false);
        }
    };

    // A save in flight cannot be dismissed: its result would close the form under the user. An uncertain save asks first.
    const requestOpenChange = (next: boolean) => {
        if (next) { onOpenChange(true); return; }
        if (saving || submitting.current) return;
        if (uncertain) { setConfirmClose(true); return; }
        onOpenChange(false);
    };

    // A failure without a server answer (the session changed, or an unexpected error) that no field or notice shows.
    const failureError = outcome.status === "failure" ? outcome.error : null;
    const failureMessage = failureError === null || failureError instanceof ApiClientError
        ? null
        : failureError instanceof ApiOutcomeUnknownError && failureError.reason === "identity" ? "Sesi berubah. Muat ulang halaman." : REMARK_FAILED_MESSAGE;

    return (
        <Dialog open={open} onOpenChange={requestOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><MessageSquareText className="size-5 text-primary" aria-hidden /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Ubah Keterangan</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">Keterangan PO untuk tim Purchasing. Terpisah dari Catatan PO.</DialogDescription>
                    </div>
                </DialogHeader>

                {!writable && !uncertain ? (
                    <div className="flex flex-col gap-4">
                        <p role="note" className="rounded-md border border-border bg-muted/50 p-3 text-xs text-muted-foreground">
                            PO ini tidak dapat diubah lagi atau Anda tidak memiliki izin tulis. Keterangan hanya dapat dilihat.
                        </p>
                        <p className="whitespace-pre-wrap break-words text-sm">{base?.text || "Belum ada keterangan."}</p>
                        <div className="flex justify-end"><Button type="button" variant="outline" onClick={() => requestOpenChange(false)}>Tutup</Button></div>
                    </div>
                ) : (
                    <>
                        {stale && (
                            <Alert variant="warning">
                                <AlertDescription className="flex flex-col items-start gap-2">
                                    <span className="font-semibold">{TRACKING_REMARK_STALE_MESSAGE}</span>
                                    {reloadError && <span>{reloadError}</span>}
                                    {onReload && <Button type="button" size="sm" variant="outline" disabled={reloading} onClick={() => void reload()}>{reloading ? "Memuat ulang..." : "Muat ulang"}</Button>}
                                </AlertDescription>
                            </Alert>
                        )}
                        {uncertain && <TrackingShipmentUncertainNotice description={trackingShipmentOutcomeDescription(outcome.reloadError, outcome.error)} checking={checkingData} onCheckData={() => void checkData()} />}
                        <Form methods={form} onSubmit={submit} noValidate className="space-y-4">
                            <fieldset disabled={locked} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
                                <TextareaForm control={form.control} name="remark" label="Keterangan (maks. 1.000 karakter)" maxLength={1000} error={form.formState.errors.remark} />
                                {correction && (
                                    <TextareaForm
                                        control={form.control}
                                        name="note"
                                        label="Catatan koreksi"
                                        required
                                        maxLength={500}
                                        placeholder="PO sudah selesai. Jelaskan catatan koreksi"
                                        error={form.formState.errors.note}
                                    />
                                )}
                            </fieldset>

                            {form.formState.errors.root && <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>}
                            {failureMessage && <p role="alert" className="text-sm text-destructive">{failureMessage}</p>}

                            {uncertain ? (
                                <div className="flex items-center justify-end gap-2">
                                    <Button type="button" variant="outline" disabled={saving} onClick={() => requestOpenChange(false)}>{outcome.canResend ? "Batal" : "Tutup"}</Button>
                                    {outcome.canResend && (
                                        <Can perm={TRACKING_WRITE}>
                                            <Button type="button" variant="success" disabled={saving} onClick={() => void resend()}>{saving ? "Menyimpan..." : "Kirim Ulang"}</Button>
                                        </Can>
                                    )}
                                </div>
                            ) : (
                                <div className="flex items-center justify-end gap-2">
                                    <Button type="button" variant="outline" disabled={saving} onClick={() => requestOpenChange(false)}>Batal</Button>
                                    <Can perm={TRACKING_WRITE}>
                                        <Button type="submit" variant="success" disabled={saving || reloading || stale}>{saving ? "Menyimpan..." : "Simpan"}</Button>
                                    </Can>
                                </div>
                            )}
                        </Form>
                    </>
                )}
            </DialogContent>
            <TrackingShipmentCloseDialog
                open={confirmClose}
                uncertain
                uncertainHint={UNCERTAIN_CLOSE_HINT}
                onOpenChange={setConfirmClose}
                onConfirm={() => {
                    // A send that is still running cannot be discarded: its key and payload stay.
                    setConfirmClose(false);
                    if (outcome.discard()) onOpenChange(false);
                }}
            />
        </Dialog>
    );
}
