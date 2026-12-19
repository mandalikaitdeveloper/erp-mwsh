import { useEffect, useState } from "react";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { InputForm } from "@/components/ui/form/input";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { apiErrorCode } from "@/lib/api";
import { formatQuantity } from "@/lib/utils";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";
import { isLotBatchOpen } from "@erp/shared/qc/incoming/final-decision-calculation";
import { RequestQCIncomingSupplierBatchSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { applyQCIssues, showQCApiError } from "../../qc-form";
import { formatSjDate, formatSjNumber, qty } from "../../qc-format";
import { useQCRefusal } from "../../use.qc-command";
import { useQCDialogSession } from "../../use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError, QCStatusBadge } from "../../components/qc-ui";
import { isCountableLot } from "../incoming-count-forms";
import type { SupplierBatchCommand, SupplierBatchRecovery } from "../use.incoming-supplier-batch";
import { useLotDialogGuard } from "../use.lot-dialog-guard";
import { IncomingLotStatus } from "./incoming-lot-status";
import { LotPlace } from "./incoming-lot-quantities";
import { LotDiscardDialog } from "./lot-discard-dialog";
import { StoredDocuments } from "./receive-documents";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type Lot = Item["lots"][number];
/** One field per open lot. `shown` is the batch the dialog showed: the request sends it as `expected_supplier_batch` (L461). */
type Values = { lots: { slug: string; shown: string | null; batch: string }[] };

const RequestCheckSchema = RequestQCIncomingSupplierBatchSchema.omit({ idempotency_key: true });

const openLots = (incoming: ResponseQCIncomingDTO): Lot[] => (incoming.items ?? []).flatMap((item) => item.lots.filter(isLotBatchOpen));

// A kept attempt shows the batches it was sent with, so a reopen never edits the payload of its key (DS-M07).
const valuesOf = (incoming: ResponseQCIncomingDTO, attempt: SupplierBatchCommand | undefined): Values => ({
  lots: openLots(incoming).map((lot) => {
    const sent = attempt?.lots.find((line) => line.lot_slug === lot.slug);
    return { slug: lot.slug, shown: sent ? sent.expected_supplier_batch : lot.supplier_batch, batch: sent?.supplier_batch ?? lot.supplier_batch ?? "" };
  }),
});

// BR42: a lot without a batch may stay empty; that line is unchanged. Every other difference is a change, also an emptied batch.
const changedLines = (values: Values): SupplierBatchCommand["lots"] =>
  values.lots.flatMap((line) => line.batch.trim() === (line.shown ?? "") ? [] : [{ lot_slug: line.slug, expected_supplier_batch: line.shown, supplier_batch: line.batch }]);

const boxesText = (lot: Lot, uom: string | null): string => {
  const boxes = (lot.packing_lines ?? []).map((line) => `${formatQuantity(line.box_count)} box @ ${formatQuantity(line.box_content_qty)}`);
  return [boxes.join(" · "), qty(lot.received_qty, uom)].filter(Boolean).join(" = ");
};

/** A closed lot keeps its status badge of the page; a lot whose receipt was corrected says so (ui.md → Ubah Terima Fisik). */
function ClosedLotStatus({ lot, uom }: { lot: Lot; uom: string | null }) {
  if (lot.counted_at === null && !isCountableLot(lot)) return <QCStatusBadge label="Penerimaan dikoreksi" tone="neutral" />;
  return <IncomingLotStatus lot={lot} uom={uom} />;
}

/**
 * "Ubah Terima Fisik": the receipt of the Incoming as text, in the layout of Terima Fisik. Only the supplier batch of an open
 * lot is a field (final-decision BR41–BR47). The page owns the attempt (FS12, L472); mount this dialog while it is open.
 */
export function IncomingBatchDialog({ incoming, recovery, reload, canPreview, onClose }: {
  incoming: ResponseQCIncomingDTO;
  recovery: SupplierBatchRecovery;
  /** "Periksa Data" and "Muat Ulang": reads the Incoming again. */
  reload: () => Promise<boolean>;
  /** The Purchase category read key: a preview needs the download right. */
  canPreview: boolean;
  onClose: () => void;
}) {
  const { command } = recovery;
  const attempt = command.attempt?.payload;
  const form = useForm<Values>({ defaultValues: valuesOf(incoming, attempt) });
  const lines = useWatch({ control: form.control, name: "lots" });
  const changed = changedLines({ lots: lines });
  const [stale, setStale] = useState(false);
  const [resync, setResync] = useState(false);
  const [previewing, setPreviewing] = useState<ResponseQCAttachmentDTO | null>(null);
  const startRequest = useQCDialogSession(true);
  const uncertain = recovery.uncertain;
  const busy = form.formState.isSubmitting || command.isSaving;
  const guard = useLotDialogGuard({ dirty: changed.length > 0, uncertain, busy, onClose });

  // A fresh read replaces the rows while nothing is typed, and after "Muat Ulang" of a changed batch. A kept attempt keeps its values.
  useEffect(() => {
    if (attempt || (changed.length > 0 && !resync)) return;
    form.reset(valuesOf(incoming, undefined));
    setResync(false);
  }, [incoming]);

  // A server refusal shows once at its field; 409 STALE_VERSION has its own Alert (ui.md → Simpan).
  useQCRefusal(recovery, (error, payload) => {
    if (apiErrorCode(error) === "STALE_VERSION") return setStale(true);
    const rows = form.getValues("lots");
    showQCApiError(error, form.setError, (path) => {
      const match = /^lots\.(\d+)\.supplier_batch$/.exec(path);
      const index = match ? rows.findIndex((row) => row.slug === payload.lots[Number(match[1])]?.lot_slug) : -1;
      return index < 0 ? null : `lots.${index}.batch`;
    });
  });

  const submit = form.handleSubmit(async (values) => {
    const sent = changedLines(values);
    const checked = RequestCheckSchema.safeParse({ lots: sent });
    if (!checked.success) {
      const fieldOf = (path: string): FieldPath<Values> | null => {
        const match = /^lots\.(\d+)\.supplier_batch$/.exec(path);
        const index = match ? values.lots.findIndex((row) => row.slug === sent[Number(match[1])]?.lot_slug) : -1;
        return index < 0 ? null : `lots.${index}.batch`;
      };
      applyQCIssues(checked.error.issues, form.setError, fieldOf);
      return;
    }
    setStale(false);
    const isCurrent = startRequest();
    const result = await command.submit(checked.data).catch(() => null);
    if (result?.sent && isCurrent()) onClose();
  });

  async function resend() {
    const isCurrent = startRequest();
    const result = await command.resend().catch(() => null);
    if (result?.sent && isCurrent()) onClose();
  }

  const attachments = (incoming.attachments ?? []).filter((attachment) => attachment.deleted_at === null);
  const preview = canPreview ? setPreviewing : undefined;
  const { errors } = form.formState;
  return (
    <>
      <Dialog open onOpenChange={(next) => { if (!next) guard.requestClose(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <QCDialogHeader icon={PencilLine} title="Ubah Terima Fisik" description="Hanya batch supplier yang dapat diubah." />
          <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-4">
            {uncertain && (
              <MutationOutcomeNotice title="Status penyimpanan belum pasti"
                description={command.canResend
                  ? "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."
                  : "Tutup dan periksa data Incoming sebelum mencoba lagi."}
                actionLabel={command.canResend ? "Periksa Data" : "Periksa Akses"} onAction={() => void reload()} disabled={busy} />
            )}
            {stale && (
              <MutationOutcomeNotice description="Batch sudah diubah. Muat ulang untuk melihat batch terbaru." actionLabel="Muat Ulang" disabled={busy}
                onAction={() => { setStale(false); setResync(true); void reload(); }} />
            )}
            <section aria-label="Dokumen" className="flex flex-col gap-3 rounded-md border border-border p-3">
              <div>
                <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Surat Jalan</p>
                <p className="text-sm text-foreground">{formatSjNumber(incoming.sj_number)} · {formatSjDate(incoming.sj_date)}</p>
              </div>
              <StoredDocuments title="Packing List" documents={attachments.filter((file) => file.document_type === "PACKING_LIST")} onPreview={preview} />
              <StoredDocuments title="Surat Jalan dan dokumen lain" documents={attachments.filter((file) => file.document_type !== "PACKING_LIST")} onPreview={preview} />
            </section>
            <fieldset disabled={busy || uncertain} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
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
                    const index = lines.findIndex((line) => line.slug === lot.slug);
                    return (
                      <div key={lot.slug} role="group" aria-label={`Lot ${lot.lot_code}`} className="flex flex-col gap-2 border-t border-border pt-2">
                        <p className="text-sm text-foreground"><strong>{lot.lot_code}</strong>: <span className="tabular-nums">{boxesText(lot, item.rm.uom)}</span></p>
                        <LotPlace lot={lot} qcWarehouse={incoming.qc_warehouse.name} />
                        {index >= 0 ? (
                          <InputForm name={`lots.${index}.batch`} control={form.control} label="Batch supplier" aria-label={`Batch supplier ${lot.lot_code}`}
                            error={errors.lots?.[index]?.batch} />
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm text-muted-foreground">Batch supplier: {lot.supplier_batch ?? "-"}</span>
                            <ClosedLotStatus lot={lot} uom={item.rm.uom} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </fieldset>
            <QCFormError message={errors.root?.message} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={guard.requestClose}>{uncertain ? "Tutup" : "Batal"}</Button>
              {uncertain
                ? command.canResend && <Button type="button" variant="success" size="sm" disabled={busy} onClick={() => void resend()}>Kirim Ulang</Button>
                : <Button type="submit" variant="success" size="sm" disabled={busy || changed.length === 0}>{busy ? "Menyimpan…" : "Simpan"}</Button>}
            </div>
          </QCForm>
          {previewing && (
            <AttachmentPreviewDialog open onOpenChange={(next) => { if (!next) setPreviewing(null); }} attachment={previewing} ownerType="INCOMING" ownerSlug={incoming.slug} />
          )}
        </DialogContent>
      </Dialog>
      <LotDiscardDialog {...guard.discard} />
      <LotDiscardDialog {...guard.leave} />
    </>
  );
}

/**
 * The save of "Ubah Terima Fisik" while its dialog is closed: a refresh that failed, or an unknown result (DS-M07). "Kirim
 * Ulang" carries the attempt also when no lot is open and the button of the page is gone (N12). `allowed`: the receive keys.
 */
export function IncomingBatchNotice({ batch, allowed, reload, open = false, onOpen, onClose }: {
  batch: SupplierBatchRecovery;
  allowed: boolean;
  reload: () => Promise<boolean>;
  /** The dialog is open and shows the attempt itself. */
  open?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
}) {
  const { command, saved } = batch;
  if (open) return null;
  if (saved === "failed") {
    return <MutationOutcomeNotice title="Batch supplier tersimpan. Data terbaru gagal dimuat." actionLabel="Muat Ulang" onAction={() => void reload()} />;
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
        actionLabel={canResend ? "Periksa Data" : "Periksa Akses"} onAction={() => void reload()} disabled={command.isSaving} />
      {canResend && <Button type="button" size="sm" variant="outline" className="w-fit max-sm:h-11" disabled={command.isSaving} onClick={resend}>Kirim Ulang</Button>}
    </div>
  );
}
