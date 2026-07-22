import { useState } from "react";
import { usePageTitle } from "@/components/providers/page-title";
import { UploadPanel } from "./upload-panel";
import { PreviewTable } from "./preview-table";
import { ProgressPanel } from "./progress-panel";
import type { ResponseFGIssuanceImportPreviewDTO } from "../import.schema";

export function IssuanceImport() {
    usePageTitle("Import Pengeluaran FG");
    const [preview, setPreview] = useState<ResponseFGIssuanceImportPreviewDTO | null>(null);
    const [importId, setImportId] = useState<string | null>(null);

    return (
        <div className="flex w-full flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                    Import Pengeluaran FG
                </h1>
                <p className="text-sm text-muted-foreground font-medium">Unggah CSV, tinjau preview, lalu jalankan import.</p>
            </div>
            {!preview && <UploadPanel onPreview={setPreview} />}
            {preview && !importId && <PreviewTable preview={preview} onExecuted={setImportId} />}
            {importId && <ProgressPanel importId={importId} />}
        </div>
    );
}
