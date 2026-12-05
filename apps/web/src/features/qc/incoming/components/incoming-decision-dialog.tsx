import { useEffect, useRef, useState } from "react";
import { useForm, type FieldPath } from "react-hook-form";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { InputForm } from "@/components/ui/form/input";
import {
  RequestQCIncomingSchema,
  validateQCIncomingRequest,
  type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { apiErrorCode } from "@/lib/api";
import { samplingPlanReason } from "../../components/qc-labels";
import { samplingLimits } from "./incoming-sampling-plan";
import { decisionReloadMessage, decisionUncertainMessage, isDecisionPlanFieldError } from "../incoming-errors";
import { cn, formatNumber } from "@/lib/utils";
import type { useIncomingDecide } from "../use.incoming";
import { buildDecisionItems, decisionGoodAfterReject, holdAfterDecision, updateDecisionReject, type DecisionRow } from "../incoming-forms";
import { applyQCIssues, showQCApiError } from "../../qc-form";
import { useQCDialogSession } from "../../use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError, qty } from "../../components/qc-ui";

type Values = { rows: DecisionRow[] };
type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type LotRow = { item: Item; lot: Item["lots"][number] };

const DecisionCheckSchema = RequestQCIncomingSchema
  .pick({ decision_items: true })
  .required({ decision_items: true })
  .superRefine(validateQCIncomingRequest);

const ROW_FIELDS = ["good_qty", "reject_qty", "reason", "notes"] as const;
const isRowField = (value: string | undefined): value is (typeof ROW_FIELDS)[number] => ROW_FIELDS.some((field) => field === value);

const pathMapper = (wireRows: readonly number[]) => (path: string): FieldPath<Values> | null => {
  const match = /^decision_items\.(\d+)(?:\.(\w+))?$/.exec(path);
  const row = match ? wireRows[Number(match[1])] : undefined;
  if (!match || row === undefined) return null;
  // "GOOD + REJECT must be positive" is reported on the item; show it under GOOD.
  const field = match[2] ?? "good_qty";
  return isRowField(field) ? `rows.${row}.${field}` : null;
};

// Only counted lots with HOLD can get a decision; sampling does not release the rest of the lot.
const decidableLots = (incoming: ResponseQCIncomingDTO): LotRow[] =>
  (incoming.items ?? []).flatMap((item) => item.lots.filter((lot) => lot.hold_qty > 0 && lot.counted_at !== null).map((lot) => ({ item, lot })));

const blankRow = ({ lot }: LotRow): DecisionRow => ({
  lot_slug: lot.slug, expected_lot_version: lot.version, sampling_plan_key: lot.sampling_plan?.plan_key,
  include: false, good_touched: false, good_qty: lot.hold_qty, reject_qty: 0, reason: "", notes: "",
});

export type DecisionRecovery = {
  command: ReturnType<typeof useIncomingDecide>;
  planChanged: boolean;
  reloadReady: boolean;
  onPlanChanged: () => void;
  onAccept: () => void;
  reload: () => Promise<boolean>;
};

export function DecisionStatusNotice({ canResend, busy, reload }: { canResend: boolean; busy: boolean; reload: () => Promise<boolean> }) {
  return <MutationOutcomeNotice title={decisionUncertainMessage}
    description={canResend ? "Kirim ulang keputusan yang sama untuk memastikan statusnya." : undefined}
    actionLabel={canResend ? "Periksa Data" : "Periksa Akses"} onAction={() => void reload()} disabled={busy} />;
}

export function IncomingDecisionDialog({ open, onOpenChange, incoming, command, planChanged, reloadReady,
  onPlanChanged, onAccept, reload }: DecisionRecovery & {
  open: boolean; onOpenChange: (open: boolean) => void; incoming: ResponseQCIncomingDTO;
}) {
  const [lots, setLots] = useState(() => decidableLots(incoming));
  const [changed, setChanged] = useState<Set<string>>(new Set());
  const [confirmClose, setConfirmClose] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const wasOpen = useRef(false);
  const alert = useRef<HTMLDivElement>(null);
  const live = decidableLots(incoming);
  const confirmed = new Map(lots.map(({ lot }) => [lot.slug, lot.sampling_plan?.plan_key]));
  const differs = ({ lot }: LotRow) => !confirmed.has(lot.slug) || confirmed.get(lot.slug) !== lot.sampling_plan?.plan_key;
  const uncertain = Boolean(command.attempt?.replay);
  const plansDiffer = live.length !== lots.length || live.some(differs);
  const warning = !uncertain && (planChanged || needsReview || plansDiffer);
  const form = useForm<Values>({ defaultValues: { rows: lots.map(blankRow) } });
  const startRequest = useQCDialogSession(open);
  const { errors, isSubmitting } = form.formState;
  const watched = form.watch("rows");
  const busy = isSubmitting || command.isSaving;

  useEffect(() => {
    const opening = open && !wasOpen.current;
    wasOpen.current = open;
    if (!open) {
      setConfirmClose(false);
      return;
    }
    if (opening && !command.attempt && !planChanged) {
      command.discard();
      const initial = decidableLots(incoming);
      setLots(initial);
      setChanged(new Set());
      setNeedsReview(false);
      form.reset({ rows: initial.map(blankRow) });
    } else if (!uncertain && plansDiffer) {
      setNeedsReview(true);
    }
  }, [open, form, incoming, command.attempt, command.discard, planChanged, plansDiffer, uncertain]);

  function acceptPlans() {
    if (!command.discard()) return;
    const previous = new Map(form.getValues("rows").map(row => [row.lot_slug, row]));
    setChanged(new Set(live.filter(differs).map(({ lot }) => lot.slug)));
    setLots(live);
    setNeedsReview(false);
    form.reset({ rows: live.map(entry => {
      const row = previous.get(entry.lot.slug);
      const fresh = blankRow(entry);
      if (!row) return fresh;
      return { ...row, expected_lot_version: fresh.expected_lot_version, sampling_plan_key: fresh.sampling_plan_key,
        good_qty: row.good_touched ? row.good_qty : decisionGoodAfterReject(entry.lot.hold_qty, row.reject_qty) };
    }) });
    onAccept();
  }

  const refusal = command.firstSendFailure ?? command.postReplayRejection;
  useEffect(() => {
    if (!open || !refusal || !command.acknowledge(refusal.key)) return;
    const { error } = refusal;
    if (apiErrorCode(error) === "SAMPLING_PLAN_CHANGED") {
      onPlanChanged();
    } else if (isDecisionPlanFieldError(error)) {
      form.setError("root", { type: "server", message: decisionReloadMessage });
    } else {
      const indexes = refusal.attempt.payload.decision_items.map(item => form.getValues("rows").findIndex(row => row.lot_slug === item.lot_slug));
      showQCApiError(error, form.setError, pathMapper(indexes));
      if (error.status === 409) void reload();
    }
  }, [open, refusal, command.acknowledge, onPlanChanged, form, reload]);

  const submit = form.handleSubmit(async values => {
    if (warning) { alert.current?.focus(); return; }
    if (uncertain || busy) return;
    const versions = new Map(live.map(({ lot }) => [lot.slug, lot.version]));
    const { items, wireRows } = buildDecisionItems(values.rows.map(row => ({
      ...row, expected_lot_version: versions.get(row.lot_slug) ?? row.expected_lot_version,
    })));
    if (items.some(item => !item.sampling_plan_key)) {
      form.setError("root", { type: "validate", message: decisionReloadMessage });
      return;
    }
    if (items.length === 0) {
      form.setError("root", { type: "validate", message: "Centang minimal satu lot yang diputuskan" });
      return;
    }
    form.clearErrors("root");
    const mapPath = pathMapper(wireRows);
    const checked = DecisionCheckSchema.safeParse({ decision_items: items });
    if (!checked.success) {
      applyQCIssues(checked.error.issues, form.setError, mapPath);
      return;
    }
    const isCurrent = startRequest();
    const result = await command.submit({ decision_items: items, expected_version: incoming.version }).catch(() => null);
    if (result?.sent && isCurrent()) onOpenChange(false);
  });

  function close() {
    if (busy) return;
    if (uncertain) setConfirmClose(true);
    else onOpenChange(false);
  }
  async function resend() {
    const isCurrent = startRequest();
    const result = await command.resend().catch(() => null);
    if (result?.sent && isCurrent()) onOpenChange(false);
  }

  if (!open) return null;
  return (
    <><Dialog open={open} onOpenChange={next => { if (!next) close(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <QCDialogHeader
          icon={ShieldCheck}
          title="Keputusan Kualitas"
          description="Centang lot yang sudah diperiksa. GOOD mengikuti sisa HOLD dikurangi REJECT."
        />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
          {uncertain && <DecisionStatusNotice canResend={command.canResend} busy={busy} reload={reload} />}
          {warning && <Alert variant="warning" tabIndex={-1} ref={alert}>
            <AlertDescription>Lot atau rencana sampling berubah sejak dialog dibuka. Periksa data terbaru sebelum menyimpan.
              <Button type="button" size="sm" variant="outline" onClick={reloadReady ? acceptPlans : () => void reload()}>
                {reloadReady ? "Tampilkan Rencana Terbaru" : "Muat Ulang"}
              </Button>
            </AlertDescription>
          </Alert>}
          {lots.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada lot terhitung dengan saldo HOLD.</p>}
          {lots.map(({ item, lot }) => {
            // Rows keep their lot slug; a reload after 409 can change the lot list.
            const index = watched.findIndex((entry) => entry.lot_slug === lot.slug);
            const row = watched[index];
            if (!row) return null;
            const plan = lot.sampling_plan;
            const left = row.include ? holdAfterDecision(lot.hold_qty, row.good_qty, row.reject_qty) : lot.hold_qty;
            return (
              <fieldset disabled={uncertain || busy} key={lot.slug} className="flex flex-col gap-2 rounded-md border border-border p-3">
                <legend className="px-1 text-sm font-bold text-foreground">
                  {item.rm.name} · <span className="font-mono">{lot.lot_code}</span>
                </legend>
                <p className="text-xs text-muted-foreground">
                  HOLD {qty(lot.hold_qty, item.rm.uom)} · Sisa HOLD sesudah keputusan{" "}
                  <span className={cn("font-mono font-bold tabular-nums", left < 0 ? "text-destructive" : "text-foreground")}>{qty(left, item.rm.uom)}</span>
                </p>
                {plan && <p className="text-sm">{plan.state === "APPLICABLE"
                  ? `HOLD ${qty(lot.hold_qty, item.rm.uom)} · Sampel ${formatNumber(plan.sample_size)} pcs · ${samplingLimits(plan)}`
                  : `Rencana sampling tidak berlaku: ${samplingPlanReason(plan)}`}</p>}
                {changed.has(lot.slug) && <p className="text-xs font-semibold">Rencana berubah</p>}
                <CheckboxForm name={`rows.${index}.include`} control={form.control} label="Putuskan lot ini" />
                {row.include && (
                  <div className="grid grid-cols-1 gap-2">
                    <InputForm
                      name={`rows.${index}.good_qty`}
                      control={form.control}
                      type="number"
                      step="0.01"
                      min="0"
                      blankNumberValue={null}
                      label="GOOD"
                      onChange={() => form.setValue(`rows.${index}.good_touched`, true)}
                    />
                    <InputForm
                      name={`rows.${index}.reject_qty`}
                      control={form.control}
                      type="number"
                      step="0.01"
                      min="0"
                      blankNumberValue={null}
                      label="REJECT"
                      onChange={(event) => {
                        const reject = event.target.value === "" ? null : Number(event.target.value);
                        const currentRow = form.getValues(`rows.${index}`);
                        const next = updateDecisionReject({ ...currentRow, reject_qty: reject }, lot.hold_qty, reject);
                        if (!currentRow.good_touched) form.setValue(`rows.${index}.good_qty`, next.good_qty);
                      }}
                    />
                    {(row.reject_qty ?? 0) > 0 && (
                      <InputForm name={`rows.${index}.reason`} control={form.control} label="Alasan reject" maxLength={500} />
                    )}
                    <InputForm name={`rows.${index}.notes`} control={form.control} label="Catatan (opsional)" maxLength={2000} />
                  </div>
                )}
              </fieldset>
            );
          })}
          {errors.root?.message === decisionReloadMessage ? <MutationOutcomeNotice title={decisionReloadMessage} /> : <QCFormError message={errors.root?.message} />}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={close}>
              {uncertain ? "Tutup" : "Batal"}
            </Button>
            {uncertain ? command.canResend && <Button type="button" size="sm" disabled={busy} onClick={() => void resend()}>Kirim Ulang</Button>
              : <Button type="submit" variant="success" size="sm" disabled={busy || (!warning && lots.length === 0)}>
                {busy ? "Menyimpan..." : "Simpan"}
              </Button>}
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
    <ConfirmDialog open={open && confirmClose} onOpenChange={setConfirmClose} title="Tutup tanpa memastikan status?"
      description="Anda dapat membuka kembali keputusan ini untuk memeriksa statusnya."
      confirmLabel="Tutup" onConfirm={() => { setConfirmClose(false); onOpenChange(false); }} /></>
  );
}
