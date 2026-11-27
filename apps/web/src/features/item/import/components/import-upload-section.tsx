import type { ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
    if (file) onFile(file);
  };

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold text-foreground">1. Unggah File</h2>
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid min-w-64 gap-1.5">
          <Label htmlFor="import-file">File CSV</Label>
          <Input id="import-file" type="file" accept=".csv,text/csv" disabled={pending} onChange={onChange} />
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => downloadTemplate(type)}>
          Unduh Template
        </Button>
      </div>
      {pending && <p className="text-sm text-muted-foreground">Memproses file...</p>}
    </section>
  );
}

function downloadTemplate(type: ItemImportRoute) {
  const blob = new Blob([buildItemImportTemplateCsv(type)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `template-import-${type}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
