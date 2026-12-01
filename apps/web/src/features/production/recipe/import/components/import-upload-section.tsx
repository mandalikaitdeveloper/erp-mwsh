import { useRef, useState, type ChangeEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface ImportUploadSectionProps {
    pending: boolean;
    /** The message of a refused file, or null. */
    errorText: string | null;
    onUpload: (file: File) => void;
}

/** Step 1 of the import: choose a CSV file, then start the preview (ui.md → Import page). */
export function ImportUploadSection({ pending, errorText, onUpload }: ImportUploadSectionProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [file, setFile] = useState<File | null>(null);

    const onChange = (event: ChangeEvent<HTMLInputElement>) => {
        const picked = event.target.files?.[0] ?? null;
        // Clear the value, so that the same file can be picked again after a refusal.
        event.target.value = "";
        if (picked) setFile(picked);
    };

    return (
        <section className="grid gap-4 rounded-lg border border-border bg-card p-4">
            <h2 className="text-sm font-semibold text-foreground">Pilih File</h2>
            <input
                ref={inputRef}
                type="file"
                accept=".csv,text/csv"
                aria-label="File CSV"
                className="hidden"
                disabled={pending}
                onChange={onChange}
            />
            <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="outline" disabled={pending} onClick={() => inputRef.current?.click()}>
                    Pilih File CSV
                </Button>
                <span className="text-sm text-muted-foreground">{file ? file.name : "Belum ada file dipilih"}</span>
                <Button
                    type="button"
                    disabled={!file || pending}
                    onClick={() => {
                        if (file) onUpload(file);
                    }}
                >
                    Lihat Preview
                </Button>
            </div>
            <p className="text-sm text-muted-foreground">CSV, maksimal 10 MiB.</p>
            <p className="text-sm text-muted-foreground">Header wajib: FG SKU, RM SKU, QUANTITY, dan USE SIZE CALC.</p>
            <p className="text-sm text-muted-foreground">Kolom DESCRIPTION, FG NAME, FG UNIT, RM NAME, dan RM UNIT diabaikan.</p>
            {pending && <p className="text-sm text-muted-foreground">Memproses file...</p>}
            {errorText && (
                <Alert variant="destructive">
                    <AlertTitle>File belum bisa dipakai</AlertTitle>
                    <AlertDescription>{errorText}</AlertDescription>
                </Alert>
            )}
        </section>
    );
}
