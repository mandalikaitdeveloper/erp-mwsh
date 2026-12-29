import { FileDropzone } from "@/components/ui/file-dropzone";
import { ApiClientError, apiErrorCode } from "@/lib/api";

export const SIGNED_DOCUMENT_LABEL = "Dokumen PO TTD CSCO";
/** The reason beside a disabled decision button (U4). */
export const SIGNED_DOCUMENT_REQUIRED_HINT = "Lampirkan Dokumen PO TTD CSCO";

/**
 * A refusal of the file itself (api.md → Approve with document): 413 `FILE_TOO_LARGE` and 422 `SIGNED_DOCUMENT_*` belong at the file
 * field. Every other refusal stays in the dialog `Alert`.
 */
export const isSignedDocumentRefusal = (error: unknown): boolean =>
    error instanceof ApiClientError && (error.status === 413 || (apiErrorCode(error)?.startsWith("SIGNED_DOCUMENT_") ?? false));

/** One required dropzone of the signed PO document for the approve and the publish dialogs (BR2, BR6). The server re-checks the file (FF05). */
export function SignedDocumentField({ file, onFileChange, error, disabled }: {
    file: File | null;
    onFileChange: (file: File | null) => void;
    /** A server refusal of the file; the dialog clears it when the file changes. */
    error?: string;
    disabled?: boolean;
}) {
    return (
        <section aria-label={SIGNED_DOCUMENT_LABEL} className="flex flex-col gap-1.5">
            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">
                {SIGNED_DOCUMENT_LABEL}<span className="text-destructive" aria-hidden> *</span>
            </p>
            <FileDropzone file={file} onFileChange={onFileChange} error={error} disabled={disabled} />
        </section>
    );
}
