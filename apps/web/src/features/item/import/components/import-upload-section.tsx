import { useRef, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { buildItemImportTemplateCsv } from "../import-view";
import type { ItemImportRoute } from "../import.service";

interface ImportUploadSectionProps {
  type: ItemImportRoute;
  pending: boolean;
  onFile: (file: File) => void;
}

/** Step 1 of the import page: download the template and upload a CSV file (AC12, AC14). */
export function ImportUploadSection({ type, pending, onFile }: ImportUploadSectionProps) {
  // The native file input stays hidden. The Pilih File button opens it (DS-N03).
  const inputRef = useRef<HTMLInputElement>(null);

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Clear the value, so that the same file can be picked again after an upload.
    event.target.value = "";
    if (file) onFile(file);
  };

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold text-foreground">1. Unggah File</h2>
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          type="file"
          hidden
          accept=".csv,text/csv"
          disabled={pending}
          aria-label="File CSV"
          onChange={onChange}
        />
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => inputRef.current?.click()}>
          Pilih File
        </Button>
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
