// term-documents/term-document-dropzone.tsx
import { FileDropzone } from "@/components/ui/file-dropzone";
import { TERM_DOCUMENT_ACCEPT, validateTermDocumentFile } from "@/features/purchase/po/term-document-files";

type Props = { file: File | null; onFileChange: (file: File | null) => void; error?: string; disabled?: boolean };

/** Term document upload: the shared dropzone with the term-document rules (PDF, JPEG, PNG, WebP) and no preview. */
export function TermDocumentDropzone({ file, onFileChange, error, disabled = false }: Props) {
    return <FileDropzone file={file} onFileChange={onFileChange} error={error} disabled={disabled}
        accept={TERM_DOCUMENT_ACCEPT} validate={validateTermDocumentFile} preview={false}
        hint="Seret file ke sini atau pilih file — PDF, JPEG, PNG, WebP, maks. 50 MB"
        labels={{ choose: "Pilih file", replace: "Ganti file", remove: "Hapus", removeAria: "Hapus file terpilih" }} />;
}
