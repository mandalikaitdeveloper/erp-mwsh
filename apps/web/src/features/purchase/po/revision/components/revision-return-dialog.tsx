import { useEffect } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { RequestPurchaseOrderRevisionReturnSchema, type ResponsePurchaseOrderRevisionDetailDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { isActAsAtom } from "@/features/auth/auth.store";
import { notificationAtom } from "@/shared/store";
import { useActionRevisionReturn, type PurchaseOrderRevisionCommand, type PurchaseOrderRevisionCommandSlot, type PurchaseOrderRevisionCommandTarget } from "../use.revision";
import { RevisionCloseConfirm, RevisionDialogFooter, RevisionDialogNotices } from "./revision-dialog-parts";
import { useRevisionDialogRun } from "./use-revision-dialog-run";

// The reason keeps the rules of the shared request schema (1–500 characters after the control-character strip, BR21).
const ReturnFormSchema = RequestPurchaseOrderRevisionReturnSchema.pick({ reason: true });
type ReturnFormValues = { reason: string };

interface RevisionReturnDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
    revision: ResponsePurchaseOrderRevisionDetailDTO;
    slot?: PurchaseOrderRevisionCommandSlot;
    onRefreshResult?: (fresh: boolean) => void;
    /** "Muat Ulang" after a 409 not pending: the page reads the PO and the revision again. */
    onReload?: () => void;
}

/** "Kembalikan Revisi" (BR21, AB1): the Approver PO returns the waiting revision with a reason. Hidden when the viewer cannot decide or acts as another user. */
export function RevisionReturnDialog(props: RevisionReturnDialogProps) {
    const actAs = useAtomValue(isActAsAtom);
    if (!props.revision.viewer_can_decide || actAs) return null;
    return <ReturnBody {...props} />;
}

function ReturnBody({ open, onOpenChange, po, revision, slot: suppliedSlot, onRefreshResult, onReload }: RevisionReturnDialogProps) {
    const localSlot = useCommandAttemptSlot<PurchaseOrderRevisionCommand, string, PurchaseOrderRevisionCommandTarget>();
    const slot = suppliedSlot ?? localSlot;
    const giveBack = useActionRevisionReturn({ slug: po.slug, slot, onRefreshResult });
    const notify = useSetAtom(notificationAtom);
    const form = useForm<ReturnFormValues>({ resolver: zodResolver(ReturnFormSchema), defaultValues: { reason: "" } });
    const run = useRevisionDialogRun({
        kind: "return",
        outcome: giveBack,
        slot,
        onOpenChange,
        onDone: () => notify({ title: "Revisi dikembalikan", message: "PO tetap seperti sekarang." }),
    });
    useEffect(() => {
        if (open) form.reset({ reason: "" });
    }, [open, form]);
    const submit = ({ reason }: ReturnFormValues) => void run.run({ kind: "return", revision_slug: revision.slug, body: { reason } });

    return (
        <>
            <Dialog open={open} onOpenChange={run.requestClose}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle className="text-base font-bold text-foreground">{po.po_number ? `Kembalikan revisi ${po.po_number}?` : "Kembalikan revisi?"}</DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground">PO tetap seperti sekarang. Pengaju melihat alasan Anda.</DialogDescription>
                    </DialogHeader>
                    <Form methods={form} onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-4">
                        <RevisionDialogNotices outcome={giveBack} uncertain={run.uncertain} failure={run.failure} onReload={onReload} />
                        {!run.uncertain && (
                            <TextareaForm name="reason" control={form.control} label="Alasan *" maxLength={500} placeholder="Jelaskan kenapa revisi dikembalikan" error={form.formState.errors.reason} disabled={giveBack.isSaving} />
                        )}
                        <RevisionDialogFooter
                            outcome={giveBack}
                            uncertain={run.uncertain}
                            confirmLabel="Kembalikan"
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
