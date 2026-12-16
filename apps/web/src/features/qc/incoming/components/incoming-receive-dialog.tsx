import { useEffect, useState } from "react";
import { useFieldArray, useForm, type FieldPath, type UseFormSetError } from "react-hook-form";
import { PackageCheck, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";
import {
  RequestQCIncomingSchema,
  validateQCIncomingRequest,
  type QCIncomingItemInputDTO,
  type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { useReceiveDestinationOptions, type useIncomingReceive } from "../use.incoming";
import { SJ_FILE_REQUIRED_MESSAGE, buildReceiveItems, itemQtyIssue, itemQtyStep, type ReceiveRow } from "../incoming-forms";
import { applyQCIssues, optionalText, showQCApiError, todayInJakarta, type QCPathMapper } from "@/features/qc/qc-form";
import { QC_DOCUMENT_TYPE } from "@/features/qc/components/qc-labels";
import { QCItemIdentity, QCItemQty, qcItemName } from "@/features/qc/components/qc-item-display";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError } from "@/features/qc/components/qc-ui";
import { isQcDestinationNotAllowedError } from "@/features/qc/incoming/incoming-errors";
import { ArrivalFileAreaField } from "./arrival-files";

type Values = {
  received_on: string;
  notes: string;
  rows: ReceiveRow[];
  sj_number: string;
  sj_date: string;
  sj_files: QCFileSelection[];
  // Part B (BR14): the destination warehouse of each item, keyed by PO item slug.
  destinations: Record<string, string>;
};
type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type ReceiveCommand = ReturnType<typeof useIncomingReceive>;
type ReceivePayload = Parameters<ReceiveCommand["submit"]>[0];

// Client check with the same picks as the receive route; the API stays the authority.
const ReceiveCheckSchema = RequestQCIncomingSchema
  .pick({ received_on: true, notes: true, items: true })
  .required({ received_on: true, items: true })
  .superRefine(validateQCIncomingRequest);

const ROW_FIELDS = ["received_qty", "supplier_batch", "over_receipt_reason"] as const;
const isRowField = (value: string | undefined): value is (typeof ROW_FIELDS)[number] => ROW_FIELDS.some((field) => field === value);

// `wireItemSlugs` are the PO item slugs of the request items in their order: a refused destination of item N belongs to
// the Tujuan select of that PO item (BR14).
const pathMapper = (wireRows: readonly number[], wireItemSlugs: readonly string[]) => (path: string): FieldPath<Values> | null => {
  if (path === "received_on" || path === "notes" || path === "sj_number" || path === "sj_date") return path;
  // A refused Surat Jalan file (size, type, or the file rule of the server) shows on the file area.
  if (path === "sj_files" || path.startsWith("sj_files.")) return "sj_files";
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

const initialRows = (items: Item[]): ReceiveRow[] =>
  items.map((item) => ({ po_item_slug: item.po_item_slug, received_qty: item.sj_qty, supplier_batch: "", over_receipt_reason: "" }));

// The stored destination of each item (BR14). An old-flow item has none.
const storedDestinations = (items: Item[]): Record<string, string> =>
  Object.fromEntries(items.flatMap((item) => (item.destination_warehouse ? [[item.po_item_slug, item.destination_warehouse.slug]] : [])));

// The SJ data prefills from the arrival. Files are always new selections; the stored ones stay on the arrival.
const initialValues = (incoming: ResponseQCIncomingDTO): Values => ({
  received_on: todayInJakarta(),
  notes: "",
  rows: initialRows(incoming.items ?? []),
  sj_number: incoming.sj_number ?? "",
  sj_date: incoming.sj_date ?? "",
  sj_files: [],
  destinations: storedDestinations(incoming.items ?? []),
});

// The values a pending receive was sent with. A dialog that opens on an uncertain attempt shows them read-only (FS12-1).
// An item the attempt did not change shows its stored destination.
const attemptValues = (payload: ReceivePayload, incoming: ResponseQCIncomingDTO): Values => ({
  received_on: payload.received_on,
  notes: payload.notes ?? "",
  rows: payload.items.map((item) => ({
    po_item_slug: item.po_item_slug,
    received_qty: item.received_qty,
    supplier_batch: item.supplier_batch ?? "",
    over_receipt_reason: item.over_receipt_reason ?? "",
  })),
  sj_number: payload.sj_number ?? "",
  sj_date: payload.sj_date ?? "",
  sj_files: [...(payload.sj_files ?? [])],
  destinations: {
    ...storedDestinations(incoming.items ?? []),
    ...Object.fromEntries(payload.items.flatMap((item) => (item.destination_warehouse_slug ? [[item.po_item_slug, item.destination_warehouse_slug]] : []))),
  },
});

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

// A detail that names `items.<i>.destination_warehouse_slug` (a Tujuan field).
const namesDestinationField = (error: ApiClientError, mapPath: QCPathMapper<Values>): boolean => {
  const body: unknown = error.body;
  if (typeof body !== "object" || body === null || !("details" in body) || !Array.isArray(body.details)) return false;
  return body.details.some((issue: unknown) => typeof issue === "object" && issue !== null && "path" in issue
    && mapPath(Array.isArray(issue.path) ? issue.path.join(".") : String(issue.path))?.startsWith("destinations.") === true);
};

// A server refusal of the receive: the SJ file, the receive date, and the Tujuan fields show on their fields; the rest follows the shared mapping.
const showReceiveError = (error: unknown, setError: UseFormSetError<Values>, mapPath: QCPathMapper<Values>, poItemSlugs: readonly string[]) => {
  const code = apiErrorCode(error);
  // BR13: a refused destination without a path shows its message on every Tujuan field of the request.
  if (isQcDestinationNotAllowedError(error) && error instanceof ApiClientError && !namesDestinationField(error, mapPath)) {
    for (const slug of poItemSlugs) setError(`destinations.${slug}`, { type: "server", message: error.message });
  } else if (code === "QC_SJ_DOCUMENT_REQUIRED") setError("sj_files", { type: "server", message: SJ_FILE_REQUIRED_MESSAGE });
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
  // BR13, BR14: the goods go into Gudang QC; the destination of each line is the main Warehouse of its type (the lookup).
  const destinationWarehouses = useReceiveDestinationOptions({ enabled: open });
  const startRequest = useQCDialogSession(open);
  const rows = useFieldArray({ control: form.control, name: "rows" });
  const { errors, isSubmitting } = form.formState;
  const watched = form.watch("rows");
  const sjFiles = form.watch("sj_files");
  // The attempt of the page: an uncertain one locks the whole form; a sending one locks it while the request runs.
  const uncertain = receive.status === "uncertain";
  const busy = isSubmitting || receive.isSaving;
  const locked = busy || uncertain;
  const allocated = new Map(items.map((item) => [item.po_item_slug, item.allocated_qty]));

  // Reset only when the dialog opens: a 409 reload keeps the entered quantities and the message. A pending attempt
  // shows the values it was sent with, so a reopen never edits the payload of its key.
  useEffect(() => {
    if (open) form.reset(receive.attempt ? attemptValues(receive.attempt.payload, incoming) : initialValues(incoming));
  }, [open, form]);

  // A confirmed rejection (a first send rejected for sure, or a resend answered with a listed code) unlocks the form.
  // The error shows on its field, then the slot releases the attempt. The values are the ones the attempt was sent with.
  const refusal = receive.firstSendFailure ?? receive.postReplayRejection;
  useEffect(() => {
    if (!open || !refusal || !receive.acknowledge(refusal.key)) return;
    const wireRows = buildReceiveItems(form.getValues("rows"), allocated).wireRows;
    const slugs = refusal.attempt.payload.items.map((row) => row.po_item_slug);
    showReceiveError(refusal.error, form.setError, pathMapper(wireRows, slugs), slugs);
  }, [open, refusal, receive.acknowledge, form]);

  const receivedFor = (poItemSlug: string): number =>
    watched.filter((row) => row.po_item_slug === poItemSlug).reduce((sum, row) => sum + (row.received_qty ?? 0), 0);

  const submit = form.handleSubmit(async (values) => {
    const { items: wireItems, wireRows } = buildReceiveItems(values.rows, allocated);
    const sentItems = withChangedDestinations(wireItems, values.destinations, items);
    const body = { received_on: values.received_on, notes: optionalText(values.notes), items: sentItems };
    const mapPath = pathMapper(wireRows, sentItems.map((row) => row.po_item_slug));
    const checked = ReceiveCheckSchema.safeParse(body);
    const problems = sjProblems(values, storedSj.length > 0);
    if (!checked.success) applyQCIssues(checked.error.issues, form.setError, mapPath);
    for (const problem of problems) form.setError(problem.field, { type: "validate", message: problem.message });
    // AC16 (BR15): an FG item takes whole numbers in the item unit; the server checks it again.
    const wholeProblems = values.rows.flatMap((row, index) => {
      const message = itemQtyIssue(items.find((item) => item.po_item_slug === row.po_item_slug) ?? {}, row.received_qty);
      return message ? [{ index, message }] : [];
    });
    for (const { index, message } of wholeProblems) form.setError(`rows.${index}.received_qty`, { type: "validate", message });
    if (!checked.success || problems.length > 0 || wholeProblems.length > 0) return;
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
            title="Terima Fisik"
            description={`Masuk ke ${incoming.qc_warehouse.name} dan menunggu keputusan QC. Item yang tidak datang tetap menjadi sisa PO.`}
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
                {items.map((item) => {
                  const over = receivedFor(item.po_item_slug) > item.allocated_qty;
                  return (
                    <fieldset key={item.slug} className="flex flex-col gap-2 rounded-md border border-border p-3">
                      <legend className="px-1 text-sm font-bold text-foreground"><QCItemIdentity row={item} /></legend>
                      <p className="flex flex-wrap items-start gap-x-2 text-xs text-muted-foreground">
                        <span>SJ <QCItemQty row={item} value={item.sj_qty} /></span>
                        <span>· Alokasi kedatangan <QCItemQty row={item} value={item.allocated_qty} /></span>
                      </p>
                      <SelectForm
                        name={`destinations.${item.po_item_slug}`}
                        control={form.control}
                        label={`Tujuan ${qcItemName(item)}`}
                        // BR13, AC41: every line offers the main RM Warehouse; only an FG item line also offers the main FG Warehouse.
                        // The choice follows the item type, never a pair (BR29).
                        options={item.item?.type === "FG" ? [...destinationWarehouses.options, ...destinationWarehouses.finishGoodsOptions] : destinationWarehouses.options}
                        placeholder="Pilih gudang tujuan"
                        isLoading={destinationWarehouses.isLoading}
                        error={destinationWarehouses.isError ? { message: "Pilihan gudang tujuan gagal dimuat." } : errors.destinations?.[item.po_item_slug]}
                      />
                      {rows.fields.map((field, index) => field.po_item_slug === item.po_item_slug && (
                        <div key={field.id} className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_1fr_auto] md:items-start">
                          <InputForm name={`rows.${index}.received_qty`} control={form.control} type="number" step={itemQtyStep(item)} min="0" blankNumberValue={null} label="Jumlah diterima" />
                          <InputForm name={`rows.${index}.supplier_batch`} control={form.control} label="Batch supplier (opsional)" maxLength={100} />
                          {watched.filter((row) => row.po_item_slug === item.po_item_slug).length > 1 && (
                            <Button type="button" variant="ghost" size="icon" className="mt-5 size-8" aria-label={`Hapus baris batch ${qcItemName(item)}`} onClick={() => rows.remove(index)}>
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
