import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { usePermissions } from "@/features/auth/use.permissions";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { DELETE_REASON_MAX_LENGTH, deleteDraftResolver, toDeleteDraftRequest, type DeleteDraftFormValues } from "../delete-draft-form.schema";
import { isPoNotFound, poOutcomeDescription } from "../po-command-outcome";
import { poPermission } from "../po-permissions";
import { purchasePoKeys } from "../po.queries";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "../po.labels";
import { invalidatePurchaseAndForecast, useActionPurchaseOrder } from "../use.po";
import { useActionPoDeleteDraft } from "../use.po-delete-draft";
import { DELETE_GONE_TEXT, PoDeleteDraftNotice } from "./po-delete-draft-outcome";

type PoDeleteDraftDialogProps = {
    po: ResponsePurchaseOrderDTO;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The draft is gone (deleted now, or found deleted): the screen leaves the detail. */
    onDeleted: () => void;
};

const CONFLICT_TOAST = "Versi PO sudah berubah. Data dimuat ulang. Periksa lalu hapus lagi.";
const CHANGED_MESSAGE = "Draf berubah sejak dialog dibuka. Periksa lagi, lalu pilih Hapus Draf sekali lagi.";
const CHECK_FAILED_MESSAGE = "Data draf belum bisa diperiksa. Coba lagi.";

/** Thrown to keep `ConfirmDialog` open: it closes after a confirm that returns, and stays open after one that throws. */
class KeepOpen extends Error {}

/**
 * Hapus Draf PO ini? (BR17, DS-M07, DS-W04, FS12). The dialog owns its attempt through the outcome layer: it lasts as long as the
 * dialog. The PO, the version, and the reason are captured once at the confirmation, and a resend sends exactly those. A lost
 * answer keeps the dialog open as an uncertain outcome (read-only reason, "Periksa Data", "Kirim Ulang"); a close asks first and
 * ends the attempt. Only a 404 of the PO domain after "Kirim Ulang" means the first request committed.
 */
export function PoDeleteDraftDialog({ po, open, onOpenChange, onDeleted }: PoDeleteDraftDialogProps) {
    const queryClient = useQueryClient();
    const setError = useSetAtom(errorAtom);
    const { has } = usePermissions();
    const { refreshAfterConflict } = useActionPurchaseOrder();
    const reasonRequired = po.has_recommendation_lines === true;
    const requiredRef = useRef(reasonRequired);
    requiredRef.current = reasonRequired;
    // The access is read again right before a resend leaves, also after a wait for the network (R37, FS01); a refusal keeps the attempt.
    const deleteAccessReason = () => (has(poPermission(po.category, "delete")) ? null : `Perlu akses hapus PO ${PURCHASE_ORDER_CATEGORY_LABELS[po.category]}`);
    const accessReason = deleteAccessReason();
    const outcome = useActionPoDeleteDraft(po.slug, deleteAccessReason);
    const form = useForm<DeleteDraftFormValues>({ resolver: deleteDraftResolver(() => requiredRef.current), defaultValues: { reason: "" } });
    const [message, setMessage] = useState<string | null>(null);
    const [closeConfirm, setCloseConfirm] = useState(false);
    const [checking, setChecking] = useState(false);
    const [reloading, setReloading] = useState(false);
    const [goneByCheck, setGoneByCheck] = useState(false);
    // The version the user saw when the dialog opened (or after a check or a reload that the user asked for).
    const opened = useRef({ slug: po.slug, version: po.version });
    const ended = useRef(false);

    const result = outcome.attempt?.result;
    const goneByResend = result?.kind === "blocked" && isPoNotFound(result.error);
    const gone = goneByCheck || goneByResend;
    const uncertain = !gone && (outcome.status === "uncertain" || outcome.resending);
    const busy = outcome.isSaving || checking || reloading;

    useEffect(() => {
        if (!open) return;
        form.reset({ reason: "" });
        opened.current = { slug: po.slug, version: po.version };
        setMessage(null);
        setCloseConfirm(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- one reset per open of this draft
    }, [open, po.slug, form]);

    useEffect(() => {
        if (!goneByResend) return;
        ended.current = true;
        void invalidatePurchaseAndForecast(queryClient, po.slug);
    }, [goneByResend, queryClient, po.slug]);

    // The deleted draft leaves the cache with the screen: its detail would answer 404 for the next reader.
    useEffect(() => () => {
        if (ended.current) queryClient.removeQueries({ queryKey: purchasePoKeys.detail(po.slug), exact: true });
    }, [queryClient, po.slug]);

    // A confirmed refusal (the first send, or a resend with a listed code): shown once, then the slot is freed.
    const rejection = outcome.postReplayRejection ?? outcome.firstSendFailure;
    useEffect(() => {
        if (!rejection) return;
        const error = rejection.error;
        if (error instanceof ApiClientError && error.status === 409) {
            // The version is stale: the user looks at the new data, then confirms again.
            setError({ message: CONFLICT_TOAST });
            setReloading(true);
            void refreshAfterConflict(po.slug)
                .then((fresh) => { opened.current = { slug: fresh.slug, version: fresh.version }; })
                .catch(() => undefined)
                .finally(() => setReloading(false));
        } else {
            const mapped = handleApiFormError(error, form.setError, {
                mapPath: (path) => ((Array.isArray(path) ? path[0] : path) === "reason" ? "reason" : null),
                onUnmappedIssue: setMessage,
            });
            if (!mapped) setMessage(error instanceof Error && error.message ? error.message : "Gagal menghapus draf. Coba lagi.");
        }
        outcome.acknowledge(rejection.key);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- one reaction per rejected attempt (keyed)
    }, [rejection?.key]);

    /** The command is built here, from this render: the slug, the version, and the reason of the confirmation. */
    const confirmDelete = async (): Promise<boolean> => {
        let deleted = false;
        await form.handleSubmit(async (values) => {
            setMessage(null);
            // The version rule applies within one PO. The command below is built from this render alone, so a confirmation that
            // finishes after the route moved to another PO still goes to the PO that was confirmed (P1-R3-F1).
            if (opened.current.slug === po.slug && po.version !== opened.current.version) {
                // The screen shows a newer draft than the one the dialog opened on: the user confirms that one.
                opened.current = { slug: po.slug, version: po.version };
                setMessage(CHANGED_MESSAGE);
                return;
            }
            try {
                const sent = await outcome.submit({ slug: po.slug, body: toDeleteDraftRequest(values, po.version) });
                if (sent.sent) {
                    ended.current = true;
                    deleted = true;
                    // A success that arrives after the user moved to another PO navigates nowhere (P1-R4-F1).
                    if (outcome.isActive()) onDeleted();
                }
            } catch {
                // The outcome layer holds the result: an unknown one shows as the notice, a refusal through the effect above.
            }
        })();
        return deleted;
    };
    const confirmResend = async (): Promise<boolean> => {
        setMessage(null);
        try {
            const sent = await outcome.resend();
            if (sent.sent) {
                ended.current = true;
                if (outcome.isActive()) onDeleted();
                return true;
            }
        } catch {
            // Same: the slot holds the answer.
        }
        return false;
    };
    const onConfirm = async () => {
        if (!(await (uncertain ? confirmResend() : confirmDelete()))) throw new KeepOpen();
    };

    const check = async () => {
        setChecking(true);
        setMessage(null);
        try {
            const probed = await outcome.probe();
            if (probed.state === "GONE") {
                ended.current = true;
                setGoneByCheck(true);
            } else {
                // The lost request did not commit. The user may delete again, from the fresh version.
                opened.current = { slug: probed.po.slug, version: probed.po.version };
                outcome.discard();
            }
        } catch {
            setMessage(CHECK_FAILED_MESSAGE);
        } finally {
            setChecking(false);
        }
    };

    const requestClose = (next: boolean) => {
        if (next) return onOpenChange(true);
        if (busy) return;
        // The "Draft sudah dihapus" state has one exit: the list.
        if (gone) return onDeleted();
        if (uncertain) return setCloseConfirm(true);
        onOpenChange(false);
    };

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
                isPending={outcome.isSaving}
                confirmDisabled={busy || (uncertain && (!outcome.canResend || accessReason !== null))}
                onConfirm={onConfirm}
            >
                <Form methods={form} onSubmit={(event) => { event?.preventDefault(); }} className="flex flex-col gap-4">
                    {uncertain && (
                        <PoDeleteDraftNotice
                            description={poOutcomeDescription(outcome.reloadError, outcome.error)}
                            checking={checking}
                            disabled={busy}
                            onCheck={() => void check()}
                        />
                    )}
                    <TextareaForm
                        name="reason"
                        control={form.control}
                        label={reasonRequired ? "Alasan *" : "Alasan (opsional)"}
                        {...(DELETE_REASON_MAX_LENGTH === undefined ? {} : { maxLength: DELETE_REASON_MAX_LENGTH })}
                        placeholder="Jelaskan kenapa draf ini dihapus"
                        readOnly={uncertain || busy}
                        error={form.formState.errors.reason}
                    />
                    {uncertain && accessReason !== null && <p role="status" className="text-xs text-muted-foreground">{accessReason}</p>}
                    {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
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
                onConfirm={() => {
                    // A send that is still running cannot be discarded: its key and payload stay.
                    if (!outcome.discard()) return;
                    setCloseConfirm(false);
                    onOpenChange(false);
                }}
            />
        </>
    );
}
