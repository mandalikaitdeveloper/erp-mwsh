import { useState, type ComponentProps } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import { QC_DOCUMENT_TYPE } from "../../components/qc-labels";
import { PACKING_LIST_REQUIRED_MESSAGE } from "../incoming-forms";
import { ArrivalFileAreaField } from "./arrival-files";
import type { ReceiveFormValues } from "./receive-item";
import { formatSjDate, formatSjNumber } from "../../qc-format";
import type { StoredSjField } from "./receive-stored-sj";

type FileField = "sj_files" | "packing_list_files";
type DocumentProblem = { field: "sj_number" | "sj_date" | FileField; message: string };

// final-decision BR24: a Packing List file and the SJ number, date, and file are required. A stored file counts.
export const receiveDocumentProblems = (
  values: Pick<ReceiveFormValues, "sj_number" | "sj_date" | FileField>, incoming: Pick<ResponseQCIncomingDTO, "sj_number">, stored: { packingList: boolean; sj: boolean },
): DocumentProblem[] => {
  const problems: DocumentProblem[] = [];
  if (!stored.packingList && values.packing_list_files.length === 0) problems.push({ field: "packing_list_files", message: PACKING_LIST_REQUIRED_MESSAGE });
  if (values.sj_number.trim() === "") {
    problems.push({ field: "sj_number", message: incoming.sj_number ? `Nomor SJ sudah tersimpan (${incoming.sj_number}) dan tidak bisa dikosongkan` : "Nomor SJ wajib diisi" });
  }
  if (!values.sj_date) problems.push({ field: "sj_date", message: "Tanggal SJ wajib diisi" });
  if (!stored.sj && values.sj_files.length === 0) problems.push({ field: "sj_files", message: "File Surat Jalan wajib diunggah" });
  return problems;
};

/** The documents of Terima Fisik: a Packing List file and the SJ number, date, and file are required (final-decision BR24). */
export function ReceiveDocuments({ form, stored, locked, onPreview, sjConflicts = {}, onUseServer }: {
  form: UseFormReturn<ReceiveFormValues>;
  /** The server value of each SJ field whose stored value changed after an edit of the warehouse (D12, AB28). */
  sjConflicts?: Partial<Record<StoredSjField, string>>;
  /** "Pakai data server": the field takes the server value, and its conflict ends. */
  onUseServer?: (field: StoredSjField) => void;
  /** Every active stored document of the arrival (arrival-document BR14). */
  stored: readonly ResponseQCAttachmentDTO[];
  locked: boolean;
  /** Undefined without the download right. */
  onPreview?: ((attachment: ResponseQCAttachmentDTO) => void) | undefined;
}) {
  const { errors } = form.formState;
  const sjFiles = form.watch("sj_files");
  const packingListFiles = form.watch("packing_list_files");
  const packingLists = stored.filter((attachment) => attachment.document_type === "PACKING_LIST");
  const hasSjFile = stored.some((attachment) => attachment.document_type === "SURAT_JALAN");
  const others = stored.filter((attachment) => attachment.document_type !== "PACKING_LIST");
  const change = (field: FileField) => (files: QCFileSelection[]) => {
    form.setValue(field, files);
    form.clearErrors(field);
  };
  return (
    <>
      <fieldset className="flex flex-col gap-3 rounded-md border border-border p-3">
        <legend className="px-1 text-sm font-bold text-foreground">Packing List</legend>
        <StoredDocuments title="Packing List tersimpan" documents={packingLists} onPreview={onPreview} />
        <UploadArea stored={packingLists.length > 0} area="packing_list" title="Tambah file Packing List" files={packingListFiles} otherFiles={sjFiles} onChange={change("packing_list_files")}
          hint={packingLists.length > 0 ? "Halaman atau file lain" : "Wajib: belum ada file Packing List"}
          error={errors.packing_list_files?.message} disabled={locked} />
      </fieldset>
      <fieldset className="flex flex-col gap-3 rounded-md border border-border p-3">
        <legend className="px-1 text-sm font-bold text-foreground">Surat Jalan</legend>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1">
            <InputForm name="sj_number" control={form.control} label="Nomor SJ" required maxLength={100} error={errors.sj_number} />
            <ServerValue label="nomor SJ" value={sjConflicts.sj_number} text={formatSjNumber} onUse={() => onUseServer?.("sj_number")} />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <DatePickerForm name="sj_date" control={form.control} label="Tanggal SJ" required error={errors.sj_date} />
            <ServerValue label="tanggal SJ" value={sjConflicts.sj_date} text={formatSjDate} onUse={() => onUseServer?.("sj_date")} />
          </div>
        </div>
        <StoredDocuments title="Dokumen tersimpan" documents={others} onPreview={onPreview} />
        <UploadArea stored={hasSjFile} area="sj" title="Tambah file Surat Jalan" hint={hasSjFile ? "Halaman atau file lain" : "Wajib: PDF atau foto Surat Jalan"} files={sjFiles} otherFiles={packingListFiles}
          onChange={change("sj_files")} error={errors.sj_files?.message} disabled={locked} />
      </fieldset>
    </>
  );
}

/** The server value of a conflicting SJ field with its resolution "Pakai data server" (D12, DS-M06). Nothing without a conflict. */
function ServerValue({ label, value, text, onUse }: {
  /** Lower case, so that the field label stays the only label of its field. */
  label: string; value: string | undefined; text: (value: string) => string; onUse: () => void }) {
  if (value === undefined) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
      <span className="whitespace-pre-wrap break-all">Data server: {text(value)}</span>
      <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs max-sm:min-h-11" aria-label={`Pakai data server untuk ${label}`} onClick={onUse}>
        Pakai data server
      </Button>
    </p>
  );
}

/** With a stored file there is nothing to upload, so the area waits behind a button. A chosen file or an error keeps it open. */
function UploadArea({ stored, ...area }: ComponentProps<typeof ArrivalFileAreaField> & { stored: boolean }) {
  const [opened, setOpened] = useState(false);
  if (!stored || opened || area.files.length > 0 || area.error) return <ArrivalFileAreaField {...area} />;
  return (
    <Button type="button" variant="ghost" size="sm" className="w-fit px-2 max-sm:h-11" disabled={area.disabled} onClick={() => setOpened(true)}>
      <Plus className="mr-1.5 size-3.5" aria-hidden /> {area.title}
    </Button>
  );
}

/** The stored files of an arrival as text, each with "Lihat" when the user may download (also "Ubah Terima Fisik"). */
export function StoredDocuments({ title, documents, onPreview }: {
  title: string;
  documents: readonly ResponseQCAttachmentDTO[];
  onPreview: ((attachment: ResponseQCAttachmentDTO) => void) | undefined;
}) {
  if (documents.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[10px] font-extrabold uppercase text-muted-foreground">{title}</p>
      <ul className="flex flex-col gap-1">
        {documents.map((attachment) => (
          <li key={attachment.slug} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1">
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-xs font-bold">{attachment.original_name}</span>
              <span className="text-[10px] text-muted-foreground">{QC_DOCUMENT_TYPE[attachment.document_type]}</span>
            </span>
            {onPreview && (
              <Button type="button" variant="ghost" size="sm" className="max-sm:h-11" onClick={() => onPreview(attachment)}>
                Lihat<span className="sr-only"> {attachment.original_name}</span>
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
