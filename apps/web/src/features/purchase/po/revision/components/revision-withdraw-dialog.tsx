import { useEffect } from "react";
import { useSetAtom } from "jotai";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { RequestPurchaseOrderRevisionWithdrawSchema, type PurchaseOrderPendingRevisionDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { notificationAtom } from "@/shared/store";
import { formatWib } from "@/lib/utils";
import { PURCHASE_ORDER_REVISION_TYPE_LABELS } from "../revision.labels";
import { useActionRevisionWithdraw, type PurchaseOrderRevisionCommand, type PurchaseOrderRevisionCommandSlot, type PurchaseOrderRevisionCommandTarget } from "../use.revision";
import { RevisionCloseConfirm, RevisionDialogFooter, RevisionDialogNotices } from "./revision-dialog-parts";
import { useRevisionDialogRun } from "./use-revision-dialog-run";

// The reason keeps the rules of the shared request schema (1–500 characters after the control-character strip, BR29).
const WithdrawFormSchema = RequestPurchaseOrderRevisionWithdrawSchema.pick({ reason: true });
type WithdrawFormValues = { reason: string };

interface RevisionWithdrawDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
    /** `po.pending_revision`: the summary of the waiting revision. `viewer_can_withdraw` only decides whether the page offers the dialog (U19). */
    pending: PurchaseOrderPendingRevisionDTO;
    slot?: PurchaseOrderRevisionCommandSlot;
    onRefreshResult?: (fresh: boolean) => void;
    /** "Muat Ulang" after a 409 not pending: the page reads the PO again. */
    onReload?: () => void;
}

/**
 * "Tarik Revisi" (BR29, U19): the requester or another holder of the request key withdraws a waiting revision, split, or cancel with a
 * reason. The server decides: a 403 shows "Anda tidak dapat menarik revisi ini" (AC42).
 */
export function RevisionWithdrawDialog({ open, onOpenChange, po, pending, slot: suppliedSlot, onRefreshResult, onReload }: RevisionWithdrawDialogProps) {
    const localSlot = useCommandAttemptSlot<PurchaseOrderRevisionCommand, string, PurchaseOrderRevisionCommandTarget>();
    const slot = suppliedSlot ?? localSlot;
    const withdraw = useActionRevisionWithdraw({ slug: po.slug, slot, onRefreshResult });
    const notify = useSetAtom(notificationAtom);
    const form = useForm<WithdrawFormValues>({ resolver: zodResolver(WithdrawFormSchema), defaultValues: { reason: "" } });
    const run = useRevisionDialogRun({
        kind: "withdraw",
        outcome: withdraw,
        slot,
        onOpenChange,
        onDone: () => notify({ title: "Revisi ditarik", message: "PO tetap seperti sekarang." }),
    });
    useEffect(() => {
        if (open) form.reset({ reason: "" });
    }, [open, form]);
    const submit = ({ reason }: WithdrawFormValues) => void run.run({ kind: "withdraw", revision_slug: pending.slug, body: { reason } });
    const requester = pending.requested_by_name ?? pending.requested_by;

    return (
        <>
            <Dialog open={open} onOpenChange={run.requestClose}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle className="text-base font-bold text-foreground">{po.po_number ? `Tarik revisi ${po.po_number}?` : "Tarik revisi?"}</DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground">
                            {`${PURCHASE_ORDER_REVISION_TYPE_LABELS[pending.type]} · "${pending.reason}" · diajukan ${requester} · ${formatWib(pending.requested_at)}`}
                        </DialogDescription>
                    </DialogHeader>
                    <Form methods={form} onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-4">
                        <p className="text-sm text-muted-foreground">PO tetap seperti sekarang. Revisi keluar dari daftar persetujuan.</p>
                        <RevisionDialogNotices outcome={withdraw} uncertain={run.uncertain} failure={run.failure} onReload={onReload} />
                        {!run.uncertain && (
                            <TextareaForm name="reason" control={form.control} label="Alasan *" maxLength={500} placeholder="Jelaskan kenapa revisi ditarik" error={form.formState.errors.reason} disabled={withdraw.isSaving} />
                        )}
                        <RevisionDialogFooter
                            outcome={withdraw}
                            uncertain={run.uncertain}
                            confirmLabel="Tarik"
                            confirmVariant="destructive"
                            submit
                            onResend={() => void run.resend()}
                            onCancel={() => run.requestClose(false)}
                        />
                    </Form>
                </DialogContent>
            </Dialog>
            <RevisionCloseConfirm open={run.closeConfirm} onOpenChange={run.setCloseConfirm} onConfirm={run.confirmClose} />
        </>
    );
}
