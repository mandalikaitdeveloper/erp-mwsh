import type { ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downloadBlob } from "@/lib/utils";
import { buildItemImportTemplateCsv } from "../import-view";
import type { ItemImportRoute } from "../import.service";

interface ImportUploadSectionProps {
  type: ItemImportRoute;
  pending: boolean;
  onFile: (file: File) => void;
}

/** Step 1 of the import page: download the template and upload a CSV file (AC12, AC14). */
export function ImportUploadSection({ type, pending, onFile }: ImportUploadSectionProps) {
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Clear the value, so that the same file can be picked again after an upload.
    event.target.value = "";
    if (file) onFile(file);
  };

  const download = () => {
    downloadBlob(new Blob([buildItemImportTemplateCsv(type)], { type: "text/csv;charset=utf-8" }), `template-import-${type}.csv`);
  };

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold text-foreground">1. Unggah File</h2>
      <div className="grid gap-1.5">
        <Label htmlFor="item-import-file">File CSV</Label>
        <Input id="item-import-file" type="file" accept=".csv,text/csv" disabled={pending} onChange={onChange} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" size="sm" onClick={download}>
          Unduh Template
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        SUPPLIER berisi kode supplier utama. Kosongkan semua kolom supplier agar supplier item tidak berubah. Pakai titik untuk desimal, tanpa pemisah ribuan.
      </p>
      {pending && <p className="text-sm text-muted-foreground">Memproses file...</p>}
    </section>
  );
}
