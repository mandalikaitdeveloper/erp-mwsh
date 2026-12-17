import { useEffect, useRef, useState, type ReactNode } from "react";
import { useForm, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ClipboardCheck, OctagonAlert } from "lucide-react";
import { z } from "zod";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import type { QCCountItemInputDTO } from "@erp/shared/qc/incoming/incoming-count.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { isAboveTolerance } from "@erp/shared/qc/incoming/count-calculation";
import { showQCApiError } from "../../qc-form";
import { QCFormError } from "../../components/qc-ui";
import { qty } from "../../qc-format";
import { useQCDraft } from "../../use.qc-draft";
import { countFormPath, countFormSchema, CountFormFieldsSchema, growWeights, readCountForm, type CountFormValues } from "../incoming-count-form.schema";
import { countBreakdown, countResultText, openedBoxFormula, type CountLot } from "../incoming-count-forms";
import { activeBaFiles, baCountHoldOf } from "../incoming-decision-forms";
import { terminalIncomingError } from "../incoming-errors";
import type { AfterCount, CountCommand, CountRecovery } from "../use.incoming-count";
import { useLotDialogGuard } from "../use.lot-dialog-guard";
import { useActionLotPrint } from "../use.lot-print";
import { renderCountPrint } from "../prints/count-report-print";
import { useBaUpload } from "./ba-upload-provider";
import { CountBoxLines, COUNT_FIELD_CLASS } from "./count-box-lines";
import { CountBreakdown } from "./count-breakdown";
import { CountConfirmDialog, type CountConfirmation } from "./count-confirm-dialog";
import { CountFindings } from "./count-findings";
import { CountWeights } from "./count-weights";
import { LotBaDialogs, LotBaSection, type HoldDialog } from "./lot-ba-section";
import { LotDraftNotice } from "./lot-draft-notice";
import { checkOutcomes, LotOutcomeField } from "./lot-outcome-field";
import { LotDialogFrame, LotSaveActions } from "./lot-dialog-frame";
import { LotDiscardDialog } from "./lot-discard-dialog";
import { LotSpkButton } from "./lot-spk-button";

const OUTCOME_HINT: Record<CountFormValues["outcome"], string> = {
  "": "Jumlah tidak sesuai. Pilih kelanjutan lot ini.",
  RECHECK: "Hitungan ini tersimpan di riwayat, stok tidak berubah, lalu lot dihitung lagi.",
  RELEASED: "Jumlah good diterima dan Laporan Kuantitas mencatat barang yang kurang.",
  HOLD: "Lot ditahan dengan Berita Acara. Lot dilanjutkan sesudah BA bertanda tangan diunggah.",
};
/** A read of the draft gives null for entries of an older form (FT03). */
const parseDraft = (value: unknown): CountFormValues | null => CountFormFieldsSchema.safeParse(value).data ?? null;

/** Another save came first: the entries stay, and the Incoming loads again. */
const DATA_CHANGED_CODES = new Set(["STALE_VERSION", "QC_LOT_ALREADY_COUNTED"]);
const ConfirmationSchema = z.object({ details: z.object({ received_qty: z.number(), counted_qty: z.number() }) });

type CountLotDialogProps = {
  incoming: ResponseQCIncomingDTO;
  title: string;
  description: string;
  saveLabel: string;
  /** The lots of the select, and the shown one. */
  lots: readonly CountLot[];
  lot: CountLot;
  onLotChange: (slug: string) => void;
  /** The lot that follows: with one, the dialog offers "Simpan & Lanjut". */
  next?: CountLot | undefined;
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
export function CountLotDialog({ incoming, title, description, saveLabel, lots, lot, onLotChange, next, startOf, bodyOf, recovery, reload, onSaved, onClose,
  waiting = false, keepsDraft = false, notice, children }: CountLotDialogProps) {
  const { command, saved } = recovery;
  const busy = command.isSaving;
  const uncertain = command.attempt?.replay ?? false;
  const [surplusReasonRequired, setSurplusReasonRequired] = useState(false);
  const [confirmation, setConfirmation] = useState<CountConfirmation | null>(null);
  const after = useRef<AfterCount>(command.attempt?.payload.after ?? "close");
  const top = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const facts = { ...lot, surplus_reason_required: surplusReasonRequired };
  const form = useForm<CountFormValues>({ defaultValues: startOf(lot), resolver: zodResolver(countFormSchema(facts)), shouldFocusError: false });
  const { errors, isDirty } = form.formState;
  const values = form.watch();
  const reading = readCountForm(values, facts);
  const draft = useQCDraft<CountFormValues>({
    form: "count", lot: keepsDraft ? lot.slug : null, values, dirty: isDirty, paused: uncertain || waiting, parse: parseDraft,
    onRestore: (entries) => form.reset(entries, { keepDefaultValues: true }),
  });
  const guard = useLotDialogGuard({ dirty: isDirty && !waiting && !draft.kept, uncertain, busy, onClose });
  const upload = useBaUpload();
  const { print, isPending: printing } = useActionLotPrint();
  const [holdDialog, setHoldDialog] = useState<HoldDialog | null>(null);

  // A dialog that opens on a kept attempt shows what was sent.
  const [kept] = useState(() => command.attempt?.payload.values);
  useEffect(() => {
    if (kept) form.reset(kept, { keepDefaultValues: true });
  }, [kept, form]);

  const startLot = (started: CountLot) => {
    form.reset(startOf(started));
    setSurplusReasonRequired(false);
  };
  // The error text needs one render before its field can be found. The first error in reading order gets the focus (DS-O04).
  const focusFirstError = () => {
    setTimeout(() => {
      const field = body.current?.querySelector<HTMLElement>("[aria-invalid=true]");
      if (field) field.focus();
      else top.current?.scrollIntoView({ block: "nearest" });
    }, 0);
  };
  const finish = (version: number) => {
    draft.clear();
    if (after.current !== "close") startLot(after.current === "next" && next ? next : lot);
    onSaved(after.current, version);
  };
  // "Jumlah Box Dibuka" can fill itself, so the weight fields follow the shown number (BR16).
  useEffect(() => {
    if (!reading.weighed) return;
    const weights = form.getValues("weights");
    const grown = growWeights(weights, reading.openedText);
    if (grown !== weights) form.setValue("weights", grown);
  }, [reading.weighed, reading.openedText, form]);

  // A confirmed refusal unlocks the form. Its error shows once, then the page lets the attempt go.
  const refusal = command.firstSendFailure ?? command.postReplayRejection;
  useEffect(() => {
    if (!refusal || !command.acknowledge(refusal.key)) return;
    const { error } = refusal;
    if (terminalIncomingError(error)) {
      onClose();
      void reload();
      return;
    }
    const asked = apiErrorCode(error) === "QC_COUNT_CONFIRMATION_REQUIRED" && error instanceof ApiClientError ? ConfirmationSchema.safeParse(error.body) : null;
    if (asked?.success) {
      setConfirmation(asked.data.details);
      return;
    }
    if (DATA_CHANGED_CODES.has(apiErrorCode(error) ?? "")) {
      form.setError("root", { type: "server", message: "Data Incoming berubah. Periksa lagi isian Anda." });
    } else {
      // Other conflicts name their own cause, for example a stock opname of the warehouse.
      showQCApiError(error, form.setError, countFormPath);
      if (form.getFieldState("over_receipt_reason").error) setSurplusReasonRequired(true);
    }
    if (error instanceof ApiClientError && error.status === 409) void reload();
    focusFirstError();
  });

  const send = async (entered: CountFormValues, confirmed: boolean) => {
    const { item, summary } = readCountForm(entered, facts, confirmed);
    if (!item || !summary) return;
    const released = item.outcome === undefined || item.outcome === "RELEASED";
    // A Cek ulang and a Hold move no stock, so they need no confirmation and stay on this lot.
    if (!released) after.current = "stay";
    if (released && !confirmed && isAboveTolerance(summary.counted_qty, lot.received_qty)) {
      setConfirmation({ received_qty: lot.received_qty, counted_qty: summary.counted_qty });
      return;
    }
    try {
      const result = await command.submit({ lot: { slug: lot.slug, lot_code: lot.lot_code }, values: entered, after: after.current, body: bodyOf(item, entered) });
      if (result.sent) finish(result.response.version);
    } catch {
      // The outcome layer keeps the answer: the effect above shows a refusal, and the notice shows an unknown result.
    }
  };
  const save = (then: AfterCount) => form.handleSubmit((entered) => {
    after.current = then;
    return send(entered, false);
  }, focusFirstError);
  const resend = () => {
    command.resend().then((result) => { if (result.sent) finish(result.response.version); }).catch(() => undefined);
  };

  const { summary } = reading;
  const hold = lot.hold;
  const source = (incoming.items ?? []).flatMap((item) => item.lots.map((entry) => ({ incoming, item, lot: entry }))).find((entry) => entry.lot.slug === lot.slug);
  const baHold = hold && source && baCountHoldOf(source, hold);
  // The next count of a held lot needs its signed BA (final-decision BR7).
  const needsBa = baHold !== undefined && baHold.file_count === 0;
  const stays = reading.asksOutcome && (values.outcome === "RECHECK" || values.outcome === "HOLD");
  const total = reading.lines?.reduce((sum, line) => sum + line.box_count, 0) ?? 0;
  return (
    <>
      <LotDialogFrame
        icon={ClipboardCheck} title={title} description={description} lots={lots} lot={lot.slug}
        onLotChange={(slug) => guard.requestLot(() => { startLot(lots.find((entry) => entry.slug === slug) ?? lot); onLotChange(slug); })}
        fact={<>Cek ke-{lot.check_number} · Jumlah diterima <strong>{qty(lot.received_qty, lot.unit)}</strong></>}
        tools={<LotSpkButton incoming={incoming} lotSlug={lot.slug} />}
        onClose={guard.requestClose} methods={form} onSubmit={save(next && !stays ? "next" : "close")} locked={busy || uncertain} loading={waiting}
        notice={<div ref={top} className="flex flex-col gap-3 empty:hidden">
          {uncertain && <CountStatusNotice canResend={command.canResend} busy={busy} reload={reload} />}
          {waiting && saved === "failed" && <CountSavedNotice reload={reload} />}
          {notice}
          {draft.restored && !waiting && <LotDraftNotice onRestart={() => { draft.clear(); startLot(lot); }} />}
          <QCFormError message={errors.root?.message} />
        </div>}
        summary={waiting || needsBa ? null : summary ? countResultText(lot.received_qty, summary.counted_qty, lot.unit) : "Good — · Reject —"}
        actions={needsBa && !uncertain ? <Button type="button" variant="outline" size="sm" onClick={guard.requestClose}>Tutup</Button>
          : <LotSaveActions saveLabel={saveLabel} onSaveStay={next && !stays ? () => void save("close")() : undefined} busy={busy} waiting={waiting || upload.uncertain}
            uncertain={uncertain} canResend={command.canResend} onResend={resend} onClose={guard.requestClose} kept={draft.kept} />}
      >
        <div ref={body} className="flex min-w-0 flex-col gap-5">
          {hold && source && baHold && (
            <>
              <Alert variant="destructive" role="status" className="rounded-md border-destructive/25 bg-destructive/10">
                <OctagonAlert aria-hidden />
                <AlertTitle>Kuantitas lot ditahan.</AlertTitle>
                <AlertDescription>
                  <p>{countResultText(hold.expected_qty, hold.actual_qty, lot.unit)}{hold.note && ` · ${hold.note}`}</p>
                  {!needsBa && <p>Hitung lagi lot ini. Hasilnya langsung di-release.</p>}
                </AlertDescription>
              </Alert>
              <LotBaSection hold={baHold} files={activeBaFiles(hold)} onOpen={setHoldDialog} printing={printing}
                onPrint={() => void print(() => renderCountPrint({ ...source, count: hold }))} />
            </>
          )}
          {!needsBa && (
            <>
              <CountBoxLines form={form} reading={reading} unit={lot.unit} packingLines={lot.packing_lines} />
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1 sm:max-w-xs">
                  <InputForm name="opened_box_count" shownValue={reading.openedText} control={form.control} label="Jumlah Box Dibuka" inputMode="numeric" autoComplete="off" required
                    aria-describedby="opened_box_count-hint" className={COUNT_FIELD_CLASS} error={errors.opened_box_count}
                    onChange={() => form.setValue("opened_touched", true)} />
                  <p id="opened_box_count-hint" className="text-xs text-muted-foreground">
                    {reading.minimum === null ? "Terisi otomatis dari jumlah box fisik: √box + 1." : openedBoxFormula(total, reading.minimum)}
                  </p>
                </div>
                {(reading.needsOpenedReason || errors.opened_box_reason) && (
                  <TextareaForm name="opened_box_reason" control={form.control} label="Alasan box dibuka kurang dari minimal" required maxLength={500}
                    className="min-h-16 max-sm:text-base" error={errors.opened_box_reason} />
                )}
              </div>
              {reading.weighed ? <CountWeights form={form} reading={reading} unit={lot.unit} /> : <CountFindings form={form} reading={reading} unit={lot.unit} />}
              {summary && <CountBreakdown rows={countBreakdown(summary.lines)} unit={lot.unit} />}
              {reading.needsSurplusReason && (
                <TextareaForm name="over_receipt_reason" control={form.control} label="Alasan jumlah melebihi sisa PO" required maxLength={500}
                  className="min-h-16 max-sm:text-base" error={errors.over_receipt_reason} />
              )}
              {reading.asksOutcome && <LotOutcomeField form={form} name="outcome" title="Kelanjutan lot" options={checkOutcomes(lot.rechecks_left)} hint={OUTCOME_HINT[values.outcome]} />}
              {children?.(form)}
            </>
          )}
        </div>
      </LotDialogFrame>
      <CountConfirmDialog confirmation={confirmation} unit={lot.unit} onCancel={() => setConfirmation(null)}
        onConfirm={() => {
          setConfirmation(null);
          void send(form.getValues(), true);
        }} />
      {holdDialog && <LotBaDialogs dialog={holdDialog} hold={baHold} onClose={() => setHoldDialog(null)} />}
      <LotDiscardDialog {...guard.discard} />
      <LotDiscardDialog {...guard.leave} />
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
