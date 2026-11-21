import { useId, useRef, useState, type DragEvent } from "react";
import { FileUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { QC_ATTACHMENT_ACCEPT, formatFileSize } from "@/features/qc/attachment/qc-attachment-files";
import { selectQCFile, type QCFileSelection } from "@/features/qc/qc-file-selection";
import { validateArrivalFile, type ArrivalFileArea } from "../incoming-forms";

type AreaProps = {
  area: ArrivalFileArea;
  title: string;
  hint: string;
  files: readonly QCFileSelection[];
  // The files of the other area count toward the same limits.
  otherFiles: readonly QCFileSelection[];
  onChange: (files: QCFileSelection[]) => void;
  // A message from the form: the required check or a server issue for this area.
  error?: string;
  disabled: boolean;
};

// One upload area of the Catat Kedatangan dialog. It checks each file when chosen (UX only; the server
// checks again), keeps the accepted files, and shows the first refusal under the area.
function ArrivalFileAreaField({ area, title, hint, files, otherFiles, onChange, error, disabled }: AreaProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const accept = (chosen: readonly File[]) => {
    let next = [...files];
    let problem: string | null = null;
    for (const file of chosen) {
      const current = area === "sj" ? { sj: next.map((item) => item.file), packing_list: otherFiles.map((item) => item.file) }
        : { sj: otherFiles.map((item) => item.file), packing_list: next.map((item) => item.file) };
      problem = validateArrivalFile(file, current, area);
      if (problem) break;
      next = [...next, selectQCFile(file)];
    }
    setLocalError(problem);
    if (next.length !== files.length) onChange(next);
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (!disabled) accept(Array.from(event.dataTransfer.files));
  };
  const message = localError ?? error;

  return (
    <div role="group" aria-labelledby={titleId} className="flex flex-col gap-1.5">
      <p id={titleId} className="text-[10px] font-extrabold uppercase text-muted-foreground">{title}</p>
      <Card
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn("rounded-md border-dashed shadow-none", dragging ? "border-primary bg-primary/5" : "border-border", message && "border-destructive")}
      >
        <CardContent className="flex flex-col gap-2 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <FileUp className="size-4 shrink-0" aria-hidden />
              {hint}
            </p>
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => inputRef.current?.click()}>
              Pilih file<span className="sr-only"> {title}</span>
            </Button>
          </div>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={QC_ATTACHMENT_ACCEPT}
            className="hidden"
            tabIndex={-1}
            disabled={disabled}
            aria-label={`File ${title}`}
            onChange={(event) => {
              accept(Array.from(event.target.files ?? []));
              event.target.value = "";
            }}
          />
          {files.length > 0 && (
            <ul className="flex flex-col gap-1">
              {files.map(({ id, file }) => (
                <li key={id} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold">{file.name}</p>
                    <p className="text-[11px] text-muted-foreground">{formatFileSize(file.size)}</p>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    disabled={disabled}
                    aria-label={`Hapus file ${file.name}`}
                    onClick={() => {
                      setLocalError(null);
                      onChange(files.filter((item) => item.id !== id));
                    }}
                  >
                    <X className="size-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      {message && <p role="alert" className="text-xs text-destructive">{message}</p>}
    </div>
  );
}

// The two areas of the arrival: Surat Jalan (required) and Packing List (optional).
export function IncomingCreateFiles({ sjFiles, packingFiles, onSjChange, onPackingChange, sjError, packingError, disabled }: {
  sjFiles: readonly QCFileSelection[];
  packingFiles: readonly QCFileSelection[];
  onSjChange: (files: QCFileSelection[]) => void;
  onPackingChange: (files: QCFileSelection[]) => void;
  sjError?: string;
  packingError?: string;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <ArrivalFileAreaField
        area="sj"
        title="Surat Jalan (wajib)"
        hint="PDF, JPG, PNG, atau WebP. Maks. 50 MB per file."
        files={sjFiles}
        otherFiles={packingFiles}
        onChange={onSjChange}
        error={sjError}
        disabled={disabled}
      />
      <ArrivalFileAreaField
        area="packing_list"
        title="Packing List (opsional)"
        hint="Maksimal 5 file per simpan, total 100 MB."
        files={packingFiles}
        otherFiles={sjFiles}
        onChange={onPackingChange}
        error={packingError}
        disabled={disabled}
      />
    </div>
  );
}
