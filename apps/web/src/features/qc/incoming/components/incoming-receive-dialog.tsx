import { useEffect, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch, type FieldPath, type UseFormSetError } from "react-hook-form";
import { PackageCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { useInternalBatchSuggestion, useReceiveDestinationOptions, useSuggestionActivation, type useIncomingReceive } from "../use.incoming";
import {
  PACKING_LIST_REQUIRED_MESSAGE, blankReceiveItem, buildReceiveRequest, hasAbsentBatch, receiveItemsOfRequest, receiveLotLimitMessage, receiveProblems,
  receiveReferences, syncReceiveItems, RECEIVE_SUGGESTION_FIELDS, receiveSuggestionDate, type ReceiveItemLines, type ReceiveRowLines,
} from "../incoming-forms";
import { applyQCIssues, optionalText, showQCApiError, todayInJakarta, type QCPathMapper } from "../../qc-form";
import { useQCDialogSession } from "../../use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError } from "../../components/qc-ui";
import { ReceiveDocuments, receiveDocumentProblems } from "./receive-documents";
import { InternalBatchNumber } from "./internal-batch-number";
import { ReceiveItem, type ReceiveFormValues as Values } from "./receive-item";
import { useStoredSjFollow } from "./receive-stored-sj";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type ReceiveCommand = ReturnType<typeof useIncomingReceive>;
type ReceivePayload = Parameters<ReceiveCommand["submit"]>[0];

// Client check with the same picks as the receive route; the API stays the authority.
const ReceiveCheckSchema = RequestQCIncomingSchema
  .pick({ received_on: true, notes: true, items: true, internal_batch_number: true })
  .required({ received_on: true, items: true })
  .superRefine(validateQCIncomingRequest);

const ROOT_FIELDS: readonly string[] = ["received_on", "notes", "sj_number", "sj_date", "internal_batch_number"];
const isRootField = (path: string): path is "received_on" | "notes" | "sj_number" | "sj_date" | "internal_batch_number" => ROOT_FIELDS.includes(path);

// `rows` maps each request row and its packing index to the line that the warehouse typed (ui.md → Terima ke Gudang QC);
// `wireItemSlugs` are the PO item slugs of the request rows: a refused destination of row N belongs to the Tujuan select of that PO item (BR14).
const pathMapper = (rows: readonly ReceiveRowLines[], wireItemSlugs: readonly string[], items: readonly ReceiveItemLines[]) => (path: string): FieldPath<Values> | null => {
  if (isRootField(path)) return path;
  // A refused file (size, type, or the file rule of the server) shows on its file area.
  if (path === "sj_files" || path.startsWith("sj_files.")) return "sj_files";
  if (path === "packing_list_files" || path.startsWith("packing_list_files.")) return "packing_list_files";
  const match = /^items\.(\d+)(?:\.(.+))?$/.exec(path);
  if (!match) return null;
  if (match[2] === "destination_warehouse_slug") {
    const poItemSlug = wireItemSlugs[Number(match[1])];
    return poItemSlug === undefined ? null : `destinations.${poItemSlug}`;
  }
  const row = rows[Number(match[1])];
  if (!row) return null;
  const field = match[2];
  const lineOf = (packing: number) => row.lines[packing] ?? row.lines[0];
  // The quantity is the total of the boxes, so its error shows on the first box line of the row.
  const box = /^packing_lines\.(\d+)\.(box_count|box_content_qty)$/.exec(field ?? "");
  const line = lineOf(box ? Number(box[1]) : 0);
  if (line === undefined) return null;
  if (box) return `items.${row.item}.lines.${line}.${box[2] === "box_content_qty" ? "box_content_qty" : "box_count"}`;
  if (field === "received_qty" || field === "packing_lines") return `items.${row.item}.lines.${line}.box_count`;
  if (field === "over_receipt_reason") return `items.${row.item}.over_receipt_reason`;
  // A duplicate row or a batch with the mark is reported on the row: it shows on the batch of its first line, or on the root
  // when that line has "Tidak ada batch" and so no batch field.
  if (field !== undefined && field !== "supplier_batch" && field !== "supplier_batch_absent") return null;
  return items[row.item]?.lines[line]?.supplier_batch_absent ? null : `items.${row.item}.lines.${line}.supplier_batch`;
};

// The stored destination of each item (BR14). An old-flow item has none.
const storedDestinations = (items: Item[]): Record<string, string> =>
  Object.fromEntries(items.flatMap((item) => (item.destination_warehouse ? [[item.po_item_slug, item.destination_warehouse.slug]] : [])));

// The SJ data prefills from the arrival. Files are always new selections; the stored ones stay on the arrival.
const initialValues = (incoming: ResponseQCIncomingDTO): Values => ({
  received_on: todayInJakarta(),
  notes: "",
  items: (incoming.items ?? []).map((item) => blankReceiveItem(item.po_item_slug)),
  absent: {},
  sj_number: incoming.sj_number ?? "",
  sj_date: incoming.sj_date ?? "",
  sj_files: [],
  packing_list_files: [],
  destinations: storedDestinations(incoming.items ?? []),
  internal_batch_number: "",
});

// The values a pending receive was sent with. A dialog that opens on an uncertain attempt shows them read-only (FS12-1): the
// visible lines, the absent items, and the number that the attempt keeps for display. An attempt without them shows its rows.
// An item that the attempt did not name gets an empty line and no mark: it can be newer than the attempt, so QC decides after a refusal.
// An item that the attempt did not change shows its stored destination.
const attemptValues = (payload: ReceivePayload, incoming: ResponseQCIncomingDTO): Values => {
  const slugs = (incoming.items ?? []).map((item) => item.po_item_slug);
  const { display } = payload;
  return {
    received_on: payload.received_on,
    notes: payload.notes ?? "",
    items: display ? [...syncReceiveItems(display.items, slugs)] : receiveItemsOfRequest(payload.items, slugs),
    absent: display ? { ...display.absent } : {},
    // The request sends no empty SJ field, and the stored value stays then.
    sj_number: payload.sj_number ?? incoming.sj_number ?? "",
    sj_date: payload.sj_date ?? incoming.sj_date ?? "",
    sj_files: [...(payload.sj_files ?? [])],
    packing_list_files: [...(payload.packing_list_files ?? [])],
    destinations: {
      ...storedDestinations(incoming.items ?? []),
      ...Object.fromEntries(payload.items.flatMap((item) => (item.destination_warehouse_slug ? [[item.po_item_slug, item.destination_warehouse_slug]] : []))),
    },
    internal_batch_number: display?.internal_batch_number ?? payload.internal_batch_number ?? "",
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

// A server refusal of the receive: the Packing List and the receive date show on their fields; the rest follows the shared mapping.
const showReceiveError = (error: unknown, setError: UseFormSetError<Values>, mapPath: QCPathMapper<Values>) => {
  const code = apiErrorCode(error);
  if (code === "QC_PACKING_LIST_REQUIRED") setError("packing_list_files", { type: "server", message: PACKING_LIST_REQUIRED_MESSAGE });
  else if (code === "STOCK_DATE_INVALID" && error instanceof ApiClientError) setError("received_on", { type: "server", message: error.message });
  else showQCApiError(error, setError, mapPath);
};

export function IncomingReceiveDialog({ open, onOpenChange, incoming, receive, reload, canPreview = false, onRecoveryChange }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incoming: ResponseQCIncomingDTO;
  // The attempt of the page (FS12-1): the page keeps it while this dialog hides.
  receive: ReceiveCommand;
  // Reloads the incoming detail and its attachments ("Periksa Data", DS-M07).
  reload: () => Promise<boolean>;
  // The caller decides from the Purchase category read key: a preview needs the download right.
  canPreview?: boolean;
  // True while the dialog waits for the read after a 409 STALE_VERSION: the page keeps the detail through a failed read (AB28).
  onRecoveryChange?: (pending: boolean) => void;
}) {
  const items = incoming.items ?? [];
  // Every active stored document shows (BR14); only a stored Packing List lifts the file rule (final-decision BR24).
  const storedDocuments = (incoming.attachments ?? []).filter((attachment) => attachment.deleted_at === null);
  const storedKinds = { packingList: storedDocuments.some((attachment) => attachment.document_type === "PACKING_LIST"), sj: storedDocuments.some((attachment) => attachment.document_type === "SURAT_JALAN") };
  const [previewing, setPreviewing] = useState<ResponseQCAttachmentDTO | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  // The read of the Incoming after a sure 409 STALE_VERSION (AB28): the send waits for a read that succeeds.
  const [detailRead, setDetailRead] = useState<"idle" | "loading" | "failed">("idle");
  const [focusNumber, setFocusNumber] = useState(false);
  const form = useForm<Values>({ defaultValues: initialValues(incoming) });
  // Part B: a DIRECT arrival receives into a destination warehouse; the RM choices come from the lookup (BR12).
  const direct = incoming.coverage_rule === "DIRECT";
  const destinationWarehouses = useReceiveDestinationOptions({ enabled: open && direct });
  const startRequest = useQCDialogSession(open);
  const itemFields = useFieldArray({ control: form.control, name: "items" });
  const { errors, isSubmitting } = form.formState;
  // The attempt of the page: an uncertain one locks the whole form; a sending one locks it while the request runs.
  const uncertain = receive.status === "uncertain";
  const busy = isSubmitting || receive.isSaving;
  const locked = busy || uncertain;
  const references = receiveReferences(incoming);
  const [lineValues, absentValues, receivedOn, internalNumber] = useWatch({ control: form.control, name: ["items", "absent", "received_on", "internal_batch_number"] });
  const marked = hasAbsentBatch(lineValues ?? [], absentValues ?? {});
  const lotLimit = receiveLotLimitMessage(lineValues ?? [], absentValues ?? {});
  // "Nomor tanpa batch" starts with the suggestion of the server for the Tanggal terima of the form (BR57, BR58). An attempt
  // keeps the number it sent from its send until its release, also through "Kirim Ulang" (FS12).
  const suggestion = useInternalBatchSuggestion(incoming.slug, {
    receivedOn: receivedOn ?? "",
    enabled: open && marked,
    held: receive.attempt !== null,
    value: internalNumber ?? "",
    fill: (number) => form.setValue("internal_batch_number", number),
  });
  // Only a change of a mark or of the date, or the reset of the open, starts a read; a render with old marks never does (FT05).
  useSuggestionActivation(form, suggestion, RECEIVE_SUGGESTION_FIELDS, () => receiveSuggestionDate(form.getValues()));

  // The stored destinations that the form last followed. A value that differs from them is a choice of QC.
  const followed = useRef<Record<string, string>>({});
  // The stored Surat Jalan data, followed in the same way (D12, AB28).
  const storedSj = useStoredSjFollow(form, incoming, { open, held: receive.attempt !== null, baseline: receive.attempt?.payload.display?.stored_sj });

  // Reset only when the dialog opens: a 409 reload keeps the entries and the message. A pending attempt shows the values it
  // was sent with, so a reopen never edits its payload; without one, the open takes a new key, also after a sure refusal (FS10).
  useEffect(() => {
    if (!open) return;
    if (!receive.attempt) receive.discard();
    form.reset(receive.attempt ? attemptValues(receive.attempt.payload, incoming) : initialValues(incoming));
    suggestion.restart(form.getValues("internal_batch_number"));
    followed.current = storedDestinations(items);
    setDetailRead("idle");
    // A closed dialog no longer waits for its read, nor for a suggestion.
    return () => { onRecoveryChange?.(false); suggestion.deactivate(); };
  }, [open, form]);

  // A reload can add or remove an item, or change its destination. Each item must have its lines, or the check of BR22 would not
  // see it. A destination that QC did not change follows the stored one, so the receive never sends an old one as a change.
  // A pending attempt keeps its values; this runs when it is released.
  const itemsKey = JSON.stringify(items.map((item) => [item.po_item_slug, item.destination_warehouse?.slug]));
  useEffect(() => {
    if (!open || receive.attempt) return;
    const present = form.getValues("items");
    const next = syncReceiveItems(present, items.map((item) => item.po_item_slug));
    const added = new Set(next.filter((item) => !present.includes(item)).map((item) => item.po_item_slug));
    if (next !== present) {
      itemFields.replace([...next]);
      // The errors are kept by item number, and the numbers changed. The next save names them again.
      form.clearErrors("items");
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
  }, [open, receive.attempt, itemsKey, form, itemFields.replace]);

  // AB28: a sure 409 STALE_VERSION reads the Incoming again. The entries and files stay; the next send takes the fresh versions.
  const readDetail = async () => {
    setDetailRead("loading");
    onRecoveryChange?.(true);
    const fresh = await reload().catch(() => false);
    setDetailRead(fresh ? "idle" : "failed");
    if (fresh) onRecoveryChange?.(false);
  };

  // QC_INTERNAL_BATCH_TAKEN: the refused number takes the focus once the form is open again (BR59). Its next suggestion starts at the refusal.
  useEffect(() => {
    if (!focusNumber || locked || receive.attempt) return;
    setFocusNumber(false);
    form.setFocus("internal_batch_number");
  }, [focusNumber, locked, receive.attempt, form]);

  // A confirmed rejection (a first send rejected for sure, or a resend answered with a listed code) unlocks the form.
  // The error shows on its field, then the slot releases the attempt. The values are the ones the attempt was sent with.
  const refusal = receive.firstSendFailure ?? receive.postReplayRejection;
  useEffect(() => {
    if (!open || !refusal || !receive.acknowledge(refusal.key)) return;
    const { payload } = refusal.attempt;
    const code = apiErrorCode(refusal.error);
    if (code === "QC_INTERNAL_BATCH_TAKEN") {
      // BR59: another Incoming stores the number. The field names it; the released attempt lets the next suggestion read here (FT05).
      form.setError("internal_batch_number", { type: "server", message: `Nomor ${payload.internal_batch_number ?? form.getValues("internal_batch_number").trim()} sudah dipakai` });
      void suggestion.replace();
      setFocusNumber(true);
      return;
    }
    const rows = payload.display?.rows ?? buildReceiveRequest(form.getValues("items"), references, form.getValues("absent"), "").rows;
    showReceiveError(refusal.error, form.setError, pathMapper(rows, payload.items.map((row) => row.po_item_slug), form.getValues("items")));
    if (code === "STALE_VERSION") void readDetail();
  }, [open, refusal, receive.acknowledge, form]);

  const submit = form.handleSubmit(async (values) => {
    const { items: wireItems, internal_batch_number, rows } = buildReceiveRequest(values.items, references, values.absent, values.internal_batch_number);
    const sentItems = direct ? withChangedDestinations(wireItems, values.destinations, items) : wireItems;
    const body = { received_on: values.received_on, notes: optionalText(values.notes), items: sentItems, ...(internal_batch_number !== undefined && { internal_batch_number }) };
    const mapPath = pathMapper(rows, sentItems.map((row) => row.po_item_slug), values.items);
    const checked = ReceiveCheckSchema.safeParse(body);
    const problems = receiveDocumentProblems(values, incoming, storedKinds);
    const lineProblems = receiveProblems(values.items, references, new Map(items.map((item) => [item.po_item_slug, item.rm.uom])), values.absent);
    // receiveProblems names the wrong box fields of an item, so the same fault of the request is not shown again. The lot limit
    // has its own Alert (AC88).
    const named = new Set(lineProblems.map((problem) => problem.item));
    const limit = receiveLotLimitMessage(values.items, values.absent);
    const issues = checked.success ? [] : checked.error.issues.filter((issue) => {
      if (limit && issue.path.length === 1 && issue.path[0] === "items") return false;
      if (issue.path[2] !== "received_qty" && issue.path[2] !== "packing_lines") return true;
      return !named.has(rows[Number(issue.path[1])]?.item ?? -1);
    });
    applyQCIssues(issues, form.setError, mapPath);
    for (const problem of problems) form.setError(problem.field, { type: "validate", message: problem.message });
    lineProblems.forEach(({ item, field, message }, index) =>
      form.setError(`items.${item}.${field}`, { type: "validate", message }, { shouldFocus: index === 0 && problems.length === 0 }));
    if (!checked.success || problems.length > 0 || lineProblems.length > 0 || limit) return;
    const isCurrent = startRequest();
    const result = await receive.submit({
      ...body,
      ...(optionalText(values.sj_number) && { sj_number: values.sj_number.trim() }),
      ...(values.sj_date && { sj_date: values.sj_date }),
      sj_files: values.sj_files,
      packing_list_files: values.packing_list_files,
      expected_version: incoming.version,
      expected_po_version: incoming.po.version,
      // For display only: a reopen of an uncertain save shows the lines as typed (ui.md → Terima ke Gudang QC).
      display: { items: values.items, absent: values.absent, internal_batch_number: values.internal_batch_number, rows, stored_sj: storedSj.baseline() },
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
              <ReceiveDocuments form={form} stored={storedDocuments} locked={locked} onPreview={canPreview ? setPreviewing : undefined} sjConflicts={storedSj.conflicts} onUseServer={storedSj.takeServer} />
              {marked && <InternalBatchNumber suggestion={suggestion}
                field={<InputForm name="internal_batch_number" control={form.control} label="Nomor tanpa batch" required autoComplete="off"
                  onChange={suggestion.markEdited} />} />}
              <div className="flex flex-col gap-3">
                {items.map((item) => {
                  const index = itemFields.fields.findIndex((field) => field.po_item_slug === item.po_item_slug);
                  const field = itemFields.fields[index];
                  // A replaced list gives new field ids, so the lines of an item mount again at their new place.
                  return field && <ReceiveItem key={field.id} form={form} item={item} index={index} references={references} qcWarehouse={incoming.qc_warehouse.name}
                    shipped={Boolean(incoming.shipment)} direct={direct} destinations={destinationWarehouses} />;
                })}
              </div>
              <TextareaForm name="notes" control={form.control} label="Catatan" maxLength={2000} error={errors.notes} />
            </fieldset>
            <QCFormError message={errors.root?.message} />
            {lotLimit && (
              <Alert variant="destructive" className="rounded-md">
                <AlertDescription>{lotLimit}</AlertDescription>
              </Alert>
            )}
            {detailRead === "failed" && (
              <MutationOutcomeNotice title="Data terbaru gagal dimuat. Coba lagi." actionLabel="Muat Ulang" onAction={() => void readDetail()} />
            )}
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
                  <Button type="submit" size="sm" variant="success" disabled={busy || detailRead !== "idle" || storedSj.waiting}>
                    {busy ? "Menyimpan..." : "Terima ke Gudang QC"}
                  </Button>
                )}
            </div>
          </QCForm>
          {previewing && (
            <AttachmentPreviewDialog open onOpenChange={(next) => { if (!next) setPreviewing(null); }} attachment={previewing} ownerType="INCOMING" ownerSlug={incoming.slug} />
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
