import { useEffect, useRef, useState, type DragEvent } from "react";
import { FileUp, X } from "lucide-react";
import { PURCHASE_SIGNED_DOCUMENT_MAX_BYTES, PURCHASE_SIGNED_DOCUMENT_MIME_TYPES } from "@erp/shared/purchase/po/signed-document/signed-document.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const DEFAULT_MIME: readonly string[] = PURCHASE_SIGNED_DOCUMENT_MIME_TYPES;

export function formatFileSize(bytes: number): string {
    const units = ["B", "KB", "MB"] as const;
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
    return `${value.toLocaleString("id-ID", { maximumFractionDigits: 1 })} ${units[unit]}`;
}

/** Client-side UX check only (FF05): PDF, JPG, PNG, 1 byte to 50 MB. The server re-validates size, MIME, and magic bytes. */
export function validateDefaultDropzoneFile(file: File): string | null {
    if (file.size === 0) return "File kosong";
    if (file.size > PURCHASE_SIGNED_DOCUMENT_MAX_BYTES) return "Ukuran maksimal 50 MB";
    if (!DEFAULT_MIME.includes(file.type)) return "Format harus PDF, JPG, atau PNG";
    return null;
}

type Labels = { choose: string; replace: string; remove: string; removeAria?: string };
const DEFAULT_LABELS: Labels = { choose: "Pilih File", replace: "Ganti File", remove: "Keluarkan" };

type Props = {
    file: File | null;
    onFileChange: (file: File | null) => void;
    error?: string;
    disabled?: boolean;
    /** Value of the `accept` attribute. Default: PDF, JPG, PNG. */
    accept?: string;
    /** Returns a message for a refused file, or null. Default: PDF, JPG, PNG, up to 50 MB. */
    validate?: (file: File) => string | null;
    /** Hint text of the empty state. */
    hint?: string;
    /** Show a local preview: `<img>` for an image, `<iframe>` for a PDF. */
    preview?: boolean;
    labels?: Labels;
};

/** Preview of a local file through an object URL; the URL is revoked when the file changes or the component unmounts. */
function FilePreview({ file }: { file: File }) {
    const [url, setUrl] = useState<string | null>(null);
    useEffect(() => {
        const next = URL.createObjectURL(file);
        setUrl(next);
        return () => { URL.revokeObjectURL(next); };
    }, [file]);
    if (!url) return null;
    if (file.type === "application/pdf") return <iframe src={url} aria-label={`Pratinjau ${file.name}`} className="h-64 w-full rounded-md border border-border" />;
    return <img src={url} alt={`Pratinjau ${file.name}`} className="max-h-64 w-full rounded-md border border-border object-contain" />;
}

export function FileDropzone({
    file, onFileChange, error, disabled = false,
    accept = PURCHASE_SIGNED_DOCUMENT_MIME_TYPES.join(","),
    validate = validateDefaultDropzoneFile,
    hint = "Seret file ke sini atau pilih file — PDF, JPG, PNG, maks. 50 MB",
    preview = true, labels = DEFAULT_LABELS,
}: Props) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [dragging, setDragging] = useState(false);
    const [localError, setLocalError] = useState<string | null>(null);
    const take = (next: File | undefined) => {
        if (!next || disabled) return;
        const problem = validate(next);
        setLocalError(problem);
        onFileChange(problem ? null : next);
    };
    const onDrop = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragging(false); if (disabled) return; take(event.dataTransfer.files[0]); };
    const message = localError ?? error;
    return <div className="flex flex-col gap-1.5">
        <Card onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}
            className={cn("rounded-md border-dashed shadow-none", dragging ? "border-primary bg-primary/5" : "border-border", message && "border-destructive")}>
            <CardContent className="flex flex-col items-center gap-2 p-4 text-center">
                {file
                    ? <>
                        <div className="flex w-full items-center justify-between gap-2 text-left">
                            <div className="min-w-0"><p className="truncate text-xs font-bold">{file.name}</p><p className="text-[11px] text-muted-foreground">{formatFileSize(file.size)}</p></div>
                            <Button type="button" size="icon" variant="ghost" aria-label={labels.removeAria ?? labels.remove} disabled={disabled} onClick={() => { onFileChange(null); setLocalError(null); }}><X className="size-4" aria-hidden /></Button>
                        </div>
                        {preview && <FilePreview file={file} />}
                    </>
                    : <><FileUp className="size-6 text-muted-foreground" aria-hidden /><p className="text-xs text-muted-foreground">{hint}</p></>}
                <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => inputRef.current?.click()}>{file ? labels.replace : labels.choose}</Button>
                <input ref={inputRef} type="file" accept={accept} hidden disabled={disabled} onChange={(event) => { take(event.target.files?.[0]); event.target.value = ""; }} />
            </CardContent>
        </Card>
        {message && <p role="alert" className="text-xs text-destructive">{message}</p>}
    </div>;
}
