import { useState, type ComponentProps } from "react";
import { Controller, useWatch, type UseFormReturn } from "react-hook-form";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import { QC_DOCUMENT_TYPE } from "@/features/qc/components/qc-labels";
import { receiveAbsentSjDate } from "../incoming-forms";
import { ArrivalFileAreaField } from "./arrival-files";
import { InternalSjBadge } from "./internal-batch-badge";
import { INTERNAL_NUMBER_EMPTY_MESSAGE } from "./internal-batch-number";
import type { ReceiveFormValues } from "./receive-item";
import { formatSjDate, formatSjNumber } from "@/features/qc/qc-format";
import type { StoredSjField } from "./receive-stored-sj";

type FileField = "sj_files" | "packing_list_files";
// The document check of Terima Fisik (final-decision BR24) stands in incoming-forms.ts → receiveDocumentProblems.

/**
 * The documents of Terima Fisik: a Packing List file and the SJ number, date, and file are required (final-decision BR24).
 * "Tidak ada nomor SJ" replaces the SJ inputs with the internal number and its date as text, and makes the file optional
 * (BR63–BR66).
 */
export function ReceiveDocuments({ form, stored, locked, onPreview, sjConflicts = {}, onUseServer, sjMark }: {
  form: UseFormReturn<ReceiveFormValues>;
  /** "Tidak ada nomor SJ" with the stored SJ date; undefined while the Incoming stores an SJ number (BR63, AC92). */
  sjMark?: { storedSjDate: string | null } | undefined;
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
  const sjAbsent = form.watch("delivery_note_number_absent") && sjMark !== undefined;
  const packingLists = stored.filter((attachment) => attachment.document_type === "PACKING_LIST");
  const hasSjFile = stored.some((attachment) => attachment.document_type === "DELIVERY_NOTE");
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
        {sjMark && <SjAbsentMark form={form} storedSjDate={sjMark.storedSjDate} />}
        {sjAbsent
          ? <AbsentSjText form={form} storedSjDate={sjMark?.storedSjDate ?? null} />
          : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1">
                <InputForm name="delivery_note_number" control={form.control} label="Nomor SJ" required maxLength={100} error={errors.delivery_note_number} />
                <ServerValue label="nomor SJ" value={sjConflicts.delivery_note_number} text={formatSjNumber} onUse={() => onUseServer?.("delivery_note_number")} />
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <DatePickerForm name="delivery_note_date" control={form.control} label="Tanggal SJ" required error={errors.delivery_note_date} />
                <ServerValue label="tanggal SJ" value={sjConflicts.delivery_note_date} text={formatSjDate} onUse={() => onUseServer?.("delivery_note_date")} />
              </div>
            </div>
          )}
        <StoredDocuments title="Dokumen tersimpan" documents={others} onPreview={onPreview} />
        <UploadArea stored={hasSjFile} area="sj" title="Tambah file Surat Jalan" files={sjFiles} otherFiles={packingListFiles}
          hint={hasSjFile ? "Halaman atau file lain" : sjAbsent ? "Opsional: PDF atau foto Surat Jalan" : "Wajib: PDF atau foto Surat Jalan"}
          onChange={change("sj_files")} error={errors.sj_files?.message} disabled={locked} />
      </fieldset>
    </>
  );
}

/**
 * "Tidak ada nomor SJ" (BR63). A change empties the SJ number and puts the stored SJ date back, so an uncheck shows them as
 * ui.md says, and clears the messages of the SJ fields and file.
 */
function SjAbsentMark({ form, storedSjDate }: { form: UseFormReturn<ReceiveFormValues>; storedSjDate: string | null }) {
  return (
    <Controller control={form.control} name="delivery_note_number_absent" render={({ field }) => (
      // The whole row is the label, so a tap anywhere on its 44 px toggles the box (lot-inspection ui.md → Accessibility).
      <label htmlFor="delivery_note_number_absent" className="flex cursor-pointer items-center gap-2 max-sm:min-h-11">
        <Checkbox id="delivery_note_number_absent" checked={field.value === true} onCheckedChange={(checked) => {
          field.onChange(checked === true);
          form.setValue("delivery_note_number", "");
          form.setValue("delivery_note_date", storedSjDate ?? "");
          form.clearErrors(["delivery_note_number", "delivery_note_date", "sj_files"]);
        }} />
        <span className="text-xs font-medium text-foreground">Tidak ada nomor SJ</span>
      </label>
    )} />
  );
}

/**
 * The SJ data of a receipt with "Tidak ada nomor SJ" as text (BR64, BR65): the value of "Nomor internal" with its mark, and the
 * stored SJ date, else Tanggal terima.
 */
function AbsentSjText({ form, storedSjDate }: { form: UseFormReturn<ReceiveFormValues>; storedSjDate: string | null }) {
  const [number, receivedOn] = useWatch({ control: form.control, name: ["internal_batch_number", "received_on"] });
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Nomor SJ</span>
        <div className="flex min-h-9 flex-wrap items-center gap-1.5 text-sm">
          {number.trim() === ""
            ? <span className="text-muted-foreground">{INTERNAL_NUMBER_EMPTY_MESSAGE}</span>
            : <><strong className="whitespace-pre-wrap break-all">{number}</strong><InternalSjBadge /></>}
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Tanggal SJ</span>
        <span className="flex min-h-9 items-center text-sm">{formatSjDate(receiveAbsentSjDate(storedSjDate, receivedOn))}</span>
      </div>
    </div>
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
