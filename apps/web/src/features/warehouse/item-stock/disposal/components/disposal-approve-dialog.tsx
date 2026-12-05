import { useState } from "react";
import { useSetAtom } from "jotai";
import type { ResponseItemStockDisposalDocumentDTO } from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { notificationAtom } from "@/shared/store";
import { disposalActionMessage } from "../disposal-errors";
import { disposalApproveText } from "../disposal-view";
import type { useActionDisposalChanges } from "../use.disposal";

export const DISPOSAL_APPROVED_MESSAGE = "Pemusnahan disetujui";
const ATTACHMENT_REQUIRED = "Unggah minimal satu lampiran bukti sebelum menyetujui";
type Approve = ReturnType<typeof useActionDisposalChanges>["approve"];

interface Props { document: ResponseItemStockDisposalDocumentDTO; approve: Approve; onClose: () => void }

/**
 * "Setujui" confirmation. The approval posts the movements, so the dialog names the quantity (ui.md S7e). Without an
 * attachment the dialog shows the refusal at once and keeps the confirm disabled; the server refuses it too (AC135).
 */
export function DisposalApproveDialog({ document, approve, onClose }: Props) {
    const setNotification = useSetAtom(notificationAtom);
    const [message, setMessage] = useState<string | null>(null);
    const missing = document.attachments.length === 0;
    const confirm = async () => {
        setMessage(null);
        try {
            await approve.mutateAsync({ expected_version: document.version });
        } catch (error) {
            setMessage(disposalActionMessage(error, "Persetujuan gagal. Coba lagi."));
            throw error;
        }
        setNotification({ title: "Pemusnahan", message: DISPOSAL_APPROVED_MESSAGE });
        onClose();
    };
    const shown = missing ? ATTACHMENT_REQUIRED : message;
    return (
        <ConfirmDialog open onOpenChange={(open) => { if (!open && !approve.isPending) onClose(); }} title="Setujui pemusnahan"
            description={disposalApproveText(document.document_number, document.total_qty)} confirmLabel="Setujui" cancelLabel="Batal"
            isPending={approve.isPending} confirmDisabled={missing} onConfirm={confirm}>
            {shown && <Alert variant="destructive"><AlertDescription>{shown}</AlertDescription></Alert>}
        </ConfirmDialog>
    );
}
