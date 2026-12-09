import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import { RequestItemStockDisposalCancelSchema, type ResponseItemStockDisposalDocumentDTO } from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { handleApiFormError } from "@/lib/utils/error";
import { notificationAtom } from "@/shared/store";
import { ReverseConditionForm } from "@/features/warehouse/stock/condition/components/reverse-condition-form";
import { disposalActionMessage } from "../disposal-errors";
import type { useActionCancelDisposal } from "../use.disposal";

export const DISPOSAL_CANCELLED_MESSAGE = "Pemusnahan dibatalkan";
const schema = RequestItemStockDisposalCancelSchema.pick({ reason: true });
type Cancel = ReturnType<typeof useActionCancelDisposal>;

interface Props { document: ResponseItemStockDisposalDocumentDTO; cancel: Cancel; onClose: () => void }

/** "Batalkan": destructive, with a required reason (DS-M03, AC135). The cancel releases the reserved Reject. */
export function DisposalCancelDialog({ document, cancel, onClose }: Props) {
    const setNotification = useSetAtom(notificationAtom);
    const form = useForm<{ reason: string }>({ resolver: zodResolver(schema), defaultValues: { reason: "" } });
    const [message, setMessage] = useState<string | null>(null);
    const confirm = async () => {
        let valid = false;
        await form.handleSubmit(async ({ reason }) => {
            valid = true;
            setMessage(null);
            try {
                await cancel.mutateAsync({ expected_version: document.version, reason });
            } catch (error) {
                const handled = handleApiFormError(error, form.setError, { mapPath: (path) => (Array.isArray(path) ? path.join(".") : path) === "reason" ? "reason" : null, onUnmappedIssue: setMessage });
                if (!handled) setMessage(disposalActionMessage(error, "Pembatalan gagal. Coba lagi."));
                throw error;
            }
            setNotification({ title: "Pemusnahan", message: DISPOSAL_CANCELLED_MESSAGE });
            onClose();
        })();
        if (!valid) throw new Error("Invalid form");
    };
    return (
        <ConfirmDialog open onOpenChange={(open) => { if (!open && !cancel.isPending) onClose(); }} title={`Batalkan ${document.document_number}?`}
            description="Stok Gudang Reject yang dipesan dilepas. Dokumen yang dibatalkan tidak bisa dibuka lagi." variant="destructive"
            confirmLabel="Batalkan Pemusnahan" cancelLabel="Kembali" isPending={cancel.isPending} onConfirm={confirm}>
            {message && <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>}
            <ReverseConditionForm form={form} readOnly={cancel.isPending} />
        </ConfirmDialog>
    );
}
