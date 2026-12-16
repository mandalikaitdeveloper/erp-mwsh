import { useEffect, useRef, useState, type ReactNode } from "react";
import { useForm, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ClipboardCheck } from "lucide-react";
import { z } from "zod";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { formatQuantity, formatSignedQuantity } from "@/lib/utils";
import type { QCCountItemInputDTO } from "@erp/shared/qc/incoming/incoming-count.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { isAboveTolerance } from "@erp/shared/qc/incoming/count-calculation";
import { showQCApiError } from "../../qc-form";
import { QCFormError } from "../../components/qc-ui";
import { qty } from "../../qc-format";
import { blankCountValues, countFormPath, countFormSchema, growWeights, readCountForm, type CountFormValues } from "../incoming-count-form.schema";
import { countBreakdown, type CountLot } from "../incoming-count-forms";
import { terminalIncomingError } from "../incoming-errors";
import type { AfterCount, CountCommand, CountRecovery } from "../use.incoming-count";
import { useLotDialogGuard } from "../use.lot-dialog-guard";
import { CountBoxLines, COUNT_FIELD_CLASS } from "./count-box-lines";
import { CountBreakdown } from "./count-breakdown";
import { CountConfirmDialog, type CountConfirmation } from "./count-confirm-dialog";
import { CountFindings } from "./count-findings";
import { CountWeights } from "./count-weights";
import { LotDialogFrame, LotSaveActions } from "./lot-dialog-frame";
import { LotDiscardDialog } from "./lot-discard-dialog";
import { LotSpkButton } from "./lot-spk-button";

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
  /** Another lot follows: the dialog offers "Simpan & Lanjut". */
  hasNext: boolean;
  start: CountFormValues;
  bodyOf: (item: QCCountItemInputDTO, values: CountFormValues) => CountCommand["body"];
  recovery: CountRecovery;
  reload: () => Promise<boolean>;
  onSaved: (after: AfterCount) => void;
  onClose: () => void;
  /** The fresh Incoming of the next lot loads. */
  waiting?: boolean;
  notice?: ReactNode;
  children?: (form: UseFormReturn<CountFormValues>) => ReactNode;
};

/**
 * The form of Hitung Kuantitas and Koreksi Hitung: the boxes of one lot (ui.md). The page owns the attempt, so an unknown
 * result outlives this dialog; a reopened dialog shows the entries of that attempt, read-only (DS-M07, L472).
 */
export function CountLotDialog({ incoming, title, description, saveLabel, lots, lot, onLotChange, hasNext, start, bodyOf, recovery, reload, onSaved, onClose,
  waiting = false, notice, children }: CountLotDialogProps) {
  const { command, saved } = recovery;
  const busy = command.isSaving;
  const uncertain = command.attempt?.replay ?? false;
  const [surplusReasonRequired, setSurplusReasonRequired] = useState(false);
  const [confirmation, setConfirmation] = useState<CountConfirmation | null>(null);
  const after = useRef<AfterCount>(command.attempt?.payload.after ?? "close");
  const top = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const facts = { ...lot, surplus_reason_required: surplusReasonRequired };
  const form = useForm<CountFormValues>({ defaultValues: start, resolver: zodResolver(countFormSchema(facts)), shouldFocusError: false });
  const { errors, isDirty } = form.formState;
  const values = form.watch();
  const reading = readCountForm(values, facts);
  const guard = useLotDialogGuard({ dirty: isDirty && !waiting, uncertain, busy, onClose });

  // A dialog that opens on a kept attempt shows what was sent.
  const [kept] = useState(() => command.attempt?.payload.values);
  useEffect(() => {
    if (kept) form.reset(kept, { keepDefaultValues: true });
  }, [kept, form]);

  const startLot = () => {
    form.reset(blankCountValues());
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
  const finish = () => {
    if (after.current === "next") startLot();
    onSaved(after.current);
  };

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
    if (!confirmed && isAboveTolerance(summary.counted_qty, lot.received_qty)) {
      setConfirmation({ received_qty: lot.received_qty, counted_qty: summary.counted_qty });
      return;
    }
    try {
      const result = await command.submit({ lot: { slug: lot.slug, lot_code: lot.lot_code }, values: entered, after: after.current, body: bodyOf(item, entered) });
      if (result.sent) finish();
    } catch {
      // The outcome layer keeps the answer: the effect above shows a refusal, and the notice shows an unknown result.
    }
  };
  const save = (next: AfterCount) => form.handleSubmit((entered) => {
    after.current = next;
    return send(entered, false);
  }, focusFirstError);
  const resend = () => {
    command.resend().then((result) => { if (result.sent) finish(); }).catch(() => undefined);
  };

  const { summary } = reading;
  const total = reading.lines?.reduce((sum, line) => sum + line.box_count, 0) ?? 0;
  return (
    <>
      <LotDialogFrame
        icon={ClipboardCheck} title={title} description={description} lots={lots} lot={lot.slug}
        onLotChange={(slug) => guard.requestLot(() => { startLot(); onLotChange(slug); })}
        fact={<>Jumlah diterima <strong>{qty(lot.received_qty, lot.unit)}</strong></>}
        tools={<LotSpkButton incoming={incoming} lotSlug={lot.slug} />}
        onClose={guard.requestClose} methods={form} onSubmit={save(hasNext ? "next" : "close")} locked={busy || uncertain} loading={waiting}
        notice={<div ref={top} className="flex flex-col gap-3 empty:hidden">
          {uncertain && <CountStatusNotice canResend={command.canResend} busy={busy} reload={reload} />}
          {waiting && saved === "failed" && <CountSavedNotice reload={reload} />}
          {notice}
          <QCFormError message={errors.root?.message} />
        </div>}
        summary={waiting ? null : <>Hasil hitung {qty(summary?.counted_qty, summary ? lot.unit : null)} · Selisih {summary ? formatSignedQuantity(summary.difference_qty, lot.unit) : "—"}</>}
        actions={<LotSaveActions saveLabel={saveLabel} onSaveStay={hasNext ? () => void save("close")() : undefined} busy={busy} waiting={waiting}
          uncertain={uncertain} canResend={command.canResend} onResend={resend} onClose={guard.requestClose} />}
      >
        <div ref={body} className="flex min-w-0 flex-col gap-5">
          <CountBoxLines form={form} reading={reading} unit={lot.unit} />
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1 sm:max-w-xs">
              <InputForm name="opened_box_count" control={form.control} label="Jumlah Box Dibuka" inputMode="numeric" autoComplete="off" required
                aria-describedby="opened_box_count-hint" className={COUNT_FIELD_CLASS} error={errors.opened_box_count}
                onChange={(event) => { if (reading.weighed) form.setValue("weights", growWeights(form.getValues("weights"), event.target.value)); }} />
              <p id="opened_box_count-hint" className="text-xs text-muted-foreground">
                {reading.minimum === null ? "Isi jumlah box fisik untuk melihat jumlah minimal." : `Minimal ${formatQuantity(reading.minimum)} dari ${formatQuantity(total)} box`}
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
          {children?.(form)}
        </div>
      </LotDialogFrame>
      <CountConfirmDialog confirmation={confirmation} unit={lot.unit} onCancel={() => setConfirmation(null)}
        onConfirm={() => {
          setConfirmation(null);
          void send(form.getValues(), true);
        }} />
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
