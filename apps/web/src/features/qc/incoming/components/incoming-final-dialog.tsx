import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { PackageCheck } from "lucide-react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { usePermissions } from "@/features/auth/use.permissions";
import { apiErrorCode } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { QCFormError } from "@/features/qc/components/qc-ui";
import { showQCApiError } from "@/features/qc/qc-form";
import { qty } from "@/features/qc/qc-format";
import { useFocusFirstError } from "@/features/qc/use.focus-first-error";
import { useQCRefusal } from "@/features/qc/use.qc-command";
import { useQCDraft } from "@/features/qc/use.qc-draft";
import { finalLots, type DecisionLotRow } from "../incoming-decision-forms";
import { terminalIncomingError } from "../incoming-errors";
import { blankFinalValues, finalFormSchema, finalPathMapper, finalSummary, movesGoods, parseFinalDraft, toFinalContent, type FinalFormValues } from "../incoming-final-form.schema";
import { useReceiveDestinationOptions } from "../use.incoming";
import type { DecisionRecovery } from "../use.incoming-decision-recovery";
import { useLotDialogGuard } from "../use.lot-dialog-guard";
import { useReturnFocusToPage } from "../use.return-focus";
import { CountDoneDialog } from "./count-done-dialog";
import { FinalSamples } from "./final-samples";
import { DecisionStatusNotice } from "./incoming-decision-status";
import { LotDialogFrame, LotSaveActions } from "./lot-dialog-frame";
import { LotDiscardDialog } from "./lot-discard-dialog";
import { LotDraftMessage, LotDraftNotice } from "./lot-draft-notice";
import { sectionTitle, touchField } from "./lot-fields";
import { SupplierBatchAlert } from "./supplier-batch-alert";

const NOTES_MAX = 2000;
const leftList = (lotCode: string) => `Lot ${lotCode} tidak menunggu keputusan akhir lagi. Isian lot itu belum tersimpan. Periksa statusnya di halaman Incoming.`;

type IncomingFinalDialogProps = {
  incoming: ResponseQCIncomingDTO; recovery: DecisionRecovery; initialLot?: string | undefined; onClose: () => void;
  /** Closes this dialog and opens "Ubah Terima Fisik"; undefined without its keys (BR46). */
  onEditBatch?: (() => void) | undefined;
};
/** The entries of the last sent save: its lot shows them until the answer is sure and shown, also in a reopened dialog (DS-M07, FS12). */
type SentFinal = { row: DecisionLotRow; values: FinalFormValues };

/** "Keputusan Akhir": the lots that both checks released, one per view (final-decision ui.md). Mount it at the page root. */
export function IncomingFinalDialog({ open, ...props }: IncomingFinalDialogProps & { open: boolean }) {
  const [sent, setSent] = useState<SentFinal | null>(null);
  if (!open) return null;
  return <OpenFinalDialog {...props} sent={props.recovery.command.attempt ? sent : null} onSend={setSent} />;
}

type OpenFinalDialogProps = IncomingFinalDialogProps & { sent: SentFinal | null; onSend: (sent: SentFinal) => void };

function OpenFinalDialog({ incoming, recovery, initialLot, sent, onSend, onClose, onEditBatch }: OpenFinalDialogProps) {
  const returnFocus = useReturnFocusToPage(true);
  const rows = finalLots(incoming);
  const [slug, setSlug] = useState(() => sent?.row.lot.slug ?? initialLot ?? rows[0]?.lot.slug);
  // A sent save keeps its lot until its answer is sure and shown, also when the Incoming already shows that lot as decided (FS12).
  const listedRow = rows.find(({ lot }) => lot.slug === sent?.row.lot.slug);
  const sentRow = listedRow ?? sent?.row;
  const row = sentRow ?? rows.find(({ lot }) => lot.slug === slug) ?? rows[0];
  const shownRows = sentRow && (recovery.command.attempt?.replay || !listedRow) ? [sentRow] : rows;
  // The refused lot can leave the list. Its form goes with it, so the next lot or the closing text shows this message.
  const [refusedLot, setRefusedLot] = useState<DecisionLotRow["lot"] | null>(null);
  const refusal = refusedLot && !shownRows.some(({ lot }) => lot.slug === refusedLot.slug) ? leftList(refusedLot.lot_code) : undefined;

  // BR2-F1: a failed read of the Incoming holds until the next successful read, so the Alert never shows it as an answer.
  // The read belongs to the Incoming, so the state lives above the lot key and stays through a lot change (CODE branch r3 F1).
  const [batchReadFailedAt, setBatchReadFailedAt] = useState<number | null>(null);
  const readBatch = async () => {
    const readAt = recovery.readAt;
    const fresh = await recovery.onRefused().catch(() => false);
    setBatchReadFailedAt(fresh ? null : readAt);
    return fresh;
  };
  // BR43: a server refusal holds for the detail read that it refused, per lot: the batch write raises no lot version (api.md),
  // so the next successful read decides from its own batch. It lives above the lot key too (CODE branch r4 F1).
  const [batchRefusedAt, setBatchRefusedAt] = useState<Readonly<Record<string, number>>>({});

  // FS10: a new open without an active or uncertain attempt starts with a new key, also after a sure refusal.
  useEffect(() => { if (!recovery.command.attempt) recovery.command.discard(); }, []);

  if (!row) return <CountDoneDialog title="Keputusan Akhir" message="Tidak ada lot yang menunggu keputusan akhir." refusal={refusal} onClose={onClose} onCloseAutoFocus={returnFocus} />;
  return (
    <FinalLotDialog key={row.lot.slug} incoming={incoming} recovery={recovery} rows={shownRows} row={row} sent={sent} onClose={onClose} onEditBatch={onEditBatch}
      onSend={(entries) => { setRefusedLot(null); onSend(entries); }} onLotChange={(changed) => { setRefusedLot(null); setSlug(changed); }}
      refusal={refusal} onRefusedLot={() => setRefusedLot(row.lot)} onReadBatch={readBatch} batchReadFailed={batchReadFailedAt === recovery.readAt}
      batchRefused={batchRefusedAt[row.lot.slug] === recovery.readAt}
      onBatchRefused={() => setBatchRefusedAt((refused) => ({ ...refused, [row.lot.slug]: recovery.readAt }))} />
  );
}

type FinalLotDialogProps = OpenFinalDialogProps & {
  rows: readonly DecisionLotRow[];
  row: DecisionLotRow;
  onLotChange: (slug: string) => void;
  /** The refused lot that left the list. */
  refusal: string | undefined;
  /** Records a refusal of this lot that keeps the dialog open. */
  onRefusedLot: () => void;
  /** Reads the Incoming again for the batch; false when the read failed. */
  onReadBatch: () => Promise<boolean>;
  /** The last read for the batch failed and no read succeeded since (BR2-F1). */
  batchReadFailed: boolean;
  /** The server refused this lot for a missing batch, and no read succeeded since (BR43). */
  batchRefused: boolean;
  /** Records a `QC_SUPPLIER_BATCH_REQUIRED` refusal of this lot against the present read. */
  onBatchRefused: () => void;
};

function FinalLotDialog({ incoming, recovery, rows, row, sent, onSend, onClose, onEditBatch, onLotChange, refusal, onRefusedLot, onReadBatch, batchReadFailed, batchRefused, onBatchRefused }: FinalLotDialogProps) {
  const { item, lot } = row;
  const uom = item.unit.name;
  const { command } = recovery;
  const busy = command.isSaving;
  const uncertain = command.attempt?.replay ?? false;
  const { has } = usePermissions();
  // Each sample is a Goods Issue, so it needs the key of that screen too (final-decision BR16).
  const canSample = has(PERMISSIONS.qc.issueWrite);
  const batchAlert = useRef<HTMLDivElement>(null);
  // BR43: the lot needs its supplier batch; a server refusal counts until the next successful read (OpenFinalDialog).
  const batchMissing = lot.supplier_batch === null || batchRefused;
  const stored = lot.destination_warehouse ?? item.destination_warehouse ?? incoming.destination_warehouse;
  const form = useForm<FinalFormValues>({ defaultValues: blankFinalValues(stored?.slug), resolver: zodResolver(finalFormSchema(row, canSample)), shouldFocusError: false });
  const values = form.watch();
  const { isDirty, errors, isSubmitting } = form.formState;
  // DS-O04. react-hook-form shows the errors of a refused save when the submit ends, so the focus waits for that too.
  const [body, focusFirstError] = useFocusFirstError<HTMLDivElement>(busy || uncertain || isSubmitting);
  // Each refusal for a missing batch moves the focus to its Alert, after the render that shows it.
  const [batchRefusals, setBatchRefusals] = useState(0);
  useEffect(() => { if (batchRefusals > 0) batchAlert.current?.focus(); }, [batchRefusals]);
  const draft = useQCDraft<FinalFormValues>({
    form: "final", lot: lot.slug, values, dirty: isDirty, paused: uncertain, sending: busy, parse: parseFinalDraft,
    onRestore: (entries) => form.reset(entries, { keepDefaultValues: true }),
  });
  // full-inspection BR20: the form opens after the draft of the lot is read. A sent save shows its own entries.
  const opening = draft.opening && !uncertain && !busy;
  const guard = useLotDialogGuard({ dirty: isDirty && !draft.kept, uncertain, busy, onClose });
  useEffect(() => {
    if (sent) form.reset(sent.values, { keepDefaultValues: true });
  }, []);

  useQCRefusal({ command }, (error) => {
    draft.resume();
    if (terminalIncomingError(error)) {
      onClose();
      void recovery.reload();
      return;
    }
    onRefusedLot();
    if (apiErrorCode(error) === "QC_SUPPLIER_BATCH_REQUIRED") {
      // A sure refusal (N11): the entries stay, the page reloads the lot, and its other writes stay open.
      onBatchRefused();
      void onReadBatch();
      setBatchRefusals((count) => count + 1);
      return;
    }
    if (apiErrorCode(error) === "STALE_VERSION") form.setError("root", { type: "server", message: "Data Incoming berubah. Periksa lagi isian Anda." });
    else showQCApiError(error, form.setError, finalPathMapper(form.getValues(), canSample));
    if (error.status === 409) void recovery.onRefused();
    focusFirstError();
  });

  // A saved lot closes the dialog; its goods wait in Penyerahan for the destination warehouse.
  const finish = () => {
    draft.clear();
    onClose();
  };
  // Enter in a field submits the form too: a lot without a batch sends nothing and shows no field message.
  const save = batchMissing || opening ? (event?: { preventDefault: () => void }) => event?.preventDefault() : form.handleSubmit(async (entered) => {
    if (busy || uncertain) return;
    onSend({ row, values: entered });
    try {
      const result = await command.submit({ kind: "FINAL", lot_code: lot.lot_code, body: {
        expected_version: incoming.version, lot_slug: lot.slug, expected_lot_version: lot.version, ...toFinalContent(entered, canSample, movesGoods(entered, row, canSample)),
      } });
      if (result.sent) finish();
    } catch {
      // The outcome layer keeps the answer: useQCRefusal shows a refusal, and the notice shows an unknown result.
    }
  }, focusFirstError);
  const resend = () => {
    command.resend().then((result) => { if (result.sent) finish(); }).catch(() => undefined);
  };

  const summary = finalSummary(values, row, canSample);
  const inQc = lot.stock_place === "QC_WAREHOUSE";
  const warehouses = useReceiveDestinationOptions({ enabled: inQc });
  // BR13: an FG item goes to an FG warehouse; the item type decides, there is no FG pair.
  const options = item.item.type === "FG" ?[...warehouses.options, ...warehouses.finishGoodsOptions] : warehouses.options;
  const destinationName = options.find((option) => option.value === values.destination)?.label ?? (values.destination === stored?.slug ? stored?.name : undefined);
  // A lot of the direct flow is at its destination already.
  const overdrawn = summary.total_good_qty < 0;
  const moves = movesGoods(values, row, canSample);
  const cards: [string, number][] = [["Good", summary.good_qty], ["Issue kuantitas", summary.reject_quantity_qty], ["Issue kualitas", summary.reject_quality_qty]];
  return (
    <>
      <LotDialogFrame
        icon={PackageCheck} title="Keputusan Akhir" description="Isi barang yang diambil dan gudang tujuannya. Sisa barang menunggu diterima gudang tujuan setelah disimpan."
        lots={rows.map((entry) => ({ slug: entry.lot.slug, label: `${entry.lot.lot_code} · ${entry.item.item.name}` }))} lot={lot.slug}
        onLotChange={(slug) => guard.requestLot(() => onLotChange(slug))}
        fact={<>Jumlah diterima <strong>{qty(lot.received_qty, uom)}</strong></>}
        onClose={guard.requestClose} methods={form} onSubmit={save} locked={busy || uncertain} opening={opening}
        notice={<>
          <QCFormError message={refusal} />
          {uncertain && <DecisionStatusNotice canResend={command.canResend} busy={busy} reload={recovery.reload} />}
          {/* The read of a refusal: the page keeps the dialog through a failed read, so the entries stay (L472). */}
          {batchMissing && !uncertain && <SupplierBatchAlert alertRef={batchAlert} lotCode={lot.lot_code} onReload={onReadBatch}
            onEditBatch={onEditBatch && (() => guard.requestLot(onEditBatch))}
            readFailed={batchReadFailed} />}
          {draft.restored && !uncertain && !busy && <LotDraftNotice onRestart={() => { draft.clear(); form.reset(blankFinalValues(stored?.slug)); }} />}
          {!uncertain && <LotDraftMessage failed={draft.failed} />}
        </>}
        summary={opening ? null : overdrawn ? "Total Good — · Total Issue —" : `Total Good ${qty(summary.total_good_qty, uom)} · Total Issue ${qty(summary.total_reject_qty, uom)}`}
        actions={<LotSaveActions saveLabel="Simpan" busy={busy} waiting={batchMissing || opening}
          uncertain={uncertain} canResend={command.canResend} onResend={resend} onClose={guard.requestClose} kept />}
      >
        <div ref={body} className="flex flex-col gap-4">
          <section aria-label="Hasil pemeriksaan" className="rounded-md border border-border bg-muted/40 p-4">
            <h3 className={sectionTitle}>Hasil pemeriksaan</h3>
            <dl className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {cards.map(([label, value]) => (
                <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-lg font-bold tabular-nums">{qty(value, uom)}</dd></div>
              ))}
            </dl>
          </section>
          {canSample && <FinalSamples form={form} uom={uom} />}
          {inQc && (
            <SelectForm name="destination" control={form.control} label="Gudang tujuan" required options={options} placeholder="Pilih gudang tujuan" canSearching isLoading={warehouses.isLoading}
              triggerClassName={touchField} disabled={!moves && !overdrawn}
              error={errors.destination ?? (warehouses.isError ? { message: "Pilihan gudang gagal dimuat. Tutup lalu buka lagi form ini." } : undefined)} />
          )}
          <div className="text-sm">
            <p>Total Good = Good − pengambilan. Total Issue = issue kuantitas + issue kualitas + pengambilan.</p>
            <p className="mt-1 font-semibold empty:hidden">
              {overdrawn ? null : moves ? destinationName ? `${qty(summary.total_good_qty, uom)} dikirim ke ${destinationName}` : "Pilih gudang tujuan untuk barang ini."
                : summary.total_good_qty > 0 ? `Barang sudah berada di ${stored?.name ?? "gudang tujuan"}` : "Tidak ada barang yang dikirim"}
            </p>
          </div>
          <InputForm name="notes" control={form.control} label="Catatan (opsional)" maxLength={NOTES_MAX} autoComplete="off" className={touchField} />
          {errors.root?.message && <div data-form-error tabIndex={-1}><QCFormError message={errors.root.message} /></div>}
        </div>
      </LotDialogFrame>
      <LotDiscardDialog {...guard.discard} />
      <LotDiscardDialog {...guard.leave} />
    </>
  );
}
