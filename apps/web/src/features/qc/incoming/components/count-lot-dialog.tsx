import { useEffect, useRef, useState, type ReactNode } from "react";
import { useForm, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ClipboardCheck } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { formatQuantity } from "@/lib/utils";
import type { QCCountItemInputDTO } from "@erp/shared/qc/incoming/incoming-count.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { isAboveTolerance } from "@erp/shared/qc/incoming/count-calculation";
import { showQCApiError } from "@/features/qc/qc-form";
import { QCFormError } from "@/features/qc/components/qc-ui";
import { qty } from "@/features/qc/qc-format";
import { useFocusFirstError } from "@/features/qc/use.focus-first-error";
import { useQCDraft } from "@/features/qc/use.qc-draft";
import {
  confirmedCount, countEntriesFor, countFormPath, countFormSchema, CountFormFieldsSchema, countOriginOf, countStartOf, growWeights, nextCheckValues, readCountForm, type CountFormValues,
} from "../incoming-count-form.schema";
import { countResultText, openedBoxFormula, type CountLot } from "../incoming-count-forms";
import { baCountHoldOf } from "../incoming-decision-forms";
import { COUNT_DATA_CHANGED_CODES, countDataChangedMessage, terminalIncomingError } from "../incoming-errors";
import { isSameOrigin } from "../lot-entry-origin";
import type { AfterCount, CountCommand, CountRecovery } from "../use.incoming-count";
import { useLotDialogGuard } from "../use.lot-dialog-guard";
import { useBaUpload } from "./ba-upload-provider";
import { CountBoxLines } from "./count-box-lines";
import { CountConfirmDialog, type CountConfirmation } from "./count-confirm-dialog";
import { CountColumnsField } from "./count-columns";
import { CountHoldPanel } from "./count-hold-panel";
import { CountWeights } from "./count-weights";
import { useHoldAction } from "./hold-action-provider";
import { countChecks } from "./lot-check-view";
import { LotBaDialogs, type HoldDialog } from "./lot-ba-section";
import { LotDraftMessage, LotDraftNotice } from "./lot-draft-notice";
import { LotDialogFrame, LotSaveActions } from "./lot-dialog-frame";
import { LotDiscardDialog } from "./lot-discard-dialog";
import { checkOutcomes, LotOutcomeField } from "./lot-outcome-field";

/** A read of the draft gives null for entries of an older form (FT03). */
const parseDraft = (value: unknown): CountFormValues | null => CountFormFieldsSchema.safeParse(value).data ?? null;

const DATA_CHANGED = { type: "server", message: countDataChangedMessage };
const ConfirmationSchema = z.object({ details: z.object({ received_qty: z.number(), counted_qty: z.number() }) });

/** What the chosen "Kelanjutan lot" does (final-decision BR4 to BR7). Cek Kualitas has the same field. */
const OUTCOME_HINT: Record<CountFormValues["outcome"], string> = {
  "": "Ada selisih. Pilih kelanjutan lot ini.",
  RECHECK: "Hitungan masuk riwayat, stok tidak berubah, lalu lot dihitung lagi.",
  RELEASED: "Jumlah good diterima, dan Laporan Kuantitas mencatat barang yang kurang. Sesudah kedua cek selesai, lot menunggu keputusan rilis Kepala QC.",
  HOLD: "Cek selesai, lot ditahan di Gudang QC, dan Berita Acara Kuantitas bisa diunduh.",
};
const FULL_COUNT_HINT = "Semua box dibuka dan dihitung. Lot ditahan dan Berita Acara dibuat.";

type CountLotDialogProps = {
  incoming: ResponseQCIncomingDTO;
  title: string;
  description: string;
  saveLabel: string;
  /** The lots of the select, and the shown one. */
  lots: readonly CountLot[];
  lot: CountLot;
  onLotChange: (slug: string) => void;
  startOf: (lot: CountLot) => CountFormValues;
  bodyOf: (item: QCCountItemInputDTO, values: CountFormValues) => CountCommand["body"];
  recovery: CountRecovery;
  reload: () => Promise<boolean>;
  /** `version`: the Incoming after the save. */
  onSaved: (after: AfterCount, version: number) => void;
  onClose: () => void;
  /** The fresh Incoming of the next check loads. */
  waiting?: boolean;
  /** The entries stay on this device after a close (final-decision BR21). A correction keeps none. */
  keepsDraft?: boolean;
  notice?: ReactNode;
  children?: (form: UseFormReturn<CountFormValues>) => ReactNode;
};

/**
 * The form of Cek Kuantitas and Koreksi Hitung: the boxes of one lot (ui.md). The page owns the attempt, so an unknown
 * result outlives this dialog; a reopened dialog shows the entries of that attempt, read-only (DS-M07, L472).
 */
export function CountLotDialog({ incoming, title, description, saveLabel, lots, lot: live, onLotChange, startOf, bodyOf, recovery, reload, onSaved, onClose,
  waiting = false, keepsDraft = false, notice, children }: CountLotDialogProps) {
  const { command, saved, sentLot } = recovery;
  const busy = command.isSaving;
  const uncertain = command.attempt?.replay ?? false;
  const locked = busy || uncertain;
  // The stage and the facts of the sent count stay until its answer is sure, also when the fresh Incoming has a new stage (DS-M07).
  const lot = locked && sentLot?.slug === live.slug ? sentLot : live;
  const [surplusReasonRequired, setSurplusReasonRequired] = useState(false);
  /** The question above 110%, with the request that it asks about and the lot that this request was checked on. */
  const [confirmation, setConfirmation] = useState<(CountConfirmation & { request: CountCommand; lot: CountLot }) | null>(null);
  const after = useRef<AfterCount>(command.attempt?.payload.after ?? "close");
  // True from the question above 110% until it gave the focus back, so a refused save waits for that.
  const [questionHeld, setQuestionHeld] = useState(false);
  const facts = { ...lot, surplus_reason_required: surplusReasonRequired };
  /** Entries that start on this lot now: they name their lot, their stage, and their HOLD (lot-entry-origin.ts). */
  const startedOn = (on: CountLot, entries = startOf(on)): CountFormValues => ({ ...entries, origin: countOriginOf(entries, on) });
  const form = useForm<CountFormValues>({ defaultValues: startedOn(lot), resolver: zodResolver(countFormSchema(facts)), shouldFocusError: false });
  const { errors, isDirty, isSubmitting } = form.formState;
  // The first error in reading order gets the focus, else the message of the form (DS-O04). react-hook-form shows the errors of a
  // refused save when the submit ends, so the focus waits for that too.
  const [body, focusFirstError] = useFocusFirstError<HTMLDivElement>(locked || isSubmitting || questionHeld);
  const values = form.watch();
  const reading = readCountForm(values, facts);
  const draft = useQCDraft<CountFormValues>({
    form: "count", lot: keepsDraft ? lot.slug : null, values, dirty: isDirty, paused: uncertain || waiting, sending: busy, parse: parseDraft,
    fit: (stored) => countEntriesFor(stored, lot),
    onRestore: (entries) => form.reset(entries, { keepDefaultValues: true }),
  });
  // full-inspection BR20: the form opens after the draft of the lot is read. A sent count shows its own entries.
  const opening = draft.opening && !locked;
  const guard = useLotDialogGuard({ dirty: isDirty && !waiting && !draft.kept, uncertain, busy, onClose });
  const upload = useBaUpload();
  const holdAction = useHoldAction();
  // An upload or a save of the BA texts with an unknown result can change the version of the lot, so the count waits (DS-M07).
  const blocked = waiting || upload.uncertain || holdAction.uncertain;
  const { has } = usePermissions();
  const canRelease = has(PERMISSIONS.qc.incomingRelease);
  const [holdDialog, setHoldDialog] = useState<HoldDialog | null>(null);
  // "Putuskan tanpa hasil" drops the typed result, also the entries that a close keeps, so it asks first (DS-M03).
  const [droppingResult, setDroppingResult] = useState(false);

  // A dialog that opens on a kept attempt of this lot shows what was sent.
  const [kept] = useState(() => (command.attempt?.payload.lot.slug === live.slug ? command.attempt.payload.values : undefined));
  useEffect(() => {
    if (kept) form.reset(kept, { keepDefaultValues: true });
  }, [kept, form]);

  const startLot = (started: CountLot) => {
    form.reset(startedOn(started));
    setSurplusReasonRequired(false);
  };
  /** Kepala QC releases the ordered HOLD without its full count (full-inspection BR10). */
  const decideWithoutResult = () => {
    setDroppingResult(false);
    // Without a typed result, a draft of another stage can still wait in the storage.
    if (isDirty) draft.clear();
    form.reset(startedOn(lot, countStartOf(lot, true)));
    setSurplusReasonRequired(false);
  };
  // The next check of the same lot starts from the saved one, so it waits for the fresh Incoming (final-decision BR32).
  const [savedCheck, setSavedCheck] = useState<{ slug: string; number: number } | null>(null);
  useEffect(() => {
    if (!savedCheck || waiting || (lot.slug === savedCheck.slug && lot.check_number <= savedCheck.number)) return;
    setSavedCheck(null);
    if (lot.slug === savedCheck.slug) form.reset(startedOn(lot));
  }, [savedCheck, waiting, lot, startOf, form]);
  const finish = (version: number) => {
    draft.clear();
    setSavedCheck(after.current === "stay" ? { slug: lot.slug, number: lot.check_number } : null);
    if (after.current === "stay") startLot(lot);
    onSaved(after.current, version);
  };
  // full-inspection BR13: another user can save a HOLD, replace it, or move it while the dialog is open. The entries then follow the new
  // stage and compare with its start, or they wait in the storage for their own stage (final-decision BR21). A sent count waits for its
  // sure answer (FS12), and a message of the form stays.
  useEffect(() => {
    if (locked || waiting) return;
    const entered = form.getValues();
    const entries = countEntriesFor(entered, lot);
    if (entries?.origin && isSameOrigin(entered.origin, entries.origin)) return;
    const { root } = form.formState.errors;
    const next = entries ?? draft.changeStage();
    startLot(lot);
    if (next) form.reset(next, { keepDefaultValues: true });
    if (root?.message) form.setError("root", { type: "server", message: root.message });
  }, [locked, waiting, lot.hold?.slug, lot.full_count]);
  // The weight fields follow the number of opened boxes (BR16). A reset to another lot empties them, so their number counts too.
  const weightRows = values.weights.length;
  useEffect(() => {
    if (!reading.weighed) return;
    const weights = form.getValues("weights");
    const grown = growWeights(weights, reading.opened);
    if (grown !== weights) form.setValue("weights", grown);
  }, [reading.weighed, reading.opened, weightRows, form]);

  // A confirmed refusal unlocks the form. Its error shows once, then the page lets the attempt go.
  const refusal = command.firstSendFailure ?? command.postReplayRejection;
  useEffect(() => {
    if (!refusal || !command.acknowledge(refusal.key)) return;
    draft.resume();
    const { error } = refusal;
    if (terminalIncomingError(error)) {
      onClose();
      void reload();
      return;
    }
    const asked = apiErrorCode(error) === "QC_COUNT_CONFIRMATION_REQUIRED" && error instanceof ApiClientError ? ConfirmationSchema.safeParse(error.body) : null;
    if (asked?.success) {
      setConfirmation({ ...asked.data.details, request: refusal.attempt.payload, lot: sentLot ?? live });
      return;
    }
    if (COUNT_DATA_CHANGED_CODES.has(apiErrorCode(error) ?? "")) {
      form.setError("root", DATA_CHANGED);
    } else {
      // Other conflicts name their own cause, for example a stock opname of the warehouse.
      showQCApiError(error, form.setError, countFormPath);
      if (form.getFieldState("over_receipt_reason").error) setSurplusReasonRequired(true);
    }
    if (error instanceof ApiClientError && error.status === 409) void reload();
    focusFirstError();
  });

  // The answer belongs to the request that the question showed. A lot that changed since ends the question, and QC checks again (DS-O04).
  const asksSameLot = confirmation !== null && confirmation.lot.version === lot.version && confirmation.lot.hold?.slug === lot.hold?.slug
    && confirmation.lot.full_count === lot.full_count;
  useEffect(() => { if (asksSameLot) setQuestionHeld(true); }, [asksSameLot]);
  useEffect(() => {
    if (confirmation === null || asksSameLot) return;
    setConfirmation(null);
    form.setError("root", DATA_CHANGED);
    focusFirstError();
  }, [confirmation, asksSameLot, form]);

  const send = async (request: CountCommand) => {
    after.current = request.after;
    recovery.onSend(lot);
    try {
      const result = await command.submit(request);
      if (result.sent) finish(result.response.version);
    } catch {
      // The outcome layer keeps the answer: the effect above shows a refusal, and the notice shows an unknown result.
    }
  };
  const save = form.handleSubmit((entered) => {
    const { item, summary } = readCountForm(entered, facts);
    if (!item || !summary) return;
    const released = item.outcome === undefined || item.outcome === "RELEASED";
    const request: CountCommand = {
      lot: { slug: lot.slug, lot_code: lot.lot_code }, values: entered, body: bodyOf(item, entered),
      // The Hold ends this check (final-decision BR7).
      after: released ? "close" : item.outcome === "HOLD" ? "held" : "stay",
    };
    // A Cek ulang and a Hold move no stock, so they need no confirmation.
    if (released && isAboveTolerance(summary.counted_qty, lot.received_qty)) {
      setConfirmation({ received_qty: lot.received_qty, counted_qty: summary.counted_qty, request, lot });
      return;
    }
    return send(request);
  }, focusFirstError);
  const resend = () => {
    command.resend().then((result) => { if (result.sent) finish(result.response.version); }).catch(() => undefined);
  };

  const { summary } = reading;
  const hold = lot.hold;
  const source = (incoming.items ?? []).flatMap((item) => item.lots.map((entry) => ({ incoming, item, lot: entry }))).find((entry) => entry.lot.slug === lot.slug);
  // full-inspection BR5: a HOLD that waits for its full count opens on the result. A correction keeps its own name.
  const resulting = reading.fullCount && !lot.is_correction;
  // BR34: a held lot shows its follow-up, and its next check only after "Cek lagi".
  const following = hold && source && !values.recheck && !reading.fullCount ? { hold, source } : undefined;
  const view = resulting
    ? { title: "Hasil Hitung 100%", tab: "Hasil Hitung", description: "Hitung semua box lot, lalu isi hasilnya." }
    : following
      ? { title: "Tindak Lanjut Hold", tab: "Tindak Lanjut", description: `Lot tetap di Gudang QC sampai ada keputusan. ${lot.full_count ? "Isi alasan release." : "Pilih cek lagi atau release."}` }
      : { title, tab: undefined, description };
  const picksFullCount = values.outcome === "HOLD" && values.full_inspection === true;
  // A kept choice that these boxes no longer offer is no choice (full-inspection BR4).
  const outcomeHint = picksFullCount ? (reading.offersFullCount ? FULL_COUNT_HINT : OUTCOME_HINT[""]) : OUTCOME_HINT[values.outcome];
  const withoutResult = resulting && canRelease && (
    <Button type="button" variant="outline" size="sm" disabled={busy || blocked || opening} onClick={() => (isDirty ? setDroppingResult(true) : decideWithoutResult())}>
      Putuskan tanpa hasil
    </Button>
  );
  const choosing = reading.offersOutcome && !following;
  // final-decision BR36: a Release with the quantity of the HOLD overrules it, so it needs the release key.
  const releasable = canRelease || !(choosing ? readCountForm({ ...values, outcome: "RELEASED" }, facts) : reading).needsReleaseReason;
  const total = reading.lines?.reduce((sum, line) => sum + line.box_count, 0) ?? 0;
  return (
    <>
      <LotDialogFrame
        icon={ClipboardCheck} title={view.title} lots={lots} lot={lot.slug}
        onLotChange={(slug) => guard.requestLot(() => { startLot(lots.find((entry) => entry.slug === slug) ?? lot); onLotChange(slug); })}
        description={view.description}
        checks={countChecks(lot.checks, lot.unit)} currentTab={view.tab}
        fact={<>{following || resulting ? "Ditahan" : `Cek ke-${lot.check_number} · Jumlah diterima`} <strong>{qty(lot.received_qty, lot.unit)}</strong></>}
        onClose={guard.requestClose} methods={form} onSubmit={opening || blocked || (following && !canRelease) ? (event) => event?.preventDefault() : save} locked={busy || uncertain} loading={waiting} opening={opening}
        notice={<div className="flex flex-col gap-3 empty:hidden">
          {uncertain && <CountStatusNotice canResend={command.canResend} busy={busy} reload={reload} />}
          {waiting && saved === "failed" && <CountSavedNotice reload={reload} />}
          {notice}
          {draft.restored && isDirty && !waiting && !locked && <LotDraftNotice onRestart={() => { draft.clear(); startLot(lot); }} />}
          {!waiting && !locked && <LotDraftMessage failed={draft.failed} />}
          <QCFormError message={errors.root?.message} />
        </div>}
        summary={waiting || opening ? null : summary ? countResultText(lot.received_qty, summary.counted_qty, lot.unit) : "Good — · Issue —"}
        actions={following && !canRelease && !uncertain ? <Button type="button" variant="outline" size="sm" onClick={guard.requestClose}>Tutup</Button>
          : <LotSaveActions saveLabel={following ? "Release" : saveLabel} busy={busy} waiting={blocked || opening}
            uncertain={uncertain} canResend={command.canResend} onResend={resend} onClose={guard.requestClose} kept={following !== undefined} alternative={withoutResult} />}
      >
        <div ref={body} className="flex min-w-0 flex-col gap-5">
          {following ? (
            <CountHoldPanel form={form} lot={lot} {...following} canRelease={canRelease} disabled={busy || blocked} uncertain={uncertain} onOpen={setHoldDialog}
              onRecheck={() => form.reset(startedOn(lot, { ...nextCheckValues(lot), recheck: true }))} />
          ) : (
            <>
              <CountBoxLines key={`${lot.slug}:${lot.check_number}`} form={form} reading={reading} unit={lot.unit} packingLines={lot.packing_lines} />
              <section className="flex flex-col gap-0.5 rounded-md border border-border bg-muted/40 px-3 py-2.5" aria-labelledby="opened-boxes" role="group">
                <h3 id="opened-boxes" className="text-sm font-semibold text-foreground">Jumlah box dibuka</h3>
                <p role="status" className="text-lg font-semibold tabular-nums text-foreground">{reading.opened === null ? "—" : `${formatQuantity(reading.opened)} box`}</p>
                <p className="text-xs text-muted-foreground">
                  {reading.minimum !== null && reading.opened !== null ? openedBoxFormula(total, reading.minimum, reading.opened)
                    : reading.fullCount ? "Terhitung otomatis: semua box dibuka." : "Terhitung otomatis dari jumlah box: √box + 1."}
                </p>
              </section>
              {reading.weighed && <CountWeights form={form} reading={reading} unit={lot.unit} />}
              {!lot.is_correction && !reading.weighed && lot.checks.at(-1)?.box_lines.some((line) => line.findings.length > 0) && (
                <p className="text-xs font-semibold text-foreground">Issue diisi dari Cek {lot.check_number - 1}. Periksa lagi.</p>
              )}
              <CountColumnsField form={form} reading={reading} unit={lot.unit} receivedQty={lot.received_qty} />
            </>
          )}
          {choosing && (
            <LotOutcomeField form={form} name="outcome" title="Kelanjutan lot"
              options={checkOutcomes(lot.rechecks_left, releasable, { fullInspection: reading.offersFullCount ? "Hitung 100%" : undefined })}
              fullInspection={{ chosen: values.full_inspection === true, onChange: (chosen) => form.setValue("full_inspection", chosen) }}
              hint={`${outcomeHint}${releasable ? "" : " Hasil hitung sama dengan hasil Hold, jadi Release hanya bisa dipilih Kepala QC."}`} />
          )}
          {/* Only a Release asks for these reasons. */}
          {!following && canRelease && reading.needsReleaseReason && (
            <TextareaForm name="release_reason" control={form.control} label="Alasan release" required maxLength={500}
              className="min-h-16 max-sm:text-base" error={errors.release_reason} />
          )}
          {reading.needsSurplusReason && (
            <TextareaForm name="over_receipt_reason" control={form.control} label="Alasan jumlah melebihi sisa PO" required maxLength={500}
              className="min-h-16 max-sm:text-base" error={errors.over_receipt_reason} />
          )}
          {children?.(form)}
        </div>
      </LotDialogFrame>
      <CountConfirmDialog confirmation={asksSameLot ? confirmation : null} unit={lot.unit} onCancel={() => setConfirmation(null)} onClosed={() => setQuestionHeld(false)}
        onConfirm={() => {
          if (!confirmation) return;
          setConfirmation(null);
          void send({ ...confirmation.request, body: confirmedCount(confirmation.request.body) });
        }} />
      {holdDialog && <LotBaDialogs dialog={holdDialog} hold={hold && source && baCountHoldOf(source, hold)} onClose={() => setHoldDialog(null)} />}
      <LotDiscardDialog {...guard.discard} />
      <LotDiscardDialog {...guard.leave} />
      <LotDiscardDialog open={droppingResult} onOpenChange={setDroppingResult} uncertain={false} onConfirm={decideWithoutResult} />
    </>
  );
}

/** DS-M07: the unknown result of a count, in the dialog and on the page. */
export function CountStatusNotice({ canResend, busy, reload }: { canResend: boolean; busy: boolean; reload: () => Promise<boolean> }) {
  return <MutationOutcomeNotice title="Status penyimpanan belum pasti"
    description={canResend ? "Kirim ulang hitungan yang sama untuk memastikan statusnya." : undefined}
    actionLabel={canResend ? "Periksa Data" : "Periksa Akses"} onAction={() => void reload()} disabled={busy} />;
}

/** The count is stored, but the page still shows the data from before it. */
export function CountSavedNotice({ reload, busy = false }: { reload: () => Promise<boolean>; busy?: boolean }) {
  return <MutationOutcomeNotice title="Hitungan tersimpan. Data terbaru gagal dimuat." actionLabel="Muat Ulang" onAction={() => void reload()} disabled={busy} />;
}
