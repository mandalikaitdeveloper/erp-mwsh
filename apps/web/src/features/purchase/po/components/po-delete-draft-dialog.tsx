import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { poQueries } from "../po.queries";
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
const CHANGED_MESSAGE = "Draf berubah sejak dialog dibuka. Periksa lagi, lalu pilih Hapus Draf sekali lagi.";

/** Thrown to keep `ConfirmDialog` open: it closes after a confirm that returns, and stays open after one that throws. */
class KeepOpen extends Error {}

/**
 * Hapus Draf PO ini? (BR17, DS-M07, DS-W04). The reason is required when the draft holds a line from a Recommendation, optional
 * otherwise. A lost answer keeps the dialog open as an uncertain outcome, and a 404 after "Kirim Ulang" means the first request
 * committed. Every way to close the "Draft sudah dihapus" state leaves the detail for the list (P2-R1-F4). The dialog shows,
 * validates, and sends from one detail: the newest one in the cache; a change after the open asks again (P2-R2-F3).
 */
export function PoDeleteDraftDialog({ po, open, onOpenChange, onDeleted, flow: pageFlow }: PoDeleteDraftDialogProps) {
    const ownFlow = useActionPoDeleteDraft(po.slug);
    const flow = pageFlow ?? ownFlow;
    const setError = useSetAtom(errorAtom);
    // The cache only: a Periksa Data, a reload after a 409, or a background refetch stores the newest detail there.
    const cached = useQuery<ResponsePurchaseOrderDTO>({ queryKey: poQueries.detail(po.slug).queryKey, queryFn: skipToken });
    const shown: ResponsePurchaseOrderDTO = cached.data !== undefined && cached.data.version >= po.version ? cached.data : po;
    const reasonRequired = shown.has_recommendation_lines === true;
    const schema = useMemo(() => createDeleteDraftFormSchema(reasonRequired), [reasonRequired]);
    const schemaRef = useRef(schema);
    schemaRef.current = schema;
    // The resolver reads the rule of the detail that is shown now, not the one of the first render.
    const form = useForm<DeleteDraftFormValues>({ resolver: (values, context, options) => zodResolver(schemaRef.current)(values, context, options), defaultValues: { reason: "" } });
    const [message, setMessage] = useState<string | null>(null);
    const [closeConfirm, setCloseConfirm] = useState(false);
    const queryClient = useQueryClient();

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

    /** True only when the draft is gone. Every other end keeps the dialog open. */
    const confirmDelete = async (): Promise<boolean> => {
        let deleted = false;
        await form.handleSubmit(async (values) => {
            setMessage(null);
            // The detail that this render shows is the one the user confirms. When the cache already holds a newer one that the
            // screen has not rendered yet, nothing is sent: the next click confirms what the screen shows by then.
            const latest = queryClient.getQueryData<ResponsePurchaseOrderDTO>(poQueries.detail(po.slug).queryKey);
            if (latest !== undefined && latest.version > shown.version) {
                setMessage(CHANGED_MESSAGE);
                return;
            }
            const result = await flow.start(toDeleteDraftRequest(values, shown.version));
            settle(result);
            deleted = result.kind === "deleted";
        })();
        return deleted;
    };
    const confirmResend = async (): Promise<boolean> => {
        setMessage(null);
        const result = await flow.resend();
        settle(result);
        return result.kind === "deleted";
    };
    const onConfirm = async () => {
        if (!(await (uncertain ? confirmResend() : confirmDelete()))) throw new KeepOpen();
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
    const description = reasonRequired
        ? "Draf PO ini berisi baris dari Rekomendasi. Alasan penghapusan wajib diisi. Draf tidak dapat dikembalikan."
        : "Draf PO ini akan dihapus dan tidak dapat dikembalikan.";

    return (
        <>
            <ConfirmDialog
                open={(open || uncertain) && !gone}
                onOpenChange={requestClose}
                title="Hapus Draf PO ini?"
                description={description}
                confirmLabel={uncertain ? "Kirim Ulang" : "Hapus Draf"}
                cancelLabel="Batal"
                variant="destructive"
                isPending={flow.isSending}
                confirmDisabled={busy || (uncertain && !flow.canResend)}
                onConfirm={onConfirm}
            >
                <Form methods={form} onSubmit={(event) => { event?.preventDefault(); }} className="flex flex-col gap-4">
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
                </Form>
            </ConfirmDialog>
            <Dialog open={gone} onOpenChange={requestClose}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Draf PO dihapus</DialogTitle>
                        <DialogDescription>Draf ini sudah tidak ada di server.</DialogDescription>
                    </DialogHeader>
                    <Alert variant="warning">
                        <AlertDescription>{DELETE_GONE_TEXT}</AlertDescription>
                    </Alert>
                    <DialogFooter>
                        <Button type="button" size="sm" onClick={onDeleted}>Kembali ke Daftar</Button>
                    </DialogFooter>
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
