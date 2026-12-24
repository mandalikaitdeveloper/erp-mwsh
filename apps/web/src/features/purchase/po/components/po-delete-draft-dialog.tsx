import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useActionPurchaseOrder, useFormPurchaseOrder } from "../use.po";

type PoDeleteDraftDialogProps = {
    po: ResponsePurchaseOrderDTO;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The draft is gone (deleted now, or found deleted): the screen leaves the detail. */
    onDeleted: () => void;
};

/** The body of the first attempt. "Kirim Ulang" sends it again unchanged, with the version it first held (DS-M07). */
type DeleteAttempt = { expected_version: number; reason: string | undefined };
type Phase = "ready" | "uncertain" | "gone";

const REASON_REQUIRED = "Alasan penghapusan wajib diisi";
const CONFLICT_TOAST = "Versi PO sudah berubah. Data dimuat ulang. Periksa lalu hapus lagi.";

/**
 * Hapus Draf (BR17). The reason is required when the draft holds a line from a Recommendation, optional otherwise. A lost
 * answer keeps the dialog open as an uncertain outcome, and a 404 after "Kirim Ulang" means the first request committed.
 */
export function PoDeleteDraftDialog({ po, open, onOpenChange, onDeleted }: PoDeleteDraftDialogProps) {
    const { remove, probeDraft } = useFormPurchaseOrder();
    const { refreshAfterConflict } = useActionPurchaseOrder();
    const setError = useSetAtom(errorAtom);
    const form = useForm<{ reason: string }>({ defaultValues: { reason: "" } });
    const [phase, setPhase] = useState<Phase>("ready");
    const [attempt, setAttempt] = useState<DeleteAttempt | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [checking, setChecking] = useState(false);
    const [closeConfirm, setCloseConfirm] = useState(false);
    const reasonRequired = po.has_recommendation_lines === true;
    const pending = remove.isPending;

    useEffect(() => {
        if (!open) return;
        form.reset({ reason: "" });
        setPhase("ready");
        setAttempt(null);
        setMessage(null);
        setChecking(false);
        setCloseConfirm(false);
    }, [open, po.slug, form]);

    const send = async (body: DeleteAttempt, resend: boolean) => {
        setMessage(null);
        try {
            await remove.mutateAsync({ slug: po.slug, expected_version: body.expected_version, ...(body.reason === undefined ? {} : { reason: body.reason }) });
            onDeleted();
        } catch (error) {
            if (error instanceof ApiOutcomeUnknownError) {
                setAttempt(body);
                setPhase("uncertain");
                return;
            }
            setAttempt(null);
            if (error instanceof ApiClientError && error.status === 404 && resend) {
                setPhase("gone");
                return;
            }
            if (error instanceof ApiClientError && error.status === 409) {
                setError({ message: CONFLICT_TOAST });
                void refreshAfterConflict(po.slug).catch(() => undefined);
                return;
            }
            const mapped = handleApiFormError(error, form.setError, {
                mapPath: (path) => ((Array.isArray(path) ? path[0] : path) === "reason" ? "reason" : null),
                onUnmappedIssue: setMessage,
            });
            if (!mapped) setMessage(error instanceof Error && error.message ? error.message : "Gagal menghapus draf. Coba lagi.");
        }
    };

    const submit = ({ reason }: { reason: string }) => {
        const trimmed = reason.trim();
        if (reasonRequired && trimmed === "") {
            form.setError("reason", { message: REASON_REQUIRED });
            return;
        }
        form.clearErrors("reason");
        void send({ expected_version: po.version, reason: trimmed === "" ? undefined : trimmed }, false);
    };

    const check = async () => {
        setChecking(true);
        try {
            if ((await probeDraft(po.slug)) === "GONE") {
                setPhase("gone");
                return;
            }
            // The draft is still there: the lost request did not commit. The user may delete again.
            setPhase("ready");
            setAttempt(null);
        } catch {
            setMessage("Data draf belum bisa diperiksa. Coba lagi.");
        } finally {
            setChecking(false);
        }
    };

    const requestClose = (next: boolean) => {
        if (next) return onOpenChange(true);
        if (pending || checking) return;
        if (phase === "uncertain") return setCloseConfirm(true);
        onOpenChange(false);
    };

    const uncertain = phase === "uncertain";
    const gone = phase === "gone";
    const busy = pending || checking;

    return (
        <>
            <Dialog open={open} onOpenChange={requestClose}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Hapus Draf</DialogTitle>
                        <DialogDescription>
                            {reasonRequired
                                ? "Draf PO ini berisi baris dari Rekomendasi. Alasan penghapusan wajib diisi. Draf tidak dapat dikembalikan."
                                : "Draf PO ini akan dihapus dan tidak dapat dikembalikan."}
                        </DialogDescription>
                    </DialogHeader>
                    {gone ? (
                        <Alert variant="warning">
                            <AlertDescription>Draft sudah dihapus</AlertDescription>
                        </Alert>
                    ) : (
                        <Form methods={form} onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-4">
                            <TextareaForm
                                name="reason"
                                control={form.control}
                                label={reasonRequired ? "Alasan *" : "Alasan (opsional)"}
                                maxLength={500}
                                placeholder="Jelaskan kenapa draf ini dihapus"
                                readOnly={uncertain || busy}
                                error={form.formState.errors.reason}
                            />
                            {uncertain && (
                                <MutationOutcomeNotice
                                    title="Status penyimpanan belum pasti"
                                    description="Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."
                                    actionLabel={checking ? "Memeriksa..." : "Periksa Data"}
                                    onAction={() => void check()}
                                    disabled={busy}
                                />
                            )}
                            {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
                            <DialogFooter>
                                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => requestClose(false)}>Batal</Button>
                                {uncertain ? (
                                    <Button type="button" variant="destructive" size="sm" className="font-bold" disabled={busy} onClick={() => attempt !== null && void send(attempt, true)}>
                                        {pending ? "Memproses..." : "Kirim Ulang"}
                                    </Button>
                                ) : (
                                    <Button type="submit" variant="destructive" size="sm" className="font-bold" disabled={busy}>
                                        {pending ? "Memproses..." : "Ya, Hapus Draf"}
                                    </Button>
                                )}
                            </DialogFooter>
                        </Form>
                    )}
                    {gone && (
                        <DialogFooter>
                            <Button type="button" size="sm" onClick={onDeleted}>Kembali ke Daftar</Button>
                        </DialogFooter>
                    )}
                </DialogContent>
            </Dialog>
            <ConfirmDialog
                open={closeConfirm}
                onOpenChange={setCloseConfirm}
                title="Tutup tanpa memastikan status?"
                description="Status penghapusan belum pasti. Periksa daftar PO setelah dialog ditutup."
                confirmLabel="Tutup"
                onConfirm={() => { setCloseConfirm(false); onOpenChange(false); }}
            />
        </>
    );
}
