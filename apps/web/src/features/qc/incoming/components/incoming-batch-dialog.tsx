import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { useForm, useWatch } from "react-hook-form";
import { PencilLine } from "lucide-react";
import { InputForm } from "@/components/ui/form/input";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { apiErrorCode } from "@/lib/api";
import { formatQuantity } from "@/lib/utils";
import { errorAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { showQCApiError } from "@/features/qc/qc-form";
import { qty } from "@/features/qc/qc-format";
import { useFocusFirstError } from "@/features/qc/use.focus-first-error";
import { useQCRefusal } from "@/features/qc/use.qc-command";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCFormError, QCStatusBadge } from "@/features/qc/components/qc-ui";
import { isCountableLot } from "../incoming-count-forms";
import {
  absentBatchNumberOf, batchChangedByOtherMessage, canMarkAbsentBatch, hasNewAbsentBatch, refreshSupplierBatchRows, rematchSupplierBatchRows, storedInternalBatch,
  supplierBatchFieldOf, supplierBatchFormSchema, supplierBatchRows, toSupplierBatchCommand, type SupplierBatchFormValues,
} from "../incoming-supplier-batch-form.schema";
import { useInternalBatchSuggestion, useSuggestionActivation } from "../use.incoming";
import type { SupplierBatchRecovery } from "../use.incoming-supplier-batch";
import { useLotDialogGuard } from "../use.lot-dialog-guard";
import { IncomingLotStatus } from "./incoming-lot-status";
import { LotPlace } from "./incoming-lot-quantities";
import { InternalBatchBadge } from "./internal-batch-badge";
import { AbsentBatchBox, RealSjFields, StoredSjText } from "./incoming-batch-fields";
import { InternalBatchNumber, InternalBatchText } from "./internal-batch-number";
import { LotDialogFrame, LotSaveActions } from "./lot-dialog-frame";
import { LotDiscardDialog } from "./lot-discard-dialog";
import { touchField } from "./lot-fields";
import { StoredDocuments } from "./receive-documents";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type Lot = Item["lots"][number];

const boxesText = (lot: Lot, uom: string | null): string => {
  const boxes = (lot.packing_lines ?? []).map((line) => `${formatQuantity(line.box_count)} box @ ${formatQuantity(line.box_content_qty)}`);
  return [boxes.join(" · "), qty(lot.received_qty, uom)].filter(Boolean).join(" = ");
};

const NEW_MARK_FIELD = /^lots\.\d+\.supplier_batch_absent$/;

type ClosedLotStatusProps = { lot: Lot; uom: string | null };

/** A closed lot keeps its status badge of the page; a lot whose receipt was corrected says so (ui.md → Ubah Terima Fisik). */
function ClosedLotStatus({ lot, uom }: ClosedLotStatusProps) {
  if (lot.counted_at === null && !isCountableLot(lot)) return <QCStatusBadge label="Penerimaan dikoreksi" tone="neutral" />;
  return <IncomingLotStatus lot={lot} uom={uom} />;
}

type IncomingBatchDialogProps = {
  incoming: ResponseQCIncomingDTO;
  recovery: SupplierBatchRecovery;
  /** "Periksa Data" and "Muat Ulang": reads the Incoming again and tells whether the read succeeded. */
  onReload: () => Promise<boolean>;
  /** The QC category read key: a preview needs the download right. */
  canPreview: boolean;
  onClose: () => void;
};

/**
 * "Ubah Terima Fisik": the receipt of the Incoming as text, in the layout of Terima Fisik. Only the supplier batch of an open
 * lot, its "Tidak ada batch", and the real SJ number of an internal one are fields (final-decision BR41–BR47, BR61, BR62,
 * BR68). The page owns the attempt (FS12, L472); mount this dialog while it is open.
 */
export function IncomingBatchDialog({ incoming, recovery, onReload, canPreview, onClose }: IncomingBatchDialogProps) {
  const { command, stale, setStale } = recovery;
  const attempt = command.attempt?.payload;
  // The rule of "Nomor internal" follows the stored number, which a read or a suggestion can change while the dialog is open. The
  // date of "Tanggal SJ asli" may not pass Tanggal terima (BR69).
  const storedNumber = useRef<string | null>(null);
  const receivedOn = useRef(incoming.received_on);
  receivedOn.current = incoming.received_on;
  const form = useForm<SupplierBatchFormValues>({
    defaultValues: supplierBatchRows(incoming, attempt), shouldFocusError: false,
    resolver: (values, context, options) => zodResolver(supplierBatchFormSchema(storedNumber.current, receivedOn.current))(values, context, options),
  });
  const [rows, typedNumber, sjEntry] = useWatch({ control: form.control, name: ["lots", "internal_batch_number", "sj"] });
  const { has } = usePermissions();
  const setError = useSetAtom(errorAtom);
  const newMark = hasNewAbsentBatch(rows);
  const storedOfIncoming = storedInternalBatch(incoming);
  const uncertain = recovery.uncertain;
  // A held attempt shows what it sent, from its send until its release, also through "Kirim Ulang" (FS12, DS-M07).
  const held = command.attempt !== null;
  // After the receipt the suggestion takes the stored receipt date (api.md → Suggestion read), so it sends no date.
  const suggestion = useInternalBatchSuggestion(incoming.slug, {
    receivedOn: undefined, enabled: newMark && storedOfIncoming === null, held, value: typedNumber ?? "",
    fill: (number) => form.setValue("internal_batch_number", number),
  });
  // Only a change of a mark, or a reset (the open, a read), starts a read; a render never does (FT05).
  useSuggestionActivation(form, suggestion, NEW_MARK_FIELD, () => (hasNewAbsentBatch(form.getValues("lots")) && storedOfIncoming === null ? { receivedOn: undefined } : null));
  // The number of a held attempt goes first on its checked lots, also when a read since then has another stored number; an
  // attempt that sent none shows the stored number it saw (DS-M07). Otherwise a suggestion with `stored: true` means another
  // session gave the Incoming its number; it counts before the next read.
  const stored = attempt?.internal_batch_number !== undefined ? null
    : attempt?.display?.internal_batch_number ?? storedOfIncoming ?? (suggestion.stored ? suggestion.number : null);
  storedNumber.current = stored;
  // A typed SJ input counts, so a half pair reaches its field message (AC97).
  const sjTyped = sjEntry !== undefined && (sjEntry.delivery_note_number.trim() !== "" || (sjEntry.delivery_note_date ?? "") !== "");
  const changed = sjTyped || (toSupplierBatchCommand({ lots: rows }, stored).lots ?? []).length > 0;
  // CR branch r1 F2: a typed number that the stored one replaces waits for a read that shows the stored number (FS12, BR61).
  const storedUnread = !held && storedOfIncoming === null && suggestion.stored && (typedNumber ?? "").trim() !== suggestion.number;
  // "Muat Ulang" runs: the fields wait for the new read, so nothing typed meanwhile is lost at the reset.
  const [reading, setReading] = useState(false);
  const [resync, setResync] = useState(false);
  // The read after a QC_STATE_INVALID refusal failed: the rows may still hold a lot that closed (BR1-S2-03).
  const [readFailed, setReadFailed] = useState(false);
  // QC_INTERNAL_BATCH_TAKEN: the field takes the focus once the form is open again (BR59).
  const [focusNumber, setFocusNumber] = useState(false);
  const [previewing, setPreviewing] = useState<ResponseQCAttachmentDTO | null>(null);
  const startRequest = useQCDialogSession(true);
  const busy = form.formState.isSubmitting || command.isSaving;
  const locked = busy || uncertain || reading;
  // DS-O04: a refusal waits until the fields are open again.
  const [body, focusFirstError] = useFocusFirstError<HTMLDivElement>(locked || held);
  const close = () => {
    setStale(false);
    onClose();
  };
  const guard = useLotDialogGuard({ dirty: changed, uncertain, busy, onClose: close });

  // FS10: a new open without an active or uncertain attempt starts with a new key, also after a sure refusal.
  useEffect(() => { if (!command.attempt) command.discard(); }, []);

  // The rows are the open lots of the read: a lot that closed is text now, and the typed rows stay (BR44, F1).
  // A field message moves with its lot, and the form message stays (DS-O04). The read after a 409 or a QC_STATE_INVALID also
  // gives a typed lot whose stored batch changed the stored batch, with its message (ui.md → Simpan, change 2026-12-22).
  const rematch = (refresh = false): SupplierBatchFormValues => {
    const current = form.getValues();
    const { values: next, replaced } = refresh ? refreshSupplierBatchRows(current, incoming) : { values: rematchSupplierBatchRows(current, incoming), replaced: [] };
    if (next === current) return current;
    const { errors } = form.formState;
    const messages = current.lots.map((row, index) =>
      [row.lot_slug, errors.lots?.[index]?.supplier_batch?.message, errors.lots?.[index]?.supplier_batch_absent?.message] as const);
    const root = errors.root?.message;
    const number = errors.internal_batch_number?.message;
    const sjMessages = [["sj.delivery_note_number", errors.sj?.delivery_note_number?.message], ["sj.delivery_note_date", errors.sj?.delivery_note_date?.message]] as const;
    // A refused save stays submitted, so a corrected field is checked again at once (DS-M06).
    form.reset(next, { keepIsSubmitted: true });
    for (const [slug, batch, absent] of messages) {
      const index = next.lots.findIndex((row) => row.lot_slug === slug);
      if (batch && index >= 0) form.setError(`lots.${index}.supplier_batch`, { type: "server", message: batch });
      if (absent && index >= 0) form.setError(`lots.${index}.supplier_batch_absent`, { type: "server", message: absent });
    }
    // A lot that now holds the internal number is checked and hides its batch input: the message stands at its box (DS-O04).
    for (const { lot_slug: slug, batch } of replaced) {
      const index = next.lots.findIndex((row) => row.lot_slug === slug);
      const field = next.lots[index]?.supplier_batch_absent === true ? "supplier_batch_absent" : "supplier_batch";
      if (index >= 0) form.setError(`lots.${index}.${field}`, { type: "server", message: batchChangedByOtherMessage(batch) });
    }
    for (const [name, message] of sjMessages) if (message && next.sj) form.setError(name, { type: "server", message });
    if (number) form.setError("internal_batch_number", { type: "server", message: number });
    if (root) form.setError("root", { type: "server", message: root });
    return next;
  };

  // A kept attempt shows what it sent (DS-M07). The read after a 409 or a refusal derives each part from the fresh data and
  // keeps an unaffected entry, also the SJ entry (ui.md → Simpan, change 2026-12-22). Any other read matches the rows again.
  useEffect(() => {
    if (attempt) form.reset(supplierBatchRows(incoming, attempt));
    else rematch(resync);
    setResync(false);
    setReadFailed(false);
  }, [incoming, resync]);

  // A cancelled Incoming takes no change (AC99). An attempt with an unknown result keeps its notice on the page.
  useEffect(() => {
    if (incoming.status !== "CANCELLED") return;
    setError({ message: "Incoming sudah dibatalkan" });
    close();
  }, [incoming.status]);

  // DS-M06: react-hook-form checks a change again only after handleSubmit. A refusal resets the form, and "Kirim Ulang"
  // after a reopen never passes handleSubmit, so a field that shows a message is checked again at each change (BR1-S2-06).
  // The number is checked again only at an edit of the user: the next suggestion keeps "Nomor ... sudah dipakai" (BR59).
  // The two SJ inputs depend on each other, so a change of one checks both again while one shows a message (AC97).
  useEffect(() => {
    const subscription = form.watch((_values, { name, type }) => {
      if (name === "sj.delivery_note_number" || name === "sj.delivery_note_date") {
        if (form.getFieldState("sj.delivery_note_number").error || form.getFieldState("sj.delivery_note_date").error) void form.trigger(["sj.delivery_note_number", "sj.delivery_note_date"]);
        return;
      }
      if (!name || !(/^lots\.\d+\.supplier_batch$/.test(name) || (name === "internal_batch_number" && type === "change"))) return;
      if (form.getFieldState(name).error) void form.trigger(name);
    });
    return () => subscription.unsubscribe();
  }, [form]);

  // A server refusal shows once at its field; 409 STALE_VERSION has its own Alert (ui.md → Simpan). Each sure refusal ends
  // the attempt, so the rows match the latest read again: a lot that closed while the attempt was kept is text now.
  useQCRefusal(recovery, (error, payload) => {
    form.reset(form.getValues());
    const values = rematch();
    const code = apiErrorCode(error);
    if (code === "STALE_VERSION") return setStale(true);
    if (code === "QC_INTERNAL_BATCH_TAKEN") {
      // BR59: another Incoming stores the number. The field names it; the refusal released the attempt, so the one read of the
      // next suggestion starts here, never from a render (FT05), as in Terima Fisik.
      form.setError("internal_batch_number", { type: "server", message: `Nomor ${payload.internal_batch_number ?? values.internal_batch_number ?? ""} sudah dipakai` });
      void suggestion.replace();
      return setFocusNumber(true);
    }
    if (code === "QC_INTERNAL_BATCH_FIXED") {
      // Another session gave the Incoming its number. The read shows it on the checked lots and the field goes; the entries stay.
      form.setError("root", { type: "server", message: error.message });
      return void readClosedLots();
    }
    showQCApiError(error, form.setError, supplierBatchFieldOf(values, payload));
    focusFirstError();
    // A lot closed after the read of the dialog: the next read turns it into text, and the other rows keep their entries.
    if (code === "QC_STATE_INVALID") void readClosedLots();
  });

  useEffect(() => {
    if (!focusNumber || locked || held) return;
    setFocusNumber(false);
    form.setFocus("internal_batch_number");
  }, [focusNumber, locked, held]);

  // A suggestion that the Incoming has a number: read the Incoming again, as after QC_INTERNAL_BATCH_FIXED (ui.md → Simpan).
  // A held attempt waits for its outcome first.
  useEffect(() => { if (suggestion.stored && storedOfIncoming === null && !held) void readClosedLots(); }, [suggestion.stored]);

  // The fields wait for the read. Its success derives the rows again from the fresh data (the effect above); a failure offers
  // a retry.
  async function readClosedLots() {
    setReadFailed(false);
    setReading(true);
    const fresh = await onReload().catch(() => false);
    setReading(false);
    setReadFailed(!fresh);
    if (fresh) setResync(true);
  }

  const submit = form.handleSubmit(async (values) => {
    if (reading) return;
    setStale(false);
    const isCurrent = startRequest();
    if (reading || storedUnread) return;
    const request = toSupplierBatchCommand(values, stored);
    // The stored number goes with the attempt for display only (DS-M07).
    const display = stored !== null && (request.lots ?? []).some((line) => line.supplier_batch_absent === true) ? { display: { internal_batch_number: stored } } : {};
    const result = await command.submit({ ...request, ...display }).catch(() => null);
    if (result?.sent && isCurrent()) close();
  }, focusFirstError);

  async function resend() {
    const isCurrent = startRequest();
    const result = await command.resend().catch(() => null);
    if (result?.sent && isCurrent()) close();
  }

  // The entries stay through a failed read; a read that succeeded shows the latest batches (L472).
  async function readAgain() {
    setReading(true);
    const fresh = await onReload().catch(() => false);
    setReading(false);
    if (!fresh) return;
    setStale(false);
    setResync(true);
  }

  const attachments = (incoming.attachments ?? []).filter((attachment) => attachment.deleted_at === null);
  const preview = canPreview ? setPreviewing : undefined;
  const { errors } = form.formState;
  // "Tambah Lampiran" of the page takes the file of the real SJ number (BR68).
  const canUpload = has(PERMISSIONS.qc.incomingCreate) && has(poPermission(incoming.po.category, "read"));
  return (
    <>
      <LotDialogFrame
        icon={PencilLine} title="Ubah Terima Fisik"
        description={sjEntry ? "Hanya nomor SJ internal dan batch supplier yang dapat diubah." : "Hanya batch supplier yang dapat diubah."} lots={[]} lot="" onLotChange={() => undefined}
        onClose={guard.requestClose} methods={form} onSubmit={submit} locked={locked}
        notice={uncertain ? (
          <MutationOutcomeNotice title="Status penyimpanan belum pasti"
            description={command.canResend
              ? "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."
              : "Tutup dan periksa data Incoming sebelum mencoba lagi."}
            actionLabel={command.canResend ? "Periksa Data" : "Periksa Akses"} onAction={() => void onReload()} disabled={busy} />
        ) : stale ? (
          <MutationOutcomeNotice description="Data sudah diubah. Muat ulang untuk melihat data terbaru." actionLabel="Muat Ulang" disabled={busy || reading}
            onAction={() => void readAgain()} />
        ) : readFailed && (
          <MutationOutcomeNotice description="Data terbaru gagal dimuat. Coba lagi." actionLabel="Muat Ulang" disabled={busy || reading}
            onAction={() => void readClosedLots()} />
        )}
        // "Lihat" stays usable while the batch input is locked (ui.md:116).
        reference={(
          <section aria-label="Dokumen" className="flex flex-col gap-3 rounded-md border border-border p-3">
            <StoredSjText incoming={incoming} />
            <StoredDocuments title="Packing List" documents={attachments.filter((file) => file.document_type === "PACKING_LIST")} onPreview={preview} />
            <StoredDocuments title="Surat Jalan dan dokumen lain" documents={attachments.filter((file) => file.document_type !== "PACKING_LIST")} onPreview={preview} />
          </section>
        )}
        summary={null}
        actions={<LotSaveActions saveLabel="Simpan" busy={busy} waiting={reading || storedUnread || !changed} uncertain={uncertain} canResend={command.canResend}
          onResend={() => void resend()} onClose={guard.requestClose} />}
      >
        <div ref={body} className="flex flex-col gap-4">
          {/* "Nomor SJ asli": only while the SJ number is internal (BR68, BR69); a real number stays text (AC98). */}
          {sjEntry && <RealSjFields form={form} canUpload={canUpload} />}
          {/* "Nomor internal": once, while a lot is newly checked and the Incoming stores no number (BR61, AC84). */}
          {stored === null && newMark && (
            <InternalBatchNumber suggestion={suggestion} field={(
              <InputForm name="internal_batch_number" control={form.control} label="Nomor internal" required autoComplete="off" className={touchField}
                error={errors.internal_batch_number} onChange={suggestion.markEdited} />
            )} />
          )}
          {(incoming.items ?? []).map((item) => (
            <div key={item.slug} role="group" aria-label={`Item ${item.item.name}`} className="flex flex-col gap-3 rounded-md border border-border p-3">
              {/* An item that did not come shows only its name and "Tidak datang" (ui.md:117). */}
              {item.lots.length === 0 ? (
                <>
                  <p className="text-sm text-foreground"><strong>{item.item.name}</strong></p>
                  <p className="text-sm text-muted-foreground">Tidak datang</p>
                </>
              ) : (
                <p className="text-sm text-foreground">
                  <strong>{item.item.name}</strong>: {incoming.shipment ? "Jumlah dikirim supplier" : "Jumlah surat jalan"} <span className="tabular-nums">{qty(item.delivery_note_qty, item.unit.name)}</span>
                </p>
              )}
              {item.lots.map((lot) => {
                const index = rows.findIndex((row) => row.lot_slug === lot.slug);
                const row = rows[index];
                return (
                  <div key={lot.slug} role="group" aria-label={`Lot ${lot.lot_code}`} className="flex flex-col gap-2 border-t border-border pt-2">
                    <p className="text-sm text-foreground"><strong>{lot.lot_code}</strong>: <span className="tabular-nums">{boxesText(lot, item.unit.name)}</span></p>
                    <LotPlace lot={lot} qcWarehouse={incoming.qc_warehouse.name} />
                    {row ? (
                      // One column in the dialog, as in Terima Fisik (DS-O01, DS-F03).
                      <div className="flex flex-col gap-2">
                        <div className="min-w-0">
                          {row.supplier_batch_absent === true ? <InternalBatchText number={absentBatchNumberOf(row, attempt, stored ?? typedNumber ?? "")} /> : (
                            <InputForm name={`lots.${index}.supplier_batch`} control={form.control} label="Batch supplier" aria-label={`Batch supplier ${lot.lot_code}`}
                              className={touchField} error={errors.lots?.[index]?.supplier_batch} />
                          )}
                        </div>
                        {canMarkAbsentBatch(row) && <AbsentBatchBox form={form} index={index} lotCode={lot.lot_code} error={errors.lots?.[index]?.supplier_batch_absent} />}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        {/* I17 allows inner spaces, so the batch keeps them (FE1-06). */}
                        <span className="min-w-0 whitespace-pre-wrap break-words text-sm text-muted-foreground">Batch supplier: {lot.supplier_batch ?? "-"}</span>
                        {lot.supplier_batch_internal === true && <InternalBatchBadge />}
                        <ClosedLotStatus lot={lot} uom={item.unit.name} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
          <QCFormError message={errors.root?.message} />
        </div>
      </LotDialogFrame>
      {previewing && (
        <AttachmentPreviewDialog open onOpenChange={(next) => { if (!next) setPreviewing(null); }} attachment={previewing} ownerType="INCOMING" ownerSlug={incoming.slug} />
      )}
      <LotDiscardDialog {...guard.discard} />
      <LotDiscardDialog {...guard.leave} />
    </>
  );
}
