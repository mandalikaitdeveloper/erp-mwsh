import { useCallback, useEffect, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { PackageCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { apiErrorCode } from "@/lib/api";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { receiveConfirmationOf, useInternalBatchSuggestion, useReceiveDestinationOptions, useSuggestionActivation, type useIncomingReceive } from "../use.incoming";
import {
  buildReceiveRequest, itemsAboveTolerance, needsInternalNumber, receiveDocumentProblems, receiveLotLimitMessage, receiveProblems, receiveReferences,
  receiveSjFields, syncReceiveItems, RECEIVE_SUGGESTION_FIELDS, receiveSuggestionDate, type ReceiveAboveTolerance,
} from "../incoming-forms";
import { applyQCIssues } from "@/features/qc/qc-form";
import { useFocusFirstError } from "@/features/qc/use.focus-first-error";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError } from "@/features/qc/components/qc-ui";
import { ReceiveDocuments } from "./receive-documents";
import { InternalBatchNumber } from "./internal-batch-number";
import { ReceiveItem, type ReceiveFormValues as Values } from "./receive-item";
import { ReceiveConfirmDialog, type ReceiveConfirmationItem } from "./receive-confirm-dialog";
import { useStoredSjFollow } from "./receive-stored-sj";
import { ReceiveCheckSchema, attemptValues, initialValues, pathMapper, showReceiveError, storedDestinations, withChangedDestinations } from "./receive-form";

type ReceiveCommand = ReturnType<typeof useIncomingReceive>;

/**
 * The open 110% question (receive-quantity-difference BR3) and the data the user saw when it opened: both versions and the
 * references. A reload that changes one of them makes the answer stale, so the question closes without a request.
 */
type AboveToleranceQuestion = { items: ReceiveAboveTolerance[]; version: number; poVersion: number; referencesKey: string };
// A 422 confirmation of a request with older versions: the question is not asked, because its reference is no longer shown.
const STALE_CONFIRMATION_MESSAGE = "Data penerimaan berubah. Periksa lagi jumlah diterima, lalu simpan lagi.";

export type IncomingReceiveDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incoming: ResponseQCIncomingDTO;
  // The attempt of the page (FS12-1): the page keeps it while this dialog hides.
  receive: ReceiveCommand;
  // Reloads the incoming detail and its attachments ("Periksa Data", DS-M07).
  reload: () => Promise<boolean>;
  // The caller decides from the QC category read key: a preview needs the download right.
  canPreview?: boolean;
  // True while the dialog waits for the read after a 409 STALE_VERSION: the page keeps the detail through a failed read (AB28).
  onRecoveryChange?: (pending: boolean) => void;
};

export function IncomingReceiveDialog({ open, onOpenChange, incoming, receive, reload, canPreview = false, onRecoveryChange }: IncomingReceiveDialogProps) {
  const items = incoming.items ?? [];
  // Every active stored document shows (BR14); only a stored Packing List lifts the file rule (final-decision BR24).
  const storedDocuments = (incoming.attachments ?? []).filter((attachment) => attachment.deleted_at === null);
  const storedKinds = { packingList: storedDocuments.some((attachment) => attachment.document_type === "PACKING_LIST"), sj: storedDocuments.some((attachment) => attachment.document_type === "DELIVERY_NOTE") };
  const [previewing, setPreviewing] = useState<ResponseQCAttachmentDTO | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  // The open 110% question with what the user saw (receive-quantity-difference BR3). Null while no question is open.
  const [aboveTolerance, setAboveTolerance] = useState<AboveToleranceQuestion | null>(null);
  // True only while the request that "Simpan" of the question started runs; no other request shows the question.
  const [confirming, setConfirming] = useState(false);
  // The read of the Incoming after a sure 409 STALE_VERSION (AB28): the send waits for a read that succeeds.
  const [detailRead, setDetailRead] = useState<"idle" | "loading" | "failed">("idle");
  const [focusNumber, setFocusNumber] = useState(false);
  // True from the 110% question until it gave the focus back. Radix does that after the exit animation, so a refused field waits.
  const [questionHeld, setQuestionHeld] = useState(false);
  // The same for the preview of a stored file, from its open until it gave the focus back.
  const [previewHeld, setPreviewHeld] = useState(false);
  const form = useForm<Values>({ defaultValues: initialValues(incoming), shouldFocusError: false });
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
  // DS-O04. A refusal waits until the form is open again and the 110% question or a preview gave the focus back.
  const [fields, focusFirstError] = useFocusFirstError<HTMLFieldSetElement>(locked || receive.attempt !== null || questionHeld || previewHeld, open);
  const references = receiveReferences(incoming);
  const basis = incoming.shipment ? "dikirim" : "dialokasikan";
  const referencesKey = JSON.stringify([...references]);
  const ask = (asked: ReceiveAboveTolerance[]) => {
    setQuestionHeld(true);
    setAboveTolerance({ items: asked, version: incoming.version, poVersion: incoming.po.version, referencesKey });
  };
  const preview = (attachment: ResponseQCAttachmentDTO) => {
    setPreviewHeld(true);
    setPreviewing(attachment);
  };
  const isStale = (question: AboveToleranceQuestion) =>
    question.version !== incoming.version || question.poVersion !== incoming.po.version || question.referencesKey !== referencesKey;
  // A reload under an open question: the user did not see the new version or reference, so the question is not shown
  // (derived at render, FT05). The request of its own "Simpan" keeps it; that answer closes it.
  const openQuestion = aboveTolerance && (confirming || !isStale(aboveTolerance)) ? aboveTolerance : null;
  const [lineValues, absentValues, receivedOn, internalNumber, sjAbsentValue] = useWatch({
    control: form.control, name: ["items", "absent", "received_on", "internal_batch_number", "delivery_note_number_absent"],
  });
  // "Tidak ada nomor SJ" shows only while the Incoming stores no SJ number (BR63, AC92). A held attempt with the mark keeps it, so
  // a reopen shows what it sent (FS12, DS-M07).
  const canMarkSj = !incoming.delivery_note_number || (receive.attempt !== null && sjAbsentValue === true);
  // One field "Nomor internal" for "Tidak ada nomor SJ" and the lines with "Tidak ada batch" (BR64).
  const marked = needsInternalNumber(lineValues ?? [], absentValues ?? {}, canMarkSj && sjAbsentValue === true);
  const lotLimit = receiveLotLimitMessage(lineValues ?? [], absentValues ?? {});
  // "Nomor internal" starts with the suggestion of the server for the Tanggal terima of the form (BR57, BR58). An attempt
  // keeps the number it sent from its send until its release, also through "Kirim Ulang" (FS12).
  const suggestion = useInternalBatchSuggestion(incoming.slug, {
    receivedOn: receivedOn ?? "",
    enabled: open && marked,
    held: receive.attempt !== null,
    value: internalNumber ?? "",
    fill: (number) => form.setValue("internal_batch_number", number),
  });
  // The last mark gone ("Tidak ada nomor SJ", a "Tidak ada batch" line, an item that did not come, or a stored SJ number that
  // arrives) hides "Nomor internal". Its message goes with it, so a later mark shows the suggestion without it (DS-M06, FF06).
  const { activate: activateSuggestion, deactivate: deactivateSuggestion } = suggestion;
  const hideNumber = useCallback(() => {
    deactivateSuggestion();
    form.clearErrors("internal_batch_number");
  }, [deactivateSuggestion, form]);
  // Only a change of a mark or of the date, or the reset of the open, starts a read; a render with old marks never does (FT05).
  useSuggestionActivation(form, { activate: activateSuggestion, deactivate: hideNumber }, RECEIVE_SUGGESTION_FIELDS, () => receiveSuggestionDate(form.getValues()));

  // The stored destinations that the form last followed. A value that differs from them is a choice of QC.
  const followed = useRef<Record<string, string>>({});
  // The stored Surat Jalan data, followed in the same way (D12, AB28).
  const storedSj = useStoredSjFollow(form, incoming, { open, held: receive.attempt !== null, baseline: receive.attempt?.payload.display?.stored_sj });

  // Reset only when the dialog opens: a 409 reload keeps the entries and the message. A pending attempt shows the values it
  // was sent with, so a reopen never edits its payload; without one, the open takes a new key, also after a sure refusal (FS10).
  useEffect(() => {
    if (!open) return;
    setAboveTolerance(null);
    setQuestionHeld(false);
    setPreviewHeld(false);
    if (!receive.attempt) receive.discard();
    form.reset(receive.attempt ? attemptValues(receive.attempt.payload, incoming) : initialValues(incoming));
    suggestion.restart(form.getValues("internal_batch_number"));
    followed.current = storedDestinations(items);
    setDetailRead("idle");
    // A closed dialog no longer waits for its read, nor for a suggestion.
    return () => { onRecoveryChange?.(false); suggestion.deactivate(); };
  }, [open, form]);

  // A stored SJ number that arrives while the dialog is open removes "Tidak ada nomor SJ" and its value (ui.md → Terima Fisik
  // dialog). The SJ fields then follow the stored data (useStoredSjFollow). A pending attempt keeps its values.
  useEffect(() => {
    if (!open || receive.attempt || !incoming.delivery_note_number || !form.getValues("delivery_note_number_absent")) return;
    form.setValue("delivery_note_number_absent", false);
  }, [open, receive.attempt, incoming.delivery_note_number, form]);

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

  // QC_INTERNAL_BATCH_TAKEN: the refused number takes the focus once the form is open again and the 110% question gave the
  // focus back (BR59). Its next suggestion starts at the refusal.
  useEffect(() => {
    if (!focusNumber || locked || receive.attempt || questionHeld) return;
    setFocusNumber(false);
    form.setFocus("internal_batch_number");
  }, [focusNumber, locked, receive.attempt, questionHeld, form]);
  // The closed question gives the focus to the opener, unless the refused number waits for it.
  const questionFocusReturn = () => {
    setQuestionHeld(false);
    return focusNumber;
  };

  // A confirmed rejection (a first send rejected for sure, or a resend answered with a listed code) unlocks the form.
  // The error shows on its field, then the slot releases the attempt. The values are the ones the attempt was sent with.
  const refusal = receive.firstSendFailure ?? receive.postReplayRejection;
  useEffect(() => {
    if (!open || !refusal || !receive.acknowledge(refusal.key)) return;
    const { payload } = refusal.attempt;
    const code = apiErrorCode(refusal.error);
    // The server asks the 110% confirmation: the same question opens; "Simpan" sends a new body with the flags (AC19).
    // A 422 of a request with older versions names a reference that the dialog no longer shows: a stale-data message
    // shows on the form, and the next save checks the current references again (BR1, BR3).
    const asked = receiveConfirmationOf(refusal.error);
    if (asked) {
      if (payload.expected_version === incoming.version && payload.expected_po_version === incoming.po.version) ask(asked);
      else {
        form.setError("root", { type: "server", message: STALE_CONFIRMATION_MESSAGE });
        focusFirstError();
      }
      return;
    }
    if (code === "QC_INTERNAL_BATCH_TAKEN") {
      // BR59: another Incoming stores the number. The field names it; the released attempt lets the next suggestion read here (FT05).
      form.setError("internal_batch_number", { type: "server", message: `Nomor ${payload.internal_batch_number ?? form.getValues("internal_batch_number").trim()} sudah dipakai` });
      void suggestion.replace();
      setFocusNumber(true);
      return;
    }
    const rows = payload.display?.rows ?? buildReceiveRequest(form.getValues("items"), references, form.getValues("absent"), "").rows;
    showReceiveError(refusal.error, form.setError, pathMapper(rows, payload.items.map((row) => row.po_item_slug), form.getValues("items")));
    focusFirstError();
    // A refused "Tidak ada nomor SJ" means that the Incoming stores an SJ number now: the read shows it (BR63).
    if (code === "STALE_VERSION" || (code === "QC_STATE_INVALID" && payload.delivery_note_number_absent === true)) void readDetail();
  }, [open, refusal, receive.acknowledge, form]);

  // `confirmed`: the PO items that the user confirmed above 110%; every lot row of each carries the flag (BR3).
  const send = async (values: Values, confirmed: ReadonlySet<string>) => {
    const { items: wireItems, internal_batch_number, rows } = buildReceiveRequest(values.items, references, values.absent, values.internal_batch_number, confirmed, values.delivery_note_number_absent);
    const sentItems = direct ? withChangedDestinations(wireItems, values.destinations, items) : wireItems;
    const isCurrent = startRequest();
    const result = await receive.submit({
      received_on: values.received_on,
      items: sentItems,
      ...(internal_batch_number !== undefined && { internal_batch_number }),
      // "Tidak ada nomor SJ" sends only its mark; else the typed number and date (BR24, BR63–BR65).
      ...receiveSjFields(values),
      sj_files: values.sj_files,
      packing_list_files: values.packing_list_files,
      expected_version: incoming.version,
      expected_po_version: incoming.po.version,
      // For display only: a reopen of an uncertain save shows the lines as typed (ui.md → Terima ke Gudang QC).
      display: { items: values.items, absent: values.absent, internal_batch_number: values.internal_batch_number, rows, stored_sj: storedSj.baseline() },
    }).catch(() => null);
    if (result?.sent && isCurrent()) onOpenChange(false);
  };

  const submit = form.handleSubmit(async (values) => {
    const { items: wireItems, internal_batch_number, rows } = buildReceiveRequest(values.items, references, values.absent, values.internal_batch_number, new Set(), values.delivery_note_number_absent);
    const sentItems = direct ? withChangedDestinations(wireItems, values.destinations, items) : wireItems;
    const body = {
      received_on: values.received_on, items: sentItems, ...(internal_batch_number !== undefined && { internal_batch_number }),
      ...(values.delivery_note_number_absent && { delivery_note_number_absent: true as const }),
    };
    const mapPath = pathMapper(rows, sentItems.map((row) => row.po_item_slug), values.items);
    const checked = ReceiveCheckSchema.safeParse(body);
    const problems = receiveDocumentProblems(values, incoming, storedKinds);
    const lineProblems = receiveProblems(values.items, references, values.absent);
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
    for (const { item, field, message } of lineProblems) form.setError(`items.${item}.${field}`, { type: "validate", message });
    if (!checked.success || problems.length > 0 || lineProblems.length > 0 || limit) {
      focusFirstError();
      return;
    }
    // Above 110% is a question, not an error (BR3, AC16): no request before "Simpan". The item total counts every box line.
    const above = itemsAboveTolerance(values.items, references, values.absent);
    if (above.length > 0) {
      ask(above);
      return;
    }
    await send(values, new Set());
    // A file error is not on a registered field, so it stays until the files change, and the next save ends here.
  }, focusFirstError);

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
    return { ...above, name: item?.item.name ?? above.po_item_slug, unit: item?.unit.name ?? null };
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
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <QCDialogHeader
            icon={PackageCheck}
            title="Terima Fisik ke Gudang QC"
            description={`Barang masuk stok ${incoming.qc_warehouse.name} dan belum diputuskan. ${direct
              ? "Barang pindah ke gudang tujuan sesudah Keputusan Akhir."
              : "Item yang tidak datang tetap menjadi sisa PO."}`}
          />
          <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3.5">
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
            <fieldset ref={fields} disabled={locked} className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
              <DatePickerForm name="received_on" control={form.control} label="Tanggal terima fisik" required error={errors.received_on} />
              <ReceiveDocuments form={form} stored={storedDocuments} locked={locked} onPreview={canPreview ? preview : undefined} sjConflicts={storedSj.conflicts} onUseServer={storedSj.takeServer}
                sjMark={canMarkSj ? { storedSjDate: incoming.delivery_note_date } : undefined} />
              {marked && <InternalBatchNumber compact suggestion={suggestion}
                field={<InputForm name="internal_batch_number" control={form.control} label="Nomor internal" required autoComplete="off"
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
            </fieldset>
            <QCFormError message={errors.root?.message} />
            {lotLimit && (
              <Alert variant="destructive" className="rounded-md" data-form-error tabIndex={-1}>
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
            <AttachmentPreviewDialog open onOpenChange={(next) => { if (!next) setPreviewing(null); }} attachment={previewing} ownerType="INCOMING" ownerSlug={incoming.slug}
              onCloseAutoFocus={() => setPreviewHeld(false)} />
          )}
        </DialogContent>
      </Dialog>
      <ReceiveConfirmDialog items={open ? confirmationItems : null} basis={basis} onCancel={() => setAboveTolerance(null)} onConfirm={confirmAboveTolerance}
        onFocusReturn={questionFocusReturn} />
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
