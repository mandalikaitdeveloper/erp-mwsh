import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch, type FieldError, type UseFormReturn } from "react-hook-form";
import { PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { InputForm } from "@/components/ui/form/input";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { apiErrorCode } from "@/lib/api";
import { formatQuantity } from "@/lib/utils";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { showQCApiError } from "../../qc-form";
import { formatSjDate, formatSjNumber, qty } from "../../qc-format";
import { useQCRefusal } from "../../use.qc-command";
import { useQCDialogSession } from "../../use.qc-dialog-session";
import { QCFormError, QCStatusBadge } from "../../components/qc-ui";
import { isCountableLot } from "../incoming-count-forms";
import {
  canMarkAbsentBatch, hasNewAbsentBatch, rematchSupplierBatchRows, storedInternalBatch, supplierBatchFieldOf, supplierBatchFormSchema, supplierBatchRows,
  toSupplierBatchCommand, type SupplierBatchFormValues,
} from "../incoming-supplier-batch-form.schema";
import { useInternalBatchSuggestion } from "../use.incoming";
import type { SupplierBatchRecovery } from "../use.incoming-supplier-batch";
import { useLotDialogGuard } from "../use.lot-dialog-guard";
import { IncomingLotStatus } from "./incoming-lot-status";
import { LotPlace } from "./incoming-lot-quantities";
import { InternalBatchBadge } from "./internal-batch-badge";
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

type Form = UseFormReturn<SupplierBatchFormValues>;

/** The batch of a checked lot: the internal number with "Tanpa batch supplier" (BR60), or a hint while the field is empty. */
function AbsentBatchText({ number }: { number: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">Batch</span>
      {number.trim() === ""
        ? <span className="text-sm text-muted-foreground">Nomor tanpa batch belum diisi</span>
        : (
          <span className="flex flex-wrap items-center gap-1.5 text-sm">
            <strong className="break-all">{number}</strong>
            <InternalBatchBadge />
          </span>
        )}
    </div>
  );
}

/**
 * "Tidak ada batch" of an open lot (BR61, BR62). A change empties the batch input: checked, the lot takes the internal number;
 * unchecked, the input comes back empty. A server refusal of the mark shows under it (QC_SUPPLIER_BATCH_DUPLICATE).
 */
function AbsentBatchBox({ form, index, lotCode, error }: { form: Form; index: number; lotCode: string; error: FieldError | undefined }) {
  const name = `lots.${index}.supplier_batch_absent` as const;
  const errorId = `${name}-error`;
  return (
    <Controller control={form.control} name={name} render={({ field }) => (
      <div className="flex flex-col gap-1 sm:pt-6">
        <div className="flex items-center gap-2 max-sm:min-h-11">
          <Checkbox id={name} ref={field.ref} checked={field.value === true} aria-label={`Tidak ada batch ${lotCode}`} aria-invalid={error ? true : undefined}
            aria-describedby={error?.message ? errorId : undefined} onCheckedChange={(checked) => {
              field.onChange(checked === true);
              form.setValue(`lots.${index}.supplier_batch`, "");
              form.clearErrors([`lots.${index}.supplier_batch`, name]);
            }} />
          <label htmlFor={name} className="text-xs font-medium text-foreground">Tidak ada batch</label>
        </div>
        {error?.message && <p id={errorId} className="text-xs text-destructive">{error.message}</p>}
      </div>
    )} />
  );
}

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
  /** The Purchase category read key: a preview needs the download right. */
  canPreview: boolean;
  onClose: () => void;
};

/**
 * "Ubah Terima Fisik": the receipt of the Incoming as text, in the layout of Terima Fisik. Only the supplier batch of an open
 * lot and its "Tidak ada batch" are fields (final-decision BR41–BR47, BR61, BR62). The page owns the attempt (FS12, L472);
 * mount this dialog while it is open.
 */
export function IncomingBatchDialog({ incoming, recovery, onReload, canPreview, onClose }: IncomingBatchDialogProps) {
  const { command, stale, setStale } = recovery;
  const attempt = command.attempt?.payload;
  // The rule of "Nomor tanpa batch" follows the stored number, which a read or a suggestion can change while the dialog is open.
  const storedNumber = useRef<string | null>(null);
  const form = useForm<SupplierBatchFormValues>({
    defaultValues: supplierBatchRows(incoming, attempt), shouldFocusError: false,
    resolver: (values, context, options) => zodResolver(supplierBatchFormSchema(storedNumber.current))(values, context, options),
  });
  const [rows, typedNumber] = useWatch({ control: form.control, name: ["lots", "internal_batch_number"] });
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
  // The number of a held attempt goes first on its checked lots, also when a read since then has another stored number.
  // Otherwise a suggestion with `stored: true` means another session gave the Incoming its number; it counts before the next read.
  const stored = attempt?.internal_batch_number !== undefined ? null : storedOfIncoming ?? (suggestion.stored ? suggestion.number : null);
  storedNumber.current = stored;
  const changed = toSupplierBatchCommand({ lots: rows }, stored).lots.length > 0;
  // "Muat Ulang" runs: the fields wait for the new read, so nothing typed meanwhile is lost at the reset.
  const [reading, setReading] = useState(false);
  const [resync, setResync] = useState(false);
  // The read after a QC_STATE_INVALID refusal failed: the rows may still hold a lot that closed (BR1-S2-03).
  const [readFailed, setReadFailed] = useState(false);
  // QC_INTERNAL_BATCH_TAKEN: the next suggestion and the focus wait until the form is open again (BR59).
  const [renewNumber, setRenewNumber] = useState(false);
  const [previewing, setPreviewing] = useState<ResponseQCAttachmentDTO | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const startRequest = useQCDialogSession(true);
  const busy = form.formState.isSubmitting || command.isSaving;
  const locked = busy || uncertain || reading;
  const close = () => {
    setStale(false);
    onClose();
  };
  const guard = useLotDialogGuard({ dirty: changed, uncertain, busy, onClose: close });

  // FS10: a new open without an active or uncertain attempt starts with a new key, also after a sure refusal.
  useEffect(() => { if (!command.attempt) command.discard(); }, []);

  // The rows are the open lots of the read: a lot that closed is text now, and the typed rows stay (BR44, F1).
  // A field message moves with its lot, and the form message stays (DS-O04).
  const rematch = (): SupplierBatchFormValues => {
    const current = form.getValues();
    const next = rematchSupplierBatchRows(current, incoming);
    if (next === current) return current;
    const { errors } = form.formState;
    const messages = current.lots.map((row, index) =>
      [row.lot_slug, errors.lots?.[index]?.supplier_batch?.message, errors.lots?.[index]?.supplier_batch_absent?.message] as const);
    const root = errors.root?.message;
    const number = errors.internal_batch_number?.message;
    // A refused save stays submitted, so a corrected field is checked again at once (DS-M06).
    form.reset(next, { keepIsSubmitted: true });
    for (const [slug, batch, absent] of messages) {
      const index = next.lots.findIndex((row) => row.lot_slug === slug);
      if (batch && index >= 0) form.setError(`lots.${index}.supplier_batch`, { type: "server", message: batch });
      if (absent && index >= 0) form.setError(`lots.${index}.supplier_batch_absent`, { type: "server", message: absent });
    }
    if (number) form.setError("internal_batch_number", { type: "server", message: number });
    if (root) form.setError("root", { type: "server", message: root });
    return next;
  };

  // A kept attempt shows what it sent (DS-M07). "Muat Ulang" shows the latest batches and keeps the typed number for a lot that
  // is checked again. Any other read matches the rows again.
  useEffect(() => {
    if (attempt) form.reset(supplierBatchRows(incoming, attempt));
    else if (resync) form.reset({ ...supplierBatchRows(incoming), internal_batch_number: form.getValues("internal_batch_number") });
    else rematch();
    setResync(false);
    setReadFailed(false);
  }, [incoming, resync]);

  // DS-M06: react-hook-form checks a change again only after handleSubmit. A refusal resets the form, and "Kirim Ulang"
  // after a reopen never passes handleSubmit, so a field that shows a message is checked again at each change (BR1-S2-06).
  // The number is checked again only at an edit of the user: the next suggestion keeps "Nomor ... sudah dipakai" (BR59).
  useEffect(() => {
    const subscription = form.watch((_values, { name, type }) => {
      if (!name || !(/^lots\.\d+\.supplier_batch$/.test(name) || (name === "internal_batch_number" && type === "change"))) return;
      if (form.getFieldState(name).error) void form.trigger(name);
    });
    return () => subscription.unsubscribe();
  }, [form]);

  // The error text needs one render before its field can be found (DS-O04).
  const focusFirstError = () => {
    setTimeout(() => body.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(), 0);
  };

  // A server refusal shows once at its field; 409 STALE_VERSION has its own Alert (ui.md → Simpan). Each sure refusal ends
  // the attempt, so the rows match the latest read again: a lot that closed while the attempt was kept is text now.
  useQCRefusal(recovery, (error, payload) => {
    form.reset(form.getValues());
    const values = rematch();
    const code = apiErrorCode(error);
    if (code === "STALE_VERSION") return setStale(true);
    if (code === "QC_INTERNAL_BATCH_TAKEN") {
      // BR59: another Incoming stores the number. The field names it and takes the next suggestion, as in Terima Fisik.
      form.setError("internal_batch_number", { type: "server", message: `Nomor ${payload.internal_batch_number ?? values.internal_batch_number ?? ""} sudah dipakai` });
      return setRenewNumber(true);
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
    if (!renewNumber || locked || held) return;
    setRenewNumber(false);
    void suggestion.replace();
    form.setFocus("internal_batch_number");
  }, [renewNumber, locked, held]);

  // A suggestion that the Incoming has a number: read the Incoming again, as after QC_INTERNAL_BATCH_FIXED (ui.md → Simpan).
  // A held attempt waits for its outcome first.
  useEffect(() => { if (suggestion.stored && storedOfIncoming === null && !held) void readClosedLots(); }, [suggestion.stored]);

  // The fields wait for the read. Its success matches the rows again by slug (the effect above); a failure offers a retry.
  async function readClosedLots() {
    setReadFailed(false);
    setReading(true);
    const fresh = await onReload().catch(() => false);
    setReading(false);
    setReadFailed(!fresh);
  }

  const submit = form.handleSubmit(async (values) => {
    if (reading) return;
    setStale(false);
    const isCurrent = startRequest();
    const result = await command.submit(toSupplierBatchCommand(values, stored)).catch(() => null);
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
  return (
    <>
      <LotDialogFrame
        icon={PencilLine} title="Ubah Terima Fisik" description="Hanya batch supplier yang dapat diubah." lots={[]} lot="" onLotChange={() => undefined}
        onClose={guard.requestClose} methods={form} onSubmit={submit} locked={locked}
        notice={uncertain ? (
          <MutationOutcomeNotice title="Status penyimpanan belum pasti"
            description={command.canResend
              ? "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."
              : "Tutup dan periksa data Incoming sebelum mencoba lagi."}
            actionLabel={command.canResend ? "Periksa Data" : "Periksa Akses"} onAction={() => void onReload()} disabled={busy} />
        ) : stale ? (
          <MutationOutcomeNotice description="Batch sudah diubah. Muat ulang untuk melihat batch terbaru." actionLabel="Muat Ulang" disabled={busy || reading}
            onAction={() => void readAgain()} />
        ) : readFailed && (
          <MutationOutcomeNotice description="Data terbaru gagal dimuat. Coba lagi." actionLabel="Muat Ulang" disabled={busy || reading}
            onAction={() => void readClosedLots()} />
        )}
        // "Lihat" stays usable while the batch input is locked (ui.md:116).
        reference={(
          <section aria-label="Dokumen" className="flex flex-col gap-3 rounded-md border border-border p-3">
            <div>
              <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Surat Jalan</p>
              <p className="text-sm text-foreground">{formatSjNumber(incoming.sj_number)} · {formatSjDate(incoming.sj_date)}</p>
            </div>
            <StoredDocuments title="Packing List" documents={attachments.filter((file) => file.document_type === "PACKING_LIST")} onPreview={preview} />
            <StoredDocuments title="Surat Jalan dan dokumen lain" documents={attachments.filter((file) => file.document_type !== "PACKING_LIST")} onPreview={preview} />
          </section>
        )}
        summary={null}
        actions={<LotSaveActions saveLabel="Simpan" busy={busy} waiting={reading || !changed} uncertain={uncertain} canResend={command.canResend}
          onResend={() => void resend()} onClose={guard.requestClose} />}
      >
        <div ref={body} className="flex flex-col gap-4">
          {/* "Nomor tanpa batch": once, while a lot is newly checked and the Incoming stores no number (BR61, AC84). */}
          {stored === null && newMark && (
            <div className="flex flex-col gap-1.5 rounded-md border border-border p-3">
              <InputForm name="internal_batch_number" control={form.control} label="Nomor tanpa batch" required autoComplete="off" className={touchField}
                error={errors.internal_batch_number} />
              <p className="text-xs text-muted-foreground">Saran dari sistem; boleh diubah. Nomor tidak boleh sama dengan Incoming lain.</p>
              {suggestion.isLoading && <p role="status" className="text-xs text-muted-foreground">Memuat saran nomor...</p>}
              {suggestion.isError && (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs text-destructive">Saran nomor gagal dimuat.</p>
                  <Button type="button" variant="outline" size="sm" className="max-sm:h-11" disabled={suggestion.isLoading} onClick={suggestion.retry}>
                    Coba Lagi
                  </Button>
                </div>
              )}
              {suggestion.isSuccess && suggestion.number === null && <p className="text-xs text-muted-foreground">Ketik nomor tanpa batch.</p>}
            </div>
          )}
          {(incoming.items ?? []).map((item) => (
            <div key={item.slug} role="group" aria-label={`Item ${item.rm.name}`} className="flex flex-col gap-3 rounded-md border border-border p-3">
              {/* An item that did not come shows only its name and "Tidak datang" (ui.md:117). */}
              {item.lots.length === 0 ? (
                <>
                  <p className="text-sm text-foreground"><strong>{item.rm.name}</strong></p>
                  <p className="text-sm text-muted-foreground">Tidak datang</p>
                </>
              ) : (
                <p className="text-sm text-foreground">
                  <strong>{item.rm.name}</strong>: {incoming.shipment ? "Jumlah dikirim supplier" : "Jumlah surat jalan"} <span className="tabular-nums">{qty(item.sj_qty, item.rm.uom)}</span>
                </p>
              )}
              {item.lots.map((lot) => {
                const index = rows.findIndex((row) => row.lot_slug === lot.slug);
                const row = rows[index];
                return (
                  <div key={lot.slug} role="group" aria-label={`Lot ${lot.lot_code}`} className="flex flex-col gap-2 border-t border-border pt-2">
                    <p className="text-sm text-foreground"><strong>{lot.lot_code}</strong>: <span className="tabular-nums">{boxesText(lot, item.rm.uom)}</span></p>
                    <LotPlace lot={lot} qcWarehouse={incoming.qc_warehouse.name} />
                    {row ? (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-3">
                        <div className="min-w-0 flex-1">
                          {row.supplier_batch_absent === true ? <AbsentBatchText number={stored ?? typedNumber ?? ""} /> : (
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
                        <ClosedLotStatus lot={lot} uom={item.rm.uom} />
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
