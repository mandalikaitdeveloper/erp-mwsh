import { CsvRulesAlert } from "@/components/import/csv-rules-alert";
import { useRef, useState } from "react";
import { FileText, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useFormFGIssuanceImportUpload } from "../use.import";
import type { ResponseFGIssuanceImportPreviewDTO } from "@erp/shared/inventory/issuance/fg/import/import.schema";

interface Props {
    onPreview: (data: ResponseFGIssuanceImportPreviewDTO) => void;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;

export function UploadPanel({ onPreview }: Props) {
    const inputRef = useRef<HTMLInputElement>(null);
    const upload = useFormFGIssuanceImportUpload();
    const [isDragging, setIsDragging] = useState(false);
    const [fileError, setFileError] = useState<string | null>(null);

    const selectFile = (file: File, input?: HTMLInputElement) => {
        if (upload.isPending) return;
        setFileError(null);
        if (!file.name.toLowerCase().endsWith(".csv")) {
            setFileError("Format tidak didukung. Unggah file CSV.");
            if (input) input.value = "";
            return;
        }
        if (file.size > MAX_FILE_BYTES) {
            setFileError("Ukuran file melebihi batas 10 MB.");
            if (input) input.value = "";
            return;
        }
        upload.mutate(file, {
            onSuccess: onPreview,
            onError: () => {
                if (input) input.value = "";
            },
        });
    };

    return (
        <Card
            data-testid="fg-issuance-import-dropzone"
            className={cn(
                "rounded-md border-2 border-dashed shadow-none transition-colors",
                isDragging ? "border-primary bg-primary/5" : "border-border bg-muted/20",
            )}
            onDragOver={(event) => {
                event.preventDefault();
                if (!upload.isPending) setIsDragging(true);
            }}
            onDragLeave={(event) => { event.preventDefault(); setIsDragging(false); }}
            onDrop={(event) => {
                event.preventDefault();
                setIsDragging(false);
                if (upload.isPending) return;
                const file = event.dataTransfer.files?.[0];
                if (file) selectFile(file);
            }}
        >
            <CardContent className="flex flex-col items-center justify-center gap-6 px-4 py-16 text-center md:py-20">
                <div className={cn("rounded-full p-5", isDragging ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary")}>
                    <Upload className="h-12 w-12" />
                </div>
                <div>
                    <h2 className="text-xl font-bold uppercase tracking-tight text-foreground">
                        {isDragging ? "Lepas file di sini" : "Upload data Pengeluaran FG"}
                    </h2>
                    <p className="mt-2 text-sm text-muted-foreground">Seret dan lepas file CSV, atau pilih file dari perangkat.</p>
                </div>
                <div className="w-full rounded-md border border-border bg-background p-4 text-left text-xs text-muted-foreground">
                    <p className="font-bold text-foreground">Multi-channel: SKU,&lt;kode channel master&gt;,...</p>
                    <p className="mt-2">Gunakan kode channel aktif sebagai header. Channel ALL tidak diperbolehkan.</p>
                    <p className="mt-1">Sel kosong mempertahankan nilai lama; angka 0 hanya ditulis bila menimpa nilai bukan nol. Channel yang tidak ada di file tidak diubah.</p>
                    <p className="mt-1">Format lama CODE,QTY tetap didukung dengan satu channel pilihan.</p>
                </div>
                <CsvRulesAlert />
                <input
                    ref={inputRef}
                    id="fg-issuance-import-file"
                    aria-label="File CSV Pengeluaran FG"
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    disabled={upload.isPending}
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) selectFile(file, event.target);
                    }}
                />
                <Button type="button" size="lg" className="font-black uppercase tracking-widest" disabled={upload.isPending} onClick={() => inputRef.current?.click()}>
                    {upload.isPending
                        ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        : <FileText className="mr-2 h-4 w-4" />}
                    Pilih File
                </Button>
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Format: CSV (Max 10MB)</p>
                {(fileError || upload.isError) && (
                    <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
                        {fileError || (upload.error instanceof Error ? upload.error.message : "Upload gagal")}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
