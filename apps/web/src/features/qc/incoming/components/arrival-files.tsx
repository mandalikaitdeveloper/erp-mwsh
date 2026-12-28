import { useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { FileUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { QC_ATTACHMENT_ACCEPT, formatFileSize } from "@/features/qc/attachment/qc-attachment-files";
import { selectQCFile, type QCFileSelection } from "@/features/qc/qc-file-selection";
import { ARRIVAL_DOCUMENT_KINDS, validateArrivalFile, type ArrivalDocument, type ArrivalFileArea } from "../incoming-forms";

type AreaProps = {
  area: ArrivalFileArea;
  title: string;
  // The required mark after the title, and a note such as "(min. 1 file)" after the mark.
  required?: boolean;
  titleNote?: string;
  hint: string;
  files: readonly QCFileSelection[];
  // The files of the other area count toward the same limits.
  otherFiles?: readonly QCFileSelection[];
  onChange: (files: QCFileSelection[]) => void;
  // A message from the form: the required check or a server issue for this area.
  error?: string;
  disabled: boolean;
  // An extra control on each listed file, such as the kind of an arrival document.
  renderFileControl?: (file: QCFileSelection) => ReactNode;
};

// One upload area. It checks each file when chosen (UX only; the server checks again), keeps the accepted files,
// and shows the first refusal under the area.
export function ArrivalFileAreaField({ area, title, required, titleNote, hint, files, otherFiles = [], onChange, error, disabled, renderFileControl }: AreaProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const errorId = useId();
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
      <p id={titleId} className="text-[10px] font-extrabold uppercase text-muted-foreground">
        {title}
        {required && <span className="text-destructive ml-1">*</span>}
        {titleNote && <span className="ml-1 font-normal normal-case">{titleNote}</span>}
      </p>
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
            <Button type="button" size="sm" variant="outline" disabled={disabled} data-field-error={message ? "" : undefined}
              aria-describedby={message ? errorId : undefined} onClick={() => inputRef.current?.click()}>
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
              {files.map((selection) => (
                <li key={selection.id} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold">{selection.file.name}</p>
                    <p className="text-[11px] text-muted-foreground">{formatFileSize(selection.file.size)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {renderFileControl?.(selection)}
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      disabled={disabled}
                      aria-label={`Hapus file ${selection.file.name}`}
                      onClick={() => {
                        setLocalError(null);
                        onChange(files.filter((item) => item.id !== selection.id));
                      }}
                    >
                      <X className="size-4" aria-hidden />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      {message && <p id={errorId} role="alert" className="text-xs text-destructive">{message}</p>}
    </div>
  );
}

const KIND_LABEL = { DELIVERY_NOTE: "Surat Jalan", PACKING_LIST: "Packing List" } as const;

// The one document area of the arrival. A file is a Surat Jalan or a Packing List; a new file is a Packing List.
// Every file counts toward the limits of one area, so the area checks its files as Packing List files.
export function ArrivalFiles({ documents, onChange, error, disabled }: {
  documents: readonly ArrivalDocument[];
  onChange: (documents: ArrivalDocument[]) => void;
  error?: string;
  disabled: boolean;
}) {
  const kindOf = (id: string) => documents.find((document) => document.selection.id === id)?.kind ?? "PACKING_LIST";
  const setKind = (id: string, value: string) => {
    const kind = ARRIVAL_DOCUMENT_KINDS.find((item) => item === value);
    if (kind === undefined) return;
    onChange(documents.map((document) => (document.selection.id === id ? { ...document, kind } : document)));
  };

  return (
    <ArrivalFileAreaField
      area="packing_list"
      title="Dokumen kedatangan"
      hint="Minimal 1 file Surat Jalan atau Packing List. PDF, JPG, PNG, atau WebP. Maks. 50 MB per file, 5 file, total 100 MB."
      files={documents.map((document) => document.selection)}
      onChange={(files) => onChange(files.map((selection) => ({ selection, kind: kindOf(selection.id) })))}
      error={error}
      disabled={disabled}
      renderFileControl={(selection) => (
        <Select value={kindOf(selection.id)} onValueChange={(value) => setKind(selection.id, value)} disabled={disabled}>
          <SelectTrigger size="sm" aria-label={`Jenis ${selection.file.name}`} className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ARRIVAL_DOCUMENT_KINDS.map((kind) => (
              <SelectItem key={kind} value={kind}>{KIND_LABEL[kind]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );
}
