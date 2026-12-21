import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { apiErrorCode } from "@/lib/api";
import { formatQuantity } from "@/lib/utils";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { showQCApiError } from "@/features/qc/qc-form";
import { formatSjDate, formatSjNumber, qty } from "@/features/qc/qc-format";
import { useQCRefusal } from "@/features/qc/use.qc-command";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCFormError, QCStatusBadge } from "@/features/qc/components/qc-ui";
import { isCountableLot } from "../incoming-count-forms";
import {
  rematchSupplierBatchRows, SupplierBatchFormSchema, supplierBatchFieldOf, supplierBatchRows, toSupplierBatchCommand, type SupplierBatchFormValues,
} from "../incoming-supplier-batch-form.schema";
import type { SupplierBatchRecovery } from "../use.incoming-supplier-batch";
import { useLotDialogGuard } from "../use.lot-dialog-guard";
import { IncomingLotStatus } from "./incoming-lot-status";
import { LotPlace } from "./incoming-lot-quantities";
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
 * lot is a field (final-decision BR41–BR47). The page owns the attempt (FS12, L472); mount this dialog while it is open.
 */
export function IncomingBatchDialog({ incoming, recovery, onReload, canPreview, onClose }: IncomingBatchDialogProps) {
  const { command, stale, setStale } = recovery;
  const attempt = command.attempt?.payload;
  const form = useForm<SupplierBatchFormValues>({
    defaultValues: supplierBatchRows(incoming, attempt), resolver: zodResolver(SupplierBatchFormSchema), shouldFocusError: false,
  });
  const rows = useWatch({ control: form.control, name: "lots" });
  const changed = toSupplierBatchCommand({ lots: rows }).lots.length > 0;
  // "Muat Ulang" runs: the fields wait for the new read, so nothing typed meanwhile is lost at the reset.
  const [reading, setReading] = useState(false);
  const [resync, setResync] = useState(false);
  // The read after a QC_STATE_INVALID refusal failed: the rows may still hold a lot that closed (BR1-S2-03).
  const [readFailed, setReadFailed] = useState(false);
  const [previewing, setPreviewing] = useState<ResponseQCAttachmentDTO | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const startRequest = useQCDialogSession(true);
  const uncertain = recovery.uncertain;
  const busy = form.formState.isSubmitting || command.isSaving;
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
    const messages = current.lots.map((row, index) => [row.lot_slug, errors.lots?.[index]?.supplier_batch?.message] as const);
    const root = errors.root?.message;
    // A refused save stays submitted, so a corrected field is checked again at once (DS-M06).
    form.reset(next, { keepIsSubmitted: true });
    for (const [slug, message] of messages) {
      const index = next.lots.findIndex((row) => row.lot_slug === slug);
      if (message && index >= 0) form.setError(`lots.${index}.supplier_batch`, { type: "server", message });
    }
    if (root) form.setError("root", { type: "server", message: root });
    return next;
  };

  // A kept attempt shows what it sent (DS-M07). "Muat Ulang" shows the latest batches. Any other read matches the rows again.
  useEffect(() => {
    if (attempt || resync) form.reset(supplierBatchRows(incoming, attempt));
    else rematch();
    setResync(false);
    setReadFailed(false);
  }, [incoming, resync]);

  // DS-M06: react-hook-form checks a change again only after handleSubmit. A refusal resets the form, and "Kirim Ulang"
  // after a reopen never passes handleSubmit, so a field that shows a message is checked again at each change (BR1-S2-06).
  useEffect(() => {
    const subscription = form.watch((_values, { name }) => {
      if (name && /^lots\.\d+\.supplier_batch$/.test(name) && form.getFieldState(name).error) void form.trigger(name);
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
    if (apiErrorCode(error) === "STALE_VERSION") return setStale(true);
    showQCApiError(error, form.setError, supplierBatchFieldOf(values, payload));
    focusFirstError();
    // A lot closed after the read of the dialog: the next read turns it into text, and the other rows keep their entries.
    if (apiErrorCode(error) === "QC_STATE_INVALID") void readClosedLots();
  });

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
    const result = await command.submit(toSupplierBatchCommand(values)).catch(() => null);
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
        onClose={guard.requestClose} methods={form} onSubmit={submit} locked={busy || uncertain || reading}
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
              <p className="text-sm text-foreground">{formatSjNumber(incoming.delivery_note_number)} · {formatSjDate(incoming.delivery_note_date)}</p>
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
                return (
                  <div key={lot.slug} role="group" aria-label={`Lot ${lot.lot_code}`} className="flex flex-col gap-2 border-t border-border pt-2">
                    <p className="text-sm text-foreground"><strong>{lot.lot_code}</strong>: <span className="tabular-nums">{boxesText(lot, item.unit.name)}</span></p>
                    <LotPlace lot={lot} qcWarehouse={incoming.qc_warehouse.name} />
                    {index >= 0 ? (
                      <InputForm name={`lots.${index}.supplier_batch`} control={form.control} label="Batch supplier" aria-label={`Batch supplier ${lot.lot_code}`}
                        className={touchField} error={errors.lots?.[index]?.supplier_batch} />
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        {/* I17 allows inner spaces, so the batch keeps them (FE1-06). */}
                        <span className="min-w-0 whitespace-pre-wrap break-words text-sm text-muted-foreground">Batch supplier: {lot.supplier_batch ?? "-"}</span>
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

type IncomingBatchNoticeProps = {
  batch: SupplierBatchRecovery;
  /** The receive keys (BR46): without them the notice offers no resend. */
  allowed: boolean;
  onReload: () => Promise<boolean>;
  /** The dialog is open and shows the attempt itself. */
  open?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
};

/**
 * The save of "Ubah Terima Fisik" while its dialog is closed: a refresh that failed, or an unknown result (DS-M07). "Kirim
 * Ulang" carries the attempt also when no lot is open and the button of the page is gone (N12).
 */
export function IncomingBatchNotice({ batch, allowed, onReload, open = false, onOpen, onClose }: IncomingBatchNoticeProps) {
  const { command, saved } = batch;
  if (open) return null;
  if (saved === "failed") {
    return <MutationOutcomeNotice title="Batch supplier tersimpan. Data terbaru gagal dimuat." actionLabel="Muat Ulang" onAction={() => void onReload()} />;
  }
  if (!batch.uncertain) return null;
  const canResend = command.canResend && allowed && onOpen !== undefined;
  const resend = () => {
    // The dialog shows the batches of the attempt while the answer is awaited, and the errors of a refusal.
    onOpen?.();
    command.resend().then((result) => { if (result.sent) onClose?.(); }).catch(() => undefined);
  };
  return (
    <div className="flex flex-col gap-2">
      <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={canResend ? "Kirim ulang batch yang sama untuk memastikan statusnya." : undefined}
        actionLabel={canResend ? "Periksa Data" : "Periksa Akses"} onAction={() => void onReload()} disabled={command.isSaving} />
      {canResend && <Button type="button" size="sm" variant="outline" className="w-fit max-sm:h-11" disabled={command.isSaving} onClick={resend}>Kirim Ulang</Button>}
    </div>
  );
}
