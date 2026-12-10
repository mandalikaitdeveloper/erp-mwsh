import { useRef, useState, type FormEvent } from "react";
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
import { apiErrorCode } from "@/lib/api";
import { setNotificationAtom } from "@/shared/store";
import { TRACKING_WRITE, useTrackingWriteAccess } from "../tracking-access";
import { applyTrackingApiError } from "../tracking-form-errors";
import { remarkFieldForApiPath, remarkFormDefaults, remarkFormSchema, remarkFormToRequest, type RemarkFormValues } from "../tracking-remark-form.schema";
import { useFormTrackingRemark } from "../use.tracking";
import { TRACKING_RELOAD_FAILED_MESSAGE } from "./tracking-stale-notice";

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
    const save = useFormTrackingRemark();
    const notify = useSetAtom(setNotificationAtom);
    const writable = useTrackingWriteAccess(capabilities);
    const correction = capabilities.mode === "CORRECTION";
    const submitting = useRef(false);
    const [base, setBase] = useState(remark);
    const [stale, setStale] = useState(false);
    const [reloading, setReloading] = useState(false);
    const [reloadError, setReloadError] = useState<string | null>(null);
    const locked = save.isPending;

    const form = useForm<RemarkFormValues>({
        resolver: zodResolver(remarkFormSchema({ requireNote: correction })),
        defaultValues: remarkFormDefaults(base?.text ?? null),
    });

    const send = (values: RemarkFormValues) => {
        if (!writable || locked || stale) {
            submitting.current = false;
            return;
        }
        save.mutate(
            { poSlug, body: remarkFormToRequest(values, base?.version ?? null) },
            {
                onSettled: () => { submitting.current = false; },
                onSuccess: () => {
                    notify({ title: "PO Tracking", message: "Keterangan disimpan." });
                    onOpenChange(false);
                },
                onError: (error) => {
                    if (error.status === 409 && apiErrorCode(error) === PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION) {
                        setStale(true);
                        return;
                    }
                    applyTrackingApiError(error, form.setError, remarkFieldForApiPath);
                },
            },
        );
    };

    // The guard is a ref, set before the asynchronous validation: two quick submits cannot both pass.
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (submitting.current || locked || stale || !writable) return;
        submitting.current = true;
        void form.handleSubmit(send, () => { submitting.current = false; })(event);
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

    // A save in flight cannot be dismissed: its result would close the form under the user.
    const requestOpenChange = (next: boolean) => {
        if (!next && locked) return;
        onOpenChange(next);
    };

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

                {!writable ? (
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
