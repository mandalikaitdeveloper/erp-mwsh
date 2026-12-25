import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { createDeleteDraftFormSchema, toDeleteDraftRequest, type DeleteDraftFormValues } from "../delete-draft-form.schema";
import { purchasePoKeys } from "../po.queries";
import { useActionPoDeleteDraft, type PoDeleteDraftFlow, type PoDeleteDraftResult } from "../use.po-delete-draft";
import { DELETE_GONE_TEXT, PoDeleteDraftNotice } from "./po-delete-draft-outcome";

type PoDeleteDraftDialogProps = {
    po: ResponsePurchaseOrderDTO;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The draft is gone (deleted now, or found deleted): the screen leaves the detail. */
    onDeleted: () => void;
    /** The flow of the detail page: it holds the first request of a delete from the first send. Without it the dialog holds its own. */
    flow?: PoDeleteDraftFlow;
};

const CONFLICT_TOAST = "Versi PO sudah berubah. Data dimuat ulang. Periksa lalu hapus lagi.";

/**
 * Hapus Draf PO ini? (BR17, DS-M07, DS-W04). The reason is required when the draft holds a line from a Recommendation, optional
 * otherwise. A lost answer keeps the dialog open as an uncertain outcome, and a 404 after "Kirim Ulang" means the first request
 * committed. Every way to close the "Draft sudah dihapus" state leaves the detail for the list (P2-R1-F4).
 */
export function PoDeleteDraftDialog({ po, open, onOpenChange, onDeleted, flow: pageFlow }: PoDeleteDraftDialogProps) {
    const ownFlow = useActionPoDeleteDraft(po.slug);
    const flow = pageFlow ?? ownFlow;
    const queryClient = useQueryClient();
    const setError = useSetAtom(errorAtom);
    const reasonRequired = po.has_recommendation_lines === true;
    const schema = useMemo(() => createDeleteDraftFormSchema(reasonRequired), [reasonRequired]);
    const form = useForm<DeleteDraftFormValues>({ resolver: zodResolver(schema), defaultValues: { reason: "" } });
    const [message, setMessage] = useState<string | null>(null);
    const [closeConfirm, setCloseConfirm] = useState(false);

    const uncertain = flow.phase === "uncertain";
    const gone = flow.phase === "gone";
    const busy = flow.isSending || flow.checking || flow.reloading;

    useEffect(() => {
        if (!open) return;
        // A dialog that mounts while the page still holds an attempt shows the reason of that first request.
        form.reset({ reason: flow.attempt?.body.reason ?? "" });
        setMessage(null);
        setCloseConfirm(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- one reset per open of this draft
    }, [open, po.slug, form]);

    // What the user confirms reads the newest detail: a Periksa Data or a reload after a 409 stores it in the cache (P2-R1-F2).
    const newest = (): ResponsePurchaseOrderDTO => queryClient.getQueryData<ResponsePurchaseOrderDTO>(purchasePoKeys.detail(po.slug)) ?? po;

    const settle = (result: PoDeleteDraftResult) => {
        if (result.kind === "deleted") return onDeleted();
        if (result.kind === "conflict") return setError({ message: CONFLICT_TOAST });
        if (result.kind !== "rejected") return;
        const mapped = handleApiFormError(result.error, form.setError, {
            mapPath: (path) => ((Array.isArray(path) ? path[0] : path) === "reason" ? "reason" : null),
            onUnmappedIssue: setMessage,
        });
        if (!mapped) setMessage(result.error instanceof Error && result.error.message ? result.error.message : "Gagal menghapus draf. Coba lagi.");
    };

    const submit = form.handleSubmit(async (values) => {
        setMessage(null);
        settle(await flow.start(toDeleteDraftRequest(values, newest().version)));
    });
    const resend = async () => {
        setMessage(null);
        settle(await flow.resend());
    };

    const requestClose = (next: boolean) => {
        if (next) return onOpenChange(true);
        if (busy) return;
        // The "Draft sudah dihapus" state has one exit: the list.
        if (gone) return onDeleted();
        if (uncertain) return setCloseConfirm(true);
        onOpenChange(false);
    };

    const shownMessage = flow.message ?? message;

    return (
        <>
            <Dialog open={open || uncertain || gone} onOpenChange={requestClose}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Hapus Draf PO ini?</DialogTitle>
                        <DialogDescription>
                            {reasonRequired
                                ? "Draf PO ini berisi baris dari Rekomendasi. Alasan penghapusan wajib diisi. Draf tidak dapat dikembalikan."
                                : "Draf PO ini akan dihapus dan tidak dapat dikembalikan."}
                        </DialogDescription>
                    </DialogHeader>
                    {gone ? (
                        <Alert variant="warning">
                            <AlertDescription>{DELETE_GONE_TEXT}</AlertDescription>
                        </Alert>
                    ) : (
                        <Form methods={form} onSubmit={submit} className="flex flex-col gap-4">
                            {uncertain && <PoDeleteDraftNotice flow={flow} />}
                            <TextareaForm
                                name="reason"
                                control={form.control}
                                label={reasonRequired ? "Alasan *" : "Alasan (opsional)"}
                                maxLength={500}
                                placeholder="Jelaskan kenapa draf ini dihapus"
                                readOnly={uncertain || busy}
                                error={form.formState.errors.reason}
                            />
                            {shownMessage && <p role="alert" className="text-sm text-destructive">{shownMessage}</p>}
                            <DialogFooter>
                                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => requestClose(false)}>Batal</Button>
                                {uncertain ? (
                                    flow.canResend && (
                                        <Button type="button" variant="destructive" size="sm" className="font-bold" disabled={busy} onClick={() => void resend()}>
                                            {flow.isSending ? "Memproses..." : "Kirim Ulang"}
                                        </Button>
                                    )
                                ) : (
                                    <Button type="submit" variant="destructive" size="sm" className="font-bold" disabled={busy}>
                                        {flow.isSending ? "Memproses..." : "Hapus Draf"}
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
                onConfirm={() => { setCloseConfirm(false); flow.dismiss(); onOpenChange(false); }}
            />
        </>
    );
}
