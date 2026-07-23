import { useRef } from "react";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useFormFGIssuanceImportUpload } from "../use.import";
import type { ResponseFGIssuanceImportPreviewDTO } from "@erp/shared/inventory/fg/issuance/import/import.schema";

interface Props {
    onPreview: (data: ResponseFGIssuanceImportPreviewDTO) => void;
}

export function UploadPanel({ onPreview }: Props) {
    const inputRef = useRef<HTMLInputElement>(null);
    const upload = useFormFGIssuanceImportUpload();

    const onFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;
        upload.mutate(file, { onSuccess: onPreview });
    };

    return (
        <Card className="rounded-md border-border border-dashed shadow-none">
            <CardContent className="flex flex-col items-center justify-center gap-3 py-12">
                <Upload className="h-8 w-8 text-slate-300" />
                <p className="text-sm font-medium text-muted-foreground">Unggah file CSV (CODE, QTY)</p>
                <input ref={inputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={onFileChange} />
                <Button size="sm" className="font-bold" disabled={upload.isPending} onClick={() => inputRef.current?.click()}>
                    {upload.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Pilih File
                </Button>
                {upload.isError && <p className="text-xs text-destructive">{upload.error.message}</p>}
            </CardContent>
        </Card>
    );
}
