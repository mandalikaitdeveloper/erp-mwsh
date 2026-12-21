import { useEffect, useRef, useState } from "react";
import { useFieldArray, useForm, type FieldPath, type UseFormSetError } from "react-hook-form";
import { PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DatePickerForm } from "@/components/ui/form/date-picker";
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
import { receiveConfirmationOf, useReceiveDestinationOptions, type useIncomingReceive } from "../use.incoming";
import { PACKING_LIST_REQUIRED_MESSAGE, blankReceiveRow, buildReceiveItems, itemsAboveTolerance, receiveProblems, receiveReferences, syncReceiveRows, type ReceiveAboveTolerance } from "../incoming-forms";
import { applyQCIssues, optionalText, showQCApiError, todayInJakarta, type QCPathMapper } from "../../qc-form";
import { useQCDialogSession } from "../../use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError } from "../../components/qc-ui";
import { ReceiveDocuments } from "./receive-documents";
import { ReceiveItem, type ReceiveFormValues as Values } from "./receive-item";
import { ReceiveConfirmDialog, type ReceiveConfirmationItem } from "./receive-confirm-dialog";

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
  // A refused file (size, type, or the file rule of the server) shows on its file area.
  if (path === "sj_files" || path.startsWith("sj_files.")) return "sj_files";
  if (path === "packing_list_files" || path.startsWith("packing_list_files.")) return "packing_list_files";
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
  packing_list_files: [],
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
    // The request sends no empty SJ field, and the stored value stays then.
    sj_number: payload.sj_number ?? incoming.sj_number ?? "",
    sj_date: payload.sj_date ?? incoming.sj_date ?? "",
    sj_files: [...(payload.sj_files ?? [])],
    packing_list_files: [...(payload.packing_list_files ?? [])],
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

type DocumentProblem = { field: "sj_number" | "sj_date" | "sj_files" | "packing_list_files"; message: string };

// final-decision BR24: a Packing List file and the SJ number, date, and file are required. A stored file counts.
const documentProblems = (values: Values, incoming: ResponseQCIncomingDTO, stored: { packingList: boolean; sj: boolean }): DocumentProblem[] => {
  const problems: DocumentProblem[] = [];
  if (!stored.packingList && values.packing_list_files.length === 0) problems.push({ field: "packing_list_files", message: PACKING_LIST_REQUIRED_MESSAGE });
  if (values.sj_number.trim() === "") {
    problems.push({ field: "sj_number", message: incoming.sj_number ? `Nomor SJ sudah tersimpan (${incoming.sj_number}) dan tidak bisa dikosongkan` : "Nomor SJ wajib diisi" });
  }
  if (!values.sj_date) problems.push({ field: "sj_date", message: "Tanggal SJ wajib diisi" });
  if (!stored.sj && values.sj_files.length === 0) problems.push({ field: "sj_files", message: "File Surat Jalan wajib diunggah" });
  return problems;
};

// A server refusal of the receive: the Packing List and the receive date show on their fields; the rest follows the shared mapping.
const showReceiveError = (error: unknown, setError: UseFormSetError<Values>, mapPath: QCPathMapper<Values>) => {
  const code = apiErrorCode(error);
  if (code === "QC_PACKING_LIST_REQUIRED") setError("packing_list_files", { type: "server", message: PACKING_LIST_REQUIRED_MESSAGE });
  else if (code === "STOCK_DATE_INVALID" && error instanceof ApiClientError) setError("received_on", { type: "server", message: error.message });
  else showQCApiError(error, setError, mapPath);
};

/**
 * The open 110% question (receive-quantity-difference BR3) and the data the user saw when it opened: both versions and the
 * references. A reload that changes one of them makes the answer stale, so the question closes without a request.
 */
type AboveToleranceQuestion = { items: ReceiveAboveTolerance[]; version: number; poVersion: number; referencesKey: string };
// A 422 confirmation of a request with older versions: the question is not asked, because its reference is no longer shown.
const STALE_CONFIRMATION_MESSAGE = "Data penerimaan berubah. Periksa lagi jumlah diterima, lalu simpan lagi.";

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
  // Every active stored document shows (BR14); only a stored Packing List lifts the file rule (final-decision BR24).
  const storedDocuments = (incoming.attachments ?? []).filter((attachment) => attachment.deleted_at === null);
  const storedKinds = { packingList: storedDocuments.some((attachment) => attachment.document_type === "PACKING_LIST"), sj: storedDocuments.some((attachment) => attachment.document_type === "SURAT_JALAN") };
  const [previewing, setPreviewing] = useState<ResponseQCAttachmentDTO | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  // The open 110% question with what the user saw (receive-quantity-difference BR3). Null while no question is open.
  const [aboveTolerance, setAboveTolerance] = useState<AboveToleranceQuestion | null>(null);
  // True only while the request that "Simpan" of the question started runs; no other request shows the question.
  const [confirming, setConfirming] = useState(false);
  const form = useForm<Values>({ defaultValues: initialValues(incoming) });
  // Part B: a DIRECT arrival receives into a destination warehouse; the RM choices come from the lookup (BR12).
  const direct = incoming.coverage_rule === "DIRECT";
  const destinationWarehouses = useReceiveDestinationOptions({ enabled: open && direct });
  const startRequest = useQCDialogSession(open);
  const rows = useFieldArray({ control: form.control, name: "rows" });
  const { errors, isSubmitting } = form.formState;
  // The attempt of the page: an uncertain one locks the whole form; a sending one locks it while the request runs.
  const uncertain = receive.status === "uncertain";
  const busy = isSubmitting || receive.isSaving;
  const locked = busy || uncertain;
  const references = receiveReferences(incoming);
  const basis = incoming.shipment ? "dikirim" : "dialokasikan";
  const referencesKey = JSON.stringify([...references]);
  const ask = (asked: ReceiveAboveTolerance[]) =>
    setAboveTolerance({ items: asked, version: incoming.version, poVersion: incoming.po.version, referencesKey });
  const isStale = (question: AboveToleranceQuestion) =>
    question.version !== incoming.version || question.poVersion !== incoming.po.version || question.referencesKey !== referencesKey;
  // A reload under an open question: the user did not see the new version or reference, so the question is not shown
  // (derived at render, FT05). The request of its own "Simpan" keeps it; that answer closes it.
  const openQuestion = aboveTolerance && (confirming || !isStale(aboveTolerance)) ? aboveTolerance : null;

  // The stored destinations that the form last followed. A value that differs from them is a choice of QC.
  const followed = useRef<Record<string, string>>({});

  // Reset only when the dialog opens: a 409 reload keeps the entered quantities and the message. A pending attempt
  // shows the values it was sent with, so a reopen never edits the payload of its key.
  useEffect(() => {
    if (!open) return;
    setAboveTolerance(null);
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
    // The server asks the 110% confirmation: the same question opens; "Simpan" sends a new body with the flags (AC19).
    // A 422 of a request with older versions names a reference that the dialog no longer shows: a stale-data message
    // shows on the form, and the next save checks the current references again (BR1, BR3).
    const asked = receiveConfirmationOf(refusal.error);
    const sent = refusal.attempt.payload;
    if (asked) {
      if (sent.expected_version === incoming.version && sent.expected_po_version === incoming.po.version) ask(asked);
      else form.setError("root", { type: "server", message: STALE_CONFIRMATION_MESSAGE });
      return;
    }
    const wireRows = buildReceiveItems(form.getValues("rows"), references, form.getValues("absent")).wireRows;
    showReceiveError(refusal.error, form.setError, pathMapper(wireRows, refusal.attempt.payload.items.map((row) => row.po_item_slug)));
  }, [open, refusal, receive.acknowledge, form]);

  // `confirmed`: the PO items that the user confirmed above 110%; every batch row of each carries the flag (BR3).
  const send = async (values: Values, confirmed: ReadonlySet<string>) => {
    const { items: wireItems } = buildReceiveItems(values.rows, references, values.absent, confirmed);
    const sentItems = direct ? withChangedDestinations(wireItems, values.destinations, items) : wireItems;
    const isCurrent = startRequest();
    const result = await receive.submit({
      received_on: values.received_on,
      notes: optionalText(values.notes),
      items: sentItems,
      ...(optionalText(values.sj_number) && { sj_number: values.sj_number.trim() }),
      ...(values.sj_date && { sj_date: values.sj_date }),
      sj_files: values.sj_files,
      packing_list_files: values.packing_list_files,
      expected_version: incoming.version,
      expected_po_version: incoming.po.version,
    }).catch(() => null);
    if (result?.sent && isCurrent()) onOpenChange(false);
  };

  const submit = form.handleSubmit(async (values) => {
    const { items: wireItems, wireRows } = buildReceiveItems(values.rows, references, values.absent);
    const sentItems = direct ? withChangedDestinations(wireItems, values.destinations, items) : wireItems;
    const body = { received_on: values.received_on, notes: optionalText(values.notes), items: sentItems };
    const mapPath = pathMapper(wireRows, sentItems.map((row) => row.po_item_slug));
    const checked = ReceiveCheckSchema.safeParse(body);
    const problems = documentProblems(values, incoming, storedKinds);
    const rowProblems = receiveProblems(values.rows, references, values.absent);
    // receiveProblems names the wrong box fields of a row, so the same fault of the request is not shown again.
    const named = new Set(rowProblems.map((problem) => problem.row));
    const issues = checked.success ? [] : checked.error.issues.filter((issue) =>
      (issue.path[2] !== "received_qty" && issue.path[2] !== "packing_lines") || !named.has(wireRows[Number(issue.path[1])] ?? -1));
    applyQCIssues(issues, form.setError, mapPath);
    for (const problem of problems) form.setError(problem.field, { type: "validate", message: problem.message });
    rowProblems.forEach(({ row, field, message }, index) =>
      form.setError(`rows.${row}.${field}`, { type: "validate", message }, { shouldFocus: index === 0 && problems.length === 0 }));
    if (!checked.success || problems.length > 0 || rowProblems.length > 0) return;
    // Above 110% is a question, not an error (BR3, AC16): no request before "Simpan".
    const above = itemsAboveTolerance(values.rows, references, values.absent);
    if (above.length > 0) {
      ask(above);
      return;
    }
    await send(values, new Set());
  });

  // The question stays open and busy until the answer (ui.md → States); then ConfirmDialog closes it, also after a refusal.
  // A stale question sends nothing: the check runs again at "Simpan", as the reload effect may not have run yet.
  async function confirmAboveTolerance(): Promise<void> {
    if (!aboveTolerance || isStale(aboveTolerance)) return;
    setConfirming(true);
    try {
      await send(form.getValues(), new Set(aboveTolerance.items.map((item) => item.po_item_slug)));
    } finally {
      setConfirming(false);
    }
  }

  const confirmationItems: ReceiveConfirmationItem[] | null = openQuestion && openQuestion.items.map((above) => {
    const item = items.find((entry) => entry.po_item_slug === above.po_item_slug);
    return { ...above, name: item?.rm.name ?? above.po_item_slug, unit: item?.rm.uom ?? null };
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
              ? "Barang pindah ke gudang tujuan sesudah Keputusan Akhir."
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
              <ReceiveDocuments form={form} stored={storedDocuments} locked={locked} onPreview={canPreview ? setPreviewing : undefined} />
              <div className="flex flex-col gap-3">
                {items.map((item) => (
                  <ReceiveItem key={item.slug} form={form} item={item} references={references} qcWarehouse={incoming.qc_warehouse.name} shipped={Boolean(incoming.shipment)} direct={direct} destinations={destinationWarehouses}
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
      <ReceiveConfirmDialog items={open ? confirmationItems : null} basis={basis} onCancel={() => setAboveTolerance(null)} onConfirm={confirmAboveTolerance} />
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
