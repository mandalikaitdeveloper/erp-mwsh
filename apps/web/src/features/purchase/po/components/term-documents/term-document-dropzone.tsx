// term-documents/term-document-dropzone.tsx
import { useRef, useState, type DragEvent } from "react";
import { FileUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { TERM_DOCUMENT_ACCEPT, formatFileSize, validateTermDocumentFile } from "@/features/purchase/po/term-document-files";

type Props = { file: File | null; onFileChange: (file: File | null) => void; error?: string; disabled?: boolean };

export function TermDocumentDropzone({ file, onFileChange, error, disabled = false }: Props) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [dragging, setDragging] = useState(false);
    const [localError, setLocalError] = useState<string | null>(null);
    const accept = (next: File | undefined) => {
        if (!next || disabled) return;
        const problem = validateTermDocumentFile(next);
        setLocalError(problem);
        onFileChange(problem ? null : next);
    };
    const onDrop = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragging(false); if (disabled) return; accept(event.dataTransfer.files[0]); };
    const message = localError ?? error;
    return <div className="flex flex-col gap-1.5">
        <Card onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}
            className={cn("rounded-md border-dashed shadow-none", dragging ? "border-primary bg-primary/5" : "border-border", message && "border-destructive")}>
            <CardContent className="flex flex-col items-center gap-2 p-4 text-center">
                {file
                    ? <div className="flex w-full items-center justify-between gap-2 text-left">
                        <div className="min-w-0"><p className="truncate text-xs font-bold">{file.name}</p><p className="text-[11px] text-muted-foreground">{formatFileSize(file.size)}</p></div>
                        <Button type="button" size="icon" variant="ghost" aria-label="Hapus file terpilih" disabled={disabled} onClick={() => { onFileChange(null); setLocalError(null); }}><X className="size-4" aria-hidden /></Button>
                    </div>
                    : <><FileUp className="size-6 text-muted-foreground" aria-hidden />
                        <p className="text-xs text-muted-foreground">Seret file ke sini atau pilih file — PDF, JPEG, PNG, WebP, maks. 50 MB</p></>}
                <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => inputRef.current?.click()}>{file ? "Ganti file" : "Pilih file"}</Button>
                <input ref={inputRef} type="file" accept={TERM_DOCUMENT_ACCEPT} hidden disabled={disabled} onChange={(event) => { accept(event.target.files?.[0]); event.target.value = ""; }} />
            </CardContent>
        </Card>
        {message && <p role="alert" className="text-xs text-destructive">{message}</p>}
    </div>;
}
