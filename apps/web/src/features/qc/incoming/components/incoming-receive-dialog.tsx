import { useEffect, useRef, useState } from "react";
import { useFieldArray, useForm, type FieldPath, type UseFormSetError } from "react-hook-form";
import { PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";
import {
  RequestQCIncomingSchema,
  validateQCIncomingRequest,
  type QCIncomingItemInputDTO,
  type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { useReceiveDestinationOptions, type useIncomingReceive } from "../use.incoming";
import { SJ_FILE_REQUIRED_MESSAGE, blankReceiveRow, buildReceiveItems, receiveProblems, receiveReferences, syncReceiveRows } from "../incoming-forms";
import { applyQCIssues, optionalText, showQCApiError, todayInJakarta, type QCPathMapper } from "../../qc-form";
import { QC_DOCUMENT_TYPE } from "../../components/qc-labels";
import { useQCDialogSession } from "../../use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError } from "../../components/qc-ui";
import { ArrivalFileAreaField } from "./arrival-files";
import { ReceiveItem, type ReceiveFormValues as Values } from "./receive-item";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type ReceiveCommand = ReturnType<typeof useIncomingReceive>;
type ReceivePayload = Parameters<ReceiveCommand["submit"]>[0];

// Client check with the same picks as the receive route; the API stays the authority.
const ReceiveCheckSchema = RequestQCIncomingSchema
  .pick({ received_on: true, notes: true, items: true })
  .required({ received_on: true, items: true })
  .superRefine(validateQCIncomingRequest);

const ROW_FIELDS = ["supplier_batch", "over_receipt_reason"] as const;
const isRowField = (value: string | undefined): value is (typeof ROW_FIELDS)[number] => ROW_FIELDS.some((field) => field === value);

// `wireItemSlugs` are the PO item slugs of the request items in their order: a refused destination of item N belongs to
// the Tujuan select of that PO item (BR14).
const pathMapper = (wireRows: readonly number[], wireItemSlugs: readonly string[]) => (path: string): FieldPath<Values> | null => {
  if (path === "received_on" || path === "notes" || path === "sj_number" || path === "sj_date") return path;
  // A refused Surat Jalan file (size, type, or the file rule of the server) shows on the file area.
  if (path === "sj_files" || path.startsWith("sj_files.")) return "sj_files";
  // The quantity is the total of the boxes, so its error shows on the first box line.
  const box = /^items\.(\d+)\.(?:received_qty|packing_lines(?:\.(\d+)\.(box_count|box_content_qty))?)$/.exec(path);
  if (box) {
    const row = wireRows[Number(box[1])];
    return row === undefined ? null : `rows.${row}.boxes.${Number(box[2] ?? 0)}.${box[3] === "box_content_qty" ? "box_content_qty" : "box_count"}`;
  }
  const match = /^items\.(\d+)(?:\.(\w+))?$/.exec(path);
  if (match?.[2] === "destination_warehouse_slug") {
    const poItemSlug = wireItemSlugs[Number(match[1])];
    return poItemSlug === undefined ? null : `destinations.${poItemSlug}`;
  }
  const row = match ? wireRows[Number(match[1])] : undefined;
  if (!match || row === undefined) return null;
  // A duplicate PO item without a different batch is reported on the item; show it on the batch field.
  const field = match[2] ?? "supplier_batch";
  return isRowField(field) ? `rows.${row}.${field}` : null;
};

// The stored destination of each item (BR14). An old-flow item has none.
const storedDestinations = (items: Item[]): Record<string, string> =>
  Object.fromEntries(items.flatMap((item) => (item.destination_warehouse ? [[item.po_item_slug, item.destination_warehouse.slug]] : [])));

// The SJ data prefills from the arrival. Files are always new selections; the stored ones stay on the arrival.
const initialValues = (incoming: ResponseQCIncomingDTO): Values => ({
  received_on: todayInJakarta(),
  notes: "",
  rows: (incoming.items ?? []).map((item) => blankReceiveRow(item.po_item_slug)),
  absent: {},
  sj_number: incoming.sj_number ?? "",
  sj_date: incoming.sj_date ?? "",
  sj_files: [],
  destinations: storedDestinations(incoming.items ?? []),
});

// The values a pending receive was sent with. A dialog that opens on an uncertain attempt shows them read-only (FS12-1).
// An item the attempt did not change shows its stored destination.
const attemptValues = (payload: ReceivePayload, incoming: ResponseQCIncomingDTO): Values => {
  // An item that the attempt did not name gets an empty row and no mark: it can be newer than the attempt, so QC decides after a refusal.
  const missing = (incoming.items ?? []).map((item) => item.po_item_slug).filter((slug) => !payload.items.some((row) => row.po_item_slug === slug));
  return {
    received_on: payload.received_on,
    notes: payload.notes ?? "",
    rows: [...payload.items.map((item) => ({
      po_item_slug: item.po_item_slug,
      boxes: item.packing_lines ?? [],
      supplier_batch: item.supplier_batch ?? "",
      over_receipt_reason: item.over_receipt_reason ?? "",
    })), ...missing.map(blankReceiveRow)],
    absent: {},
    sj_number: payload.sj_number ?? "",
    sj_date: payload.sj_date ?? "",
    sj_files: [...(payload.sj_files ?? [])],
    destinations: {
      ...storedDestinations(incoming.items ?? []),
      ...Object.fromEntries(payload.items.flatMap((item) => (item.destination_warehouse_slug ? [[item.po_item_slug, item.destination_warehouse_slug]] : []))),
    },
  };
};

// BR14: a destination goes on the row only when QC changed it; the stored one stays otherwise.
const withChangedDestinations = <T extends Pick<QCIncomingItemInputDTO, "po_item_slug">>(wireItems: T[], destinations: Record<string, string>, items: Item[]): T[] => {
  const stored = storedDestinations(items);
  return wireItems.map((row) => {
    const chosen = destinations[row.po_item_slug];
    return chosen && chosen !== stored[row.po_item_slug] ? { ...row, destination_warehouse_slug: chosen } : row;
  });
};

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

export function IncomingReceiveDialog({ open, onOpenChange, incoming, receive, reload, canPreview = false }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incoming: ResponseQCIncomingDTO;
  // The attempt of the page (FS12-1): the page keeps it while this dialog hides.
  receive: ReceiveCommand;
  // Reloads the incoming detail and its attachments ("Periksa Data", DS-M07).
  reload: () => Promise<boolean>;
  // The caller decides from the Purchase category read key: a preview needs the download right.
  canPreview?: boolean;
}) {
  const items = incoming.items ?? [];
  // Every active stored document shows (BR14); only a stored Surat Jalan file lifts the SJ file rule (BR3).
  const storedDocuments = (incoming.attachments ?? []).filter((attachment) => attachment.deleted_at === null);
  const storedSj = storedDocuments.filter((attachment) => attachment.document_type === "SURAT_JALAN");
  const [previewing, setPreviewing] = useState<ResponseQCAttachmentDTO | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const form = useForm<Values>({ defaultValues: initialValues(incoming) });
  // Part B: a DIRECT arrival receives into a destination warehouse; the RM choices come from the lookup (BR12).
  const direct = incoming.coverage_rule === "DIRECT";
  const destinationWarehouses = useReceiveDestinationOptions({ enabled: open && direct });
  const startRequest = useQCDialogSession(open);
  const rows = useFieldArray({ control: form.control, name: "rows" });
  const { errors, isSubmitting } = form.formState;
  const sjFiles = form.watch("sj_files");
  // The attempt of the page: an uncertain one locks the whole form; a sending one locks it while the request runs.
  const uncertain = receive.status === "uncertain";
  const busy = isSubmitting || receive.isSaving;
  const locked = busy || uncertain;
  const references = receiveReferences(incoming);

  // The stored destinations that the form last followed. A value that differs from them is a choice of QC.
  const followed = useRef<Record<string, string>>({});

  // Reset only when the dialog opens: a 409 reload keeps the entered quantities and the message. A pending attempt
  // shows the values it was sent with, so a reopen never edits the payload of its key.
  useEffect(() => {
    if (!open) return;
    form.reset(receive.attempt ? attemptValues(receive.attempt.payload, incoming) : initialValues(incoming));
    followed.current = storedDestinations(items);
  }, [open, form]);

  // A reload can add or remove an item, or change its destination. Each item must have its row, or the check of BR22 would not
  // see it. A destination that QC did not change follows the stored one, so the receive never sends an old one as a change.
  // A pending attempt keeps its values; this runs when it is released.
  const itemsKey = JSON.stringify(items.map((item) => [item.po_item_slug, item.destination_warehouse?.slug]));
  useEffect(() => {
    if (!open || receive.attempt) return;
    const present = form.getValues("rows");
    const next = syncReceiveRows(present, items.map((item) => item.po_item_slug));
    const added = new Set(next.filter((row) => !present.includes(row)).map((row) => row.po_item_slug));
    if (added.size > 0 || next.length !== present.length) {
      rows.replace(next);
      // The errors are kept by row number, and the numbers changed. The next save names them again.
      form.clearErrors("rows");
    }
    const stored = storedDestinations(items);
    for (const { po_item_slug: slug } of items) {
      if (added.has(slug)) form.setValue(`absent.${slug}`, false);
      const shown = form.getValues(`destinations.${slug}`) ?? "";
      const unchanged = shown === (followed.current[slug] ?? "");
      if (shown === (stored[slug] ?? "") || !(added.has(slug) || unchanged)) continue;
      form.setValue(`destinations.${slug}`, stored[slug] ?? "");
      form.clearErrors(`destinations.${slug}`);
    }
    followed.current = stored;
  }, [open, receive.attempt, itemsKey, form, rows.replace]);

  // A confirmed rejection (a first send rejected for sure, or a resend answered with a listed code) unlocks the form.
  // The error shows on its field, then the slot releases the attempt. The values are the ones the attempt was sent with.
  const refusal = receive.firstSendFailure ?? receive.postReplayRejection;
  useEffect(() => {
    if (!open || !refusal || !receive.acknowledge(refusal.key)) return;
    const wireRows = buildReceiveItems(form.getValues("rows"), references, form.getValues("absent")).wireRows;
    showReceiveError(refusal.error, form.setError, pathMapper(wireRows, refusal.attempt.payload.items.map((row) => row.po_item_slug)));
  }, [open, refusal, receive.acknowledge, form]);

  const submit = form.handleSubmit(async (values) => {
    const { items: wireItems, wireRows } = buildReceiveItems(values.rows, references, values.absent);
    const sentItems = direct ? withChangedDestinations(wireItems, values.destinations, items) : wireItems;
    const body = { received_on: values.received_on, notes: optionalText(values.notes), items: sentItems };
    const mapPath = pathMapper(wireRows, sentItems.map((row) => row.po_item_slug));
    const checked = ReceiveCheckSchema.safeParse(body);
    const problems = sjProblems(values, storedSj.length > 0);
    const rowProblems = receiveProblems(values.rows, references, new Map(items.map((item) => [item.po_item_slug, item.rm.uom])), values.absent);
    // receiveProblems names the wrong box fields of a row, so the same fault of the request is not shown again.
    const named = new Set(rowProblems.map((problem) => problem.row));
    const issues = checked.success ? [] : checked.error.issues.filter((issue) =>
      (issue.path[2] !== "received_qty" && issue.path[2] !== "packing_lines") || !named.has(wireRows[Number(issue.path[1])] ?? -1));
    applyQCIssues(issues, form.setError, mapPath);
    for (const problem of problems) form.setError(problem.field, { type: "validate", message: problem.message });
    rowProblems.forEach(({ row, field, message }, index) =>
      form.setError(`rows.${row}.${field}`, { type: "validate", message }, { shouldFocus: index === 0 && problems.length === 0 }));
    if (!checked.success || problems.length > 0 || rowProblems.length > 0) return;
    const isCurrent = startRequest();
    const result = await receive.submit({
      ...body,
      sj_number: values.sj_number.trim(),
      sj_date: values.sj_date,
      sj_files: values.sj_files,
      expected_version: incoming.version,
      expected_po_version: incoming.po.version,
    }).catch(() => null);
    if (result?.sent && isCurrent()) onOpenChange(false);
  });

  // An uncertain attempt asks before the dialog closes: closing discards the attempt (FS12-1).
  function close() {
    if (busy) return;
    if (uncertain) setConfirmClose(true);
    else onOpenChange(false);
  }

  async function resend() {
    const isCurrent = startRequest();
    const result = await receive.resend().catch(() => null);
    if (result?.sent && isCurrent()) onOpenChange(false);
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <QCDialogHeader
            icon={PackageCheck}
            title="Terima Fisik ke Gudang QC"
            description={`Barang masuk stok ${incoming.qc_warehouse.name} dan belum diputuskan. ${direct
              ? "Stok gudang tujuan bertambah setelah Penyerahan."
              : "Item yang tidak datang tetap menjadi sisa PO."}`}
          />
          <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-4">
            {uncertain && (
              <MutationOutcomeNotice
                title="Status penyimpanan belum pasti"
                description={receive.canResend
                  ? "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."
                  : "Tutup dan periksa data Incoming sebelum mencoba lagi."}
                actionLabel={receive.canResend ? "Periksa Data" : "Periksa Akses"}
                onAction={() => void reload()}
                disabled={busy}
              />
            )}
            <fieldset disabled={locked} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
              <DatePickerForm name="received_on" control={form.control} label="Tanggal terima fisik" required error={errors.received_on} />
              <fieldset className="flex flex-col gap-3 rounded-md border border-border p-3">
                <legend className="px-1 text-sm font-bold text-foreground">Surat Jalan</legend>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <InputForm name="sj_number" control={form.control} label="Nomor SJ" required maxLength={100} error={errors.sj_number} />
                  <DatePickerForm name="sj_date" control={form.control} label="Tanggal SJ" required error={errors.sj_date} />
                </div>
                {storedDocuments.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Dokumen tersimpan</p>
                    <ul className="flex flex-col gap-1">
                      {storedDocuments.map((attachment) => (
                        <li key={attachment.slug} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1">
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate text-xs font-bold">{attachment.original_name}</span>
                            <span className="text-[10px] text-muted-foreground">{QC_DOCUMENT_TYPE[attachment.document_type]}</span>
                          </span>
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
                  disabled={locked}
                />
              </fieldset>
              <div className="flex flex-col gap-3">
                {items.map((item) => (
                  <ReceiveItem key={item.slug} form={form} item={item} references={references} direct={direct} destinations={destinationWarehouses}
                    rows={rows.fields.flatMap((field, index) => (field.po_item_slug === item.po_item_slug ? [{ id: field.id, index }] : []))}
                    onAddBatch={() => rows.append(blankReceiveRow(item.po_item_slug))} onRemoveBatch={rows.remove} />
                ))}
              </div>
              <TextareaForm name="notes" control={form.control} label="Catatan" maxLength={2000} error={errors.notes} />
            </fieldset>
            <QCFormError message={errors.root?.message} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={close}>
                {uncertain ? "Tutup" : "Batal"}
              </Button>
              {uncertain
                ? receive.canResend && (
                  <Button type="button" variant="success" size="sm" disabled={busy} onClick={() => void resend()}>
                    Kirim Ulang
                  </Button>
                )
                : (
                  <Button type="submit" size="sm" variant="success" disabled={busy}>
                    {busy ? "Menyimpan..." : "Terima ke Gudang QC"}
                  </Button>
                )}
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
      <ConfirmDialog
        open={open && confirmClose}
        onOpenChange={setConfirmClose}
        title="Tutup tanpa memastikan status?"
        description="Periksa data Incoming sebelum menyimpan lagi agar tidak ganda."
        confirmLabel="Tutup"
        onConfirm={() => {
          setConfirmClose(false);
          // A send that is still running cannot be discarded: its key and payload stay with the page.
          if (receive.discard()) onOpenChange(false);
        }}
      />
    </>
  );
}
