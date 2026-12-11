import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { ApiClientError, apiErrorCode } from "@/lib/api";

export const LAST_DOCUMENT_MESSAGE = "Minimal satu file Surat Jalan atau Packing List harus tetap ada";
const NOTE_MAX_LENGTH = 500;
const GUARD_MESSAGES: Record<string, string> = {
    QC_ARRIVAL_DOCUMENT_REQUIRED: LAST_DOCUMENT_MESSAGE,
    QC_ATTACHMENT_LOCKED: "Dokumen tidak dapat dihapus setelah barang diterima",
};

function deleteFailureMessage(error: unknown): string {
    const code = error instanceof ApiClientError ? apiErrorCode(error) : undefined;
    const guard = code === undefined ? undefined : GUARD_MESSAGES[code];
    if (guard) return guard;
    return error instanceof ApiClientError ? error.message : "Dokumen gagal dihapus. Coba lagi.";
}

export type TrackingDocumentDeleteDialogProps = {
    fileName: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    pending: boolean;
    /** Sends the delete with the Catatan. A rejection keeps the dialog open and shows its message here. */
    onRemove: (note: string) => Promise<unknown>;
};

/** Delete of one stored document of the linked incoming: a Catatan is required and goes to the history (DS-M05). */
export function TrackingDocumentDeleteDialog({ fileName, open, onOpenChange, pending, onRemove }: TrackingDocumentDeleteDialogProps) {
    const [note, setNote] = useState("");
    const [failure, setFailure] = useState<string | null>(null);
    return (
        <ConfirmDialog
            open={open}
            onOpenChange={onOpenChange}
            variant="destructive"
            title={`Hapus dokumen ${fileName}?`}
            description="Dokumen dihapus dari dokumen QC. Catatan dicatat di riwayat."
            confirmLabel="Hapus"
            isPending={pending}
            confirmDisabled={note.trim() === ""}
            onConfirm={async () => {
                setFailure(null);
                try {
                    await onRemove(note.trim());
                } catch (error) {
                    setFailure(deleteFailureMessage(error));
                    // The dialog stays open: ConfirmDialog keeps it open when this promise rejects.
                    throw error;
                }
            }}
        >
            <div className="flex flex-col gap-1.5">
                <Label htmlFor="tracking-document-delete-note">Catatan</Label>
                <Textarea id="tracking-document-delete-note" value={note} maxLength={NOTE_MAX_LENGTH} onChange={(event) => setNote(event.target.value)} />
                {failure && <p role="alert" className="text-xs text-destructive">{failure}</p>}
            </div>
        </ConfirmDialog>
    );
}
