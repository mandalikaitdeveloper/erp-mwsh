import { useEffect, useState } from "react";
import { useFieldArray, useForm, type FieldPath, type UseFormSetError } from "react-hook-form";
import { PackageCheck, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";
import {
  RequestQCIncomingSchema,
  validateQCIncomingRequest,
  type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { useIncomingMutationSession, useIncomingReceive } from "../use.incoming";
import { SJ_FILE_REQUIRED_MESSAGE, buildReceiveItems, type ReceiveRow } from "../incoming-forms";
import { applyQCIssues, optionalText, showQCApiError, todayInJakarta, type QCPathMapper } from "../../qc-form";
import { useQCDialogSession } from "../../use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError, QCQty } from "../../components/qc-ui";
import { ArrivalFileAreaField } from "./arrival-files";

type Values = {
  received_on: string;
  notes: string;
  rows: ReceiveRow[];
  sj_number: string;
  sj_date: string;
  sj_files: QCFileSelection[];
};
type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];

// Client check with the same picks as the receive route; the API stays the authority.
const ReceiveCheckSchema = RequestQCIncomingSchema
  .pick({ received_on: true, notes: true, items: true })
  .required({ received_on: true, items: true })
  .superRefine(validateQCIncomingRequest);

const ROW_FIELDS = ["received_qty", "supplier_batch", "over_receipt_reason"] as const;
const isRowField = (value: string | undefined): value is (typeof ROW_FIELDS)[number] => ROW_FIELDS.some((field) => field === value);

const pathMapper = (wireRows: readonly number[]) => (path: string): FieldPath<Values> | null => {
  if (path === "received_on" || path === "notes" || path === "sj_number" || path === "sj_date") return path;
  // A refused Surat Jalan file (size, type, or the file rule of the server) shows on the file area.
  if (path === "sj_files" || path.startsWith("sj_files.")) return "sj_files";
  const match = /^items\.(\d+)(?:\.(\w+))?$/.exec(path);
  const row = match ? wireRows[Number(match[1])] : undefined;
  if (!match || row === undefined) return null;
  // A duplicate PO item without a different batch is reported on the item; show it on the batch field.
  const field = match[2] ?? "supplier_batch";
  return isRowField(field) ? `rows.${row}.${field}` : null;
};

const initialRows = (items: Item[]): ReceiveRow[] =>
  items.map((item) => ({ po_item_slug: item.po_item_slug, received_qty: item.sj_qty, supplier_batch: "", over_receipt_reason: "" }));

// The SJ data prefills from the arrival. Files are always new selections; the stored ones stay on the arrival.
const initialValues = (incoming: ResponseQCIncomingDTO): Values => ({
  received_on: todayInJakarta(),
  notes: "",
  rows: initialRows(incoming.items ?? []),
  sj_number: incoming.sj_number ?? "",
  sj_date: incoming.sj_date ?? "",
  sj_files: [],
});

type SJProblem = { field: "sj_number" | "sj_date" | "sj_files"; message: string };

// BR3 and BR4: the receive needs an SJ number, an SJ date, and an SJ file unless one is stored.
const sjProblems = (values: Values, hasStoredSjFile: boolean): SJProblem[] => {
  const problems: SJProblem[] = [];
  if (values.sj_number.trim() === "") problems.push({ field: "sj_number", message: "Nomor SJ wajib diisi" });
  if (!values.sj_date) problems.push({ field: "sj_date", message: "Tanggal SJ wajib diisi" });
  if (!hasStoredSjFile && values.sj_files.length === 0) problems.push({ field: "sj_files", message: SJ_FILE_REQUIRED_MESSAGE });
  return problems;
};

// A server refusal of the receive: the SJ file and the receive date show on their fields; the rest follows the shared mapping.
const showReceiveError = (error: unknown, setError: UseFormSetError<Values>, mapPath: QCPathMapper<Values>) => {
  const code = apiErrorCode(error);
  if (code === "QC_SJ_DOCUMENT_REQUIRED") setError("sj_files", { type: "server", message: SJ_FILE_REQUIRED_MESSAGE });
  else if (code === "STOCK_DATE_INVALID" && error instanceof ApiClientError) setError("received_on", { type: "server", message: error.message });
  else showQCApiError(error, setError, mapPath);
};

export function IncomingReceiveDialog({ open, onOpenChange, incoming, canPreview = false }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incoming: ResponseQCIncomingDTO;
  // The caller decides from the Purchase category read key: a preview needs the download right.
  canPreview?: boolean;
}) {
  // One key per dialog open: a retry after an error keeps it, a new open gets a new one (FS10).
  const sessionId = useIncomingMutationSession(open);
  const receive = useIncomingReceive(incoming.slug, sessionId);
  const items = incoming.items ?? [];
  const storedSj = (incoming.attachments ?? []).filter((attachment) => attachment.deleted_at === null && attachment.document_type === "SURAT_JALAN");
  const [previewing, setPreviewing] = useState<ResponseQCAttachmentDTO | null>(null);
  const form = useForm<Values>({ defaultValues: initialValues(incoming) });
  const startRequest = useQCDialogSession(open);
  const rows = useFieldArray({ control: form.control, name: "rows" });
  const { errors, isSubmitting } = form.formState;
  const watched = form.watch("rows");
  const sjFiles = form.watch("sj_files");

  // Reset only when the dialog opens: a 409 reload keeps the entered quantities and the message.
  useEffect(() => {
    if (open) form.reset(initialValues(incoming));
  }, [open, form]);

  const receivedFor = (poItemSlug: string): number =>
    watched.filter((row) => row.po_item_slug === poItemSlug).reduce((sum, row) => sum + (row.received_qty ?? 0), 0);

  const submit = form.handleSubmit(async (values) => {
    const allocated = new Map(items.map((item) => [item.po_item_slug, item.allocated_qty]));
    const { items: wireItems, wireRows } = buildReceiveItems(values.rows, allocated);
    const body = { received_on: values.received_on, notes: optionalText(values.notes), items: wireItems };
    const mapPath = pathMapper(wireRows);
    const checked = ReceiveCheckSchema.safeParse(body);
    const problems = sjProblems(values, storedSj.length > 0);
    if (!checked.success) applyQCIssues(checked.error.issues, form.setError, mapPath);
    for (const problem of problems) form.setError(problem.field, { type: "validate", message: problem.message });
    if (!checked.success || problems.length > 0) return;
    const isCurrent = startRequest();
    try {
      await receive.mutateAsync({
        ...body,
        sj_number: values.sj_number.trim(),
        sj_date: values.sj_date,
        sj_files: values.sj_files,
        expected_version: incoming.version,
        expected_po_version: incoming.po.version,
      });
      if (!isCurrent()) return;
      onOpenChange(false);
    } catch (error) {
      if (isCurrent()) showReceiveError(error, form.setError, mapPath);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <QCDialogHeader
          icon={PackageCheck}
          title="Terima Fisik ke Gudang QC"
          description={`Barang masuk HOLD di ${incoming.qc_warehouse.name}. Item yang tidak datang tetap menjadi sisa PO.`}
        />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-4">
          <DatePickerForm name="received_on" control={form.control} label="Tanggal terima fisik" required error={errors.received_on} />
          <fieldset className="flex flex-col gap-3 rounded-md border border-border p-3">
            <legend className="px-1 text-sm font-bold text-foreground">Surat Jalan</legend>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <InputForm name="sj_number" control={form.control} label="Nomor SJ" required maxLength={100} error={errors.sj_number} />
              <DatePickerForm name="sj_date" control={form.control} label="Tanggal SJ" required error={errors.sj_date} />
            </div>
            {storedSj.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <p className="text-[10px] font-extrabold uppercase text-muted-foreground">File SJ tersimpan</p>
                <ul className="flex flex-col gap-1">
                  {storedSj.map((attachment) => (
                    <li key={attachment.slug} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1">
                      <span className="truncate text-xs font-bold">{attachment.original_name}</span>
                      {canPreview && (
                        <Button type="button" variant="ghost" size="sm" onClick={() => setPreviewing(attachment)}>
                          Lihat<span className="sr-only"> {attachment.original_name}</span>
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <ArrivalFileAreaField
              area="sj"
              title="Tambah file Surat Jalan"
              hint={storedSj.length > 0 ? "Opsional: file Surat Jalan sudah ada" : "Wajib jika belum ada file Surat Jalan"}
              files={sjFiles}
              onChange={(files) => {
                form.setValue("sj_files", files);
                form.clearErrors("sj_files");
              }}
              error={errors.sj_files?.message}
              disabled={isSubmitting}
            />
          </fieldset>
          <div className="flex flex-col gap-3">
            {items.map((item) => {
              const over = receivedFor(item.po_item_slug) > item.allocated_qty;
              return (
                <fieldset key={item.slug} className="flex flex-col gap-2 rounded-md border border-border p-3">
                  <legend className="px-1 text-sm font-bold text-foreground">{item.rm.name}</legend>
                  <p className="text-xs text-muted-foreground">
                    SJ <QCQty value={item.sj_qty} uom={item.rm.uom} /> · Alokasi kedatangan <QCQty value={item.allocated_qty} uom={item.rm.uom} />
                  </p>
                  {rows.fields.map((field, index) => field.po_item_slug === item.po_item_slug && (
                    <div key={field.id} className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_1fr_auto] md:items-start">
                      <InputForm name={`rows.${index}.received_qty`} control={form.control} type="number" step="0.01" min="0" blankNumberValue={null} label="Jumlah diterima" />
                      <InputForm name={`rows.${index}.supplier_batch`} control={form.control} label="Batch supplier (opsional)" maxLength={100} />
                      {watched.filter((row) => row.po_item_slug === item.po_item_slug).length > 1 && (
                        <Button type="button" variant="ghost" size="icon" className="mt-5 size-8" aria-label={`Hapus baris batch ${item.rm.name}`} onClick={() => rows.remove(index)}>
                          <Trash2 className="size-4" aria-hidden />
                        </Button>
                      )}
                      {over && (
                        <div className="md:col-span-3">
                          <InputForm name={`rows.${index}.over_receipt_reason`} control={form.control} label="Alasan kelebihan terima" maxLength={500} />
                        </div>
                      )}
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-fit"
                    onClick={() => rows.append({ po_item_slug: item.po_item_slug, received_qty: null, supplier_batch: "", over_receipt_reason: "" })}
                  >
                    <Plus className="mr-1 size-3.5" aria-hidden /> Tambah batch
                  </Button>
                </fieldset>
              );
            })}
          </div>
          <TextareaForm name="notes" control={form.control} label="Catatan" maxLength={2000} error={errors.notes} />
          <QCFormError message={errors.root?.message} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" variant="success" disabled={isSubmitting}>
              {isSubmitting ? "Menyimpan..." : "Terima ke HOLD"}
            </Button>
          </div>
        </QCForm>
        {previewing && (
          <AttachmentPreviewDialog
            open
            onOpenChange={(next) => { if (!next) setPreviewing(null); }}
            attachment={previewing}
            ownerType="INCOMING"
            ownerSlug={incoming.slug}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
