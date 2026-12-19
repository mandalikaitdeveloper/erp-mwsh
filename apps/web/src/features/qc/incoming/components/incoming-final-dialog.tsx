import { useEffect, useRef, useState, type Ref } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { PackageCheck } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { usePermissions } from "@/features/auth/use.permissions";
import { apiErrorCode } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { QCFormError } from "../../components/qc-ui";
import { showQCApiError } from "../../qc-form";
import { qty } from "../../qc-format";
import { useQCRefusal } from "../../use.qc-command";
import { useQCDraft } from "../../use.qc-draft";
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
import { LotDraftNotice } from "./lot-draft-notice";
import { sectionTitle, touchField } from "./lot-fields";

const NOTES_MAX = 2000;

type IncomingFinalDialogProps = { incoming: ResponseQCIncomingDTO; recovery: DecisionRecovery; initialLot?: string | undefined; onClose: () => void };
/** The entries of the last sent save: a reopened dialog shows them while its answer is unknown (DS-M07). */
type SentFinal = { row: DecisionLotRow; values: FinalFormValues };

/** "Keputusan Akhir": the lots that both checks released, one per view (final-decision ui.md). Mount it at the page root. */
export function IncomingFinalDialog({ open, ...props }: IncomingFinalDialogProps & { open: boolean }) {
  const [sent, setSent] = useState<SentFinal | null>(null);
  if (!open) return null;
  return <OpenFinalDialog {...props} sent={props.recovery.command.attempt ? sent : null} onSend={setSent} />;
}

type OpenFinalDialogProps = IncomingFinalDialogProps & { sent: SentFinal | null; onSend: (sent: SentFinal) => void };

function OpenFinalDialog({ incoming, recovery, initialLot, sent, onSend, onClose }: OpenFinalDialogProps) {
  const returnFocus = useReturnFocusToPage(true);
  const rows = finalLots(incoming);
  const [slug, setSlug] = useState(() => sent?.row.lot.slug ?? initialLot ?? rows[0]?.lot.slug);
  // A saved lot leaves the list at once, and the next one waits for the fresh Incoming, because each save changes its version.
  const [saved, setSaved] = useState<{ slug: string; version: number } | null>(null);
  const waiting = saved !== null && (recovery.saved !== null || incoming.version < saved.version);
  const open = rows.filter(({ lot }) => lot.slug !== saved?.slug);
  // An unknown save keeps its lot, also when the Incoming already shows it as decided.
  const uncertainRow = recovery.command.attempt?.replay ? rows.find(({ lot }) => lot.slug === sent?.row.lot.slug) ?? sent?.row : undefined;
  const row = uncertainRow ?? open.find(({ lot }) => lot.slug === slug) ?? open[0];

  // The page shows "Muat Ulang" for a saved lot whose fresh data failed to load.
  const failed = saved !== null && recovery.saved === "failed";
  useEffect(() => { if (failed) onClose(); }, [failed]);

  if (!row) return <CountDoneDialog title="Keputusan Akhir" message="Tidak ada lot yang menunggu keputusan akhir." onClose={onClose} onCloseAutoFocus={returnFocus} />;
  const place = open.findIndex(({ lot }) => lot.slug === row.lot.slug);
  const next = [...open.slice(place + 1), ...open.slice(0, Math.max(place, 0))][0];
  return (
    <FinalLotDialog key={row.lot.slug} incoming={incoming} recovery={recovery} rows={uncertainRow ? [uncertainRow] : open} row={row} sent={sent} onSend={onSend} onClose={onClose}
      onLotChange={setSlug} hasNext={next !== undefined} waiting={waiting}
      onSaved={(version) => {
        if (!next) return onClose();
        setSaved({ slug: row.lot.slug, version });
        setSlug(next.lot.slug);
      }} />
  );
}

type FinalLotDialogProps = OpenFinalDialogProps & {
  rows: readonly DecisionLotRow[];
  row: DecisionLotRow;
  onLotChange: (slug: string) => void;
  hasNext: boolean;
  waiting: boolean;
  /** `version`: the Incoming after the save. */
  onSaved: (version: number) => void;
};

function FinalLotDialog({ incoming, recovery, rows, row, sent, onSend, onClose, onLotChange, hasNext, waiting, onSaved }: FinalLotDialogProps) {
  const { item, lot } = row;
  const uom = item.rm.uom;
  const { command } = recovery;
  const busy = command.isSaving;
  const uncertain = command.attempt?.replay ?? false;
  const { has } = usePermissions();
  // Each sample is a Goods Issue, so it needs the key of that screen too (final-decision BR16).
  const canSample = has(PERMISSIONS.qc.issueWrite);
  const goOn = useRef(false);
  const body = useRef<HTMLDivElement>(null);
  const batchAlert = useRef<HTMLDivElement>(null);
  // BR43: the lot needs its supplier batch. A server refusal holds for the lot version that it refused, until the reload shows the batch.
  const [batchRefusedAt, setBatchRefusedAt] = useState<number | null>(null);
  const batchMissing = lot.supplier_batch === null || batchRefusedAt === lot.version;
  const stored = lot.destination_warehouse ?? item.destination_warehouse ?? incoming.destination_warehouse;
  const form = useForm<FinalFormValues>({ defaultValues: blankFinalValues(stored?.slug), resolver: zodResolver(finalFormSchema(row, canSample)), shouldFocusError: false });
  const values = form.watch();
  const { isDirty, errors } = form.formState;
  const draft = useQCDraft<FinalFormValues>({
    form: "final", lot: lot.slug, values, dirty: isDirty, paused: uncertain || waiting, parse: parseFinalDraft,
    onRestore: (entries) => form.reset(entries, { keepDefaultValues: true }),
  });
  const guard = useLotDialogGuard({ dirty: isDirty && !draft.kept, uncertain, busy, onClose });
  useEffect(() => {
    if (sent) form.reset(sent.values, { keepDefaultValues: true });
  }, []);

  // The error text needs one render before its field can be found (DS-O04).
  const focusFirstError = () => {
    setTimeout(() => (body.current?.querySelector<HTMLElement>("[aria-invalid=true]") ?? body.current?.querySelector<HTMLElement>("[data-form-error]"))?.focus(), 0);
  };
  useQCRefusal({ command }, (error) => {
    if (terminalIncomingError(error)) {
      onClose();
      void recovery.reload();
      return;
    }
    if (apiErrorCode(error) === "QC_SUPPLIER_BATCH_REQUIRED") {
      // A sure refusal (N11): the entries stay, the page reloads the lot, and its other writes stay open.
      setBatchRefusedAt(lot.version);
      void recovery.onRefused();
      setTimeout(() => batchAlert.current?.focus(), 0);
      return;
    }
    if (apiErrorCode(error) === "STALE_VERSION") form.setError("root", { type: "server", message: "Data Incoming berubah. Periksa lagi isian Anda." });
    else showQCApiError(error, form.setError, finalPathMapper(form.getValues(), canSample));
    if (error.status === 409) void recovery.onRefused();
    focusFirstError();
  });

  const finish = (version: number) => {
    draft.clear();
    if (goOn.current) onSaved(version);
    else onClose();
  };
  // Enter in a field submits the form too: a lot without a batch sends nothing and shows no field message.
  const save = (next: boolean) => batchMissing ? (event?: { preventDefault: () => void }) => event?.preventDefault() : form.handleSubmit(async (entered) => {
    if (busy || uncertain || waiting) return;
    goOn.current = next;
    onSend({ row, values: entered });
    try {
      const result = await command.submit({ kind: "FINAL", lot_code: lot.lot_code, body: {
        expected_version: incoming.version, lot_slug: lot.slug, expected_lot_version: lot.version, ...toFinalContent(entered, canSample, movesGoods(entered, row, canSample)),
      } });
      if (result.sent) finish(result.response.version);
    } catch {
      // The outcome layer keeps the answer: useQCRefusal shows a refusal, and the notice shows an unknown result.
    }
  }, focusFirstError);
  const resend = () => {
    command.resend().then((result) => { if (result.sent) finish(result.response.version); }).catch(() => undefined);
  };

  const summary = finalSummary(values, row, canSample);
  const inQc = lot.stock_place === "QC_WAREHOUSE";
  const warehouses = useReceiveDestinationOptions({ enabled: inQc });
  // BR26: only a Kertas Tester with a paired FG can go to an FG warehouse.
  const options = item.paired_fg ? [...warehouses.options, ...warehouses.finishGoodsOptions] : warehouses.options;
  const destinationName = options.find((option) => option.value === values.destination)?.label ?? (values.destination === stored?.slug ? stored?.name : undefined);
  // A lot of the direct flow is at its destination already.
  const overdrawn = summary.total_good_qty < 0;
  const moves = movesGoods(values, row, canSample);
  const cards: [string, number][] = [["Good", summary.good_qty], ["Issue kuantitas", summary.reject_quantity_qty], ["Issue kualitas", summary.reject_quality_qty]];
  return (
    <>
      <LotDialogFrame
        icon={PackageCheck} title="Keputusan Akhir" description="Isi barang yang diambil dan gudang tujuannya. Sisa barang menunggu diterima gudang tujuan setelah disimpan."
        lots={rows.map((entry) => ({ slug: entry.lot.slug, label: `${entry.lot.lot_code} · ${entry.item.rm.name}` }))} lot={lot.slug}
        onLotChange={(slug) => guard.requestLot(() => onLotChange(slug))}
        fact={<>Jumlah diterima <strong>{qty(lot.received_qty, uom)}</strong></>}
        onClose={guard.requestClose} methods={form} onSubmit={save(hasNext)} locked={busy || uncertain} loading={waiting}
        notice={<>
          {uncertain && <DecisionStatusNotice canResend={command.canResend} busy={busy} reload={recovery.reload} />}
          {batchMissing && !uncertain && <SupplierBatchAlert alertRef={batchAlert} lotCode={lot.lot_code} />}
          {draft.restored && !uncertain && <LotDraftNotice onRestart={() => { draft.clear(); form.reset(blankFinalValues(stored?.slug)); }} />}
        </>}
        summary={!waiting && (overdrawn ? "Total Good — · Total Issue —" : `Total Good ${qty(summary.total_good_qty, uom)} · Total Issue ${qty(summary.total_reject_qty, uom)}`)}
        actions={<LotSaveActions saveLabel="Simpan & Transfer" onSaveStay={hasNext ? () => void save(false)() : undefined} busy={busy} waiting={waiting || batchMissing}
          uncertain={uncertain} canResend={command.canResend} onResend={resend} onClose={guard.requestClose} kept={draft.kept} />}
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

/** ui.md → Batch gate: the save waits for the supplier batch, which only "Ubah Terima Fisik" changes (DS-M01: a section status is an `Alert`). */
function SupplierBatchAlert({ alertRef, lotCode }: { alertRef: Ref<HTMLDivElement>; lotCode: string }) {
  return (
    <Alert variant="warning" tabIndex={-1} ref={alertRef}>
      <AlertTitle>Batch supplier belum diisi</AlertTitle>
      <AlertDescription>Isi batch supplier {lotCode} lewat Ubah Terima Fisik sebelum keputusan akhir.</AlertDescription>
    </Alert>
  );
}
