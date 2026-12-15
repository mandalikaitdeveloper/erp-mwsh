import { useEffect, useRef, useState } from "react";
import { useForm, type FieldPath } from "react-hook-form";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  RequestQCIncomingSchema,
  validateQCIncomingRequest,
  type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { apiErrorCode } from "@/lib/api";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { decisionReloadMessage, isDecisionPlanFieldError } from "../incoming-errors";
import { useIncomingSamplingPlans } from "../use.incoming";
import type { DecisionRecovery } from "../use.incoming-decision-recovery";
import {
  buildDecisionItems, decisionGoodAfterReject, decisionWholeIssues, type DecisionPlanChoice, type DecisionRow, type DecisionValues,
} from "../incoming-forms";
import {
  decisionDefaultStandard, decisionLotPlan, isSamplingVersionGone, sameVersionPlans, settleChoice, type VersionReads,
} from "../incoming-decision-plans";
import { useDecisionRefresh } from "../use.incoming-decision-refresh";
import { DecisionStandardField, LotStandardField } from "./incoming-decision-standard";
import { DecisionPlanAlert, DecisionStatusNotice } from "./incoming-decision-status";
// The detail page shows the same uncertain-outcome notice as the dialog.
export { DecisionStatusNotice };
import { DecisionLotFieldset } from "./incoming-decision-lot";
import { useStandardSearch } from "./incoming-sampling-standard-combobox";
import { applyQCIssues, showQCApiError } from "@/features/qc/qc-form";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError } from "@/features/qc/components/qc-ui";

type Values = DecisionValues;
type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type LotRow = { item: Item; lot: Item["lots"][number] };

const DecisionCheckSchema = RequestQCIncomingSchema
  .pick({ decision_items: true })
  .required({ decision_items: true })
  .superRefine(validateQCIncomingRequest);

const ROW_FIELDS = ["good_qty", "reject_qty", "reason", "notes"] as const;
const isRowField = (value: string | undefined): value is (typeof ROW_FIELDS)[number] => ROW_FIELDS.some((field) => field === value);

const pathMapper = (wireRows: readonly number[], rows: readonly DecisionRow[]) => (path: string): FieldPath<Values> | null => {
  const match = /^decision_items\.(\d+)(?:\.(\w+))?$/.exec(path);
  const row = match ? wireRows[Number(match[1])] : undefined;
  if (!match || row === undefined) return null;
  // "GOOD + REJECT must be positive" is reported on the item; show it under GOOD.
  const field = match[2] ?? "good_qty";
  // A version reason belongs to the lot's own choice, or else to the dialog choice (AC16).
  if (field === "sampling_reason" || field === "sampling_standard_slug") {
    return rows[row]?.standard == null ? "standard_reason" : `rows.${row}.standard_reason`;
  }
  return isRowField(field) ? `rows.${row}.${field}` : null;
};

// Only counted lots with HOLD can get a decision; sampling does not release the rest of the lot.
const decidableLots = (incoming: ResponseQCIncomingDTO): LotRow[] =>
  (incoming.items ?? []).flatMap((item) => item.lots.filter((lot) => lot.hold_qty > 0 && lot.counted_at !== null).map((lot) => ({ item, lot })));

const blankRow = ({ lot }: LotRow): DecisionRow => ({
  lot_slug: lot.slug, expected_lot_version: lot.version, sampling_plan_key: lot.sampling_plan?.plan_key,
  standard: null, standard_reason: "",
  include: false, good_touched: false, good_qty: lot.hold_qty, reject_qty: 0, reason: "", notes: "",
});
const blankValues = (lots: readonly LotRow[]): Values => ({ rows: lots.map(blankRow), standard: "", standard_reason: "" });
const defaultSlugOf = (lots: readonly LotRow[]) => decisionDefaultStandard(lots.map(({ lot }) => lot.sampling_plan))?.slug;
// A version choice in progress or failed: target "" is the dialog choice, else the lot slug.
type ChoiceRun = { target: string; standard: string };
// The version that a target shows: the dialog choice, or a lot's own choice over it.
const versionOf = (values: Values, target: string) =>
  target === "" ? values.standard : values.rows.find(row => row.lot_slug === target)?.standard ?? values.standard;
const versionsShown = (values: Values) => new Set([values.standard, ...values.rows.map(row => row.standard ?? values.standard)]);

export function IncomingDecisionDialog({ open, onOpenChange, incoming, command, planChanged, detailRead,
  onPlanChanged, onRefused, onAccept, reload }: DecisionRecovery & {
  open: boolean; onOpenChange: (open: boolean) => void; incoming: ResponseQCIncomingDTO;
}) {
  const { has } = usePermissions();
  // The combobox lists versions through qc:sampling-standard:read (ui.md → Elements).
  const canChoose = has(PERMISSIONS.qc.incomingSamplingChoose) && has(PERMISSIONS.qc.samplingStandardRead);
  const [lots, setLots] = useState(() => decidableLots(incoming));
  // The default of the confirmed snapshot. A choice read settles against it at its answer, not at its start (BR13).
  const confirmedDefault = useRef(defaultSlugOf(lots));
  // The confirmed plans of each chosen version, and the choice read in progress or failed (ui.md → plan refresh).
  const [reads, setReads] = useState<VersionReads>({});
  const [pending, setPending] = useState<ChoiceRun | null>(null);
  const [readFailed, setReadFailed] = useState<ChoiceRun | null>(null);
  const [lotPickers, setLotPickers] = useState<ReadonlySet<string>>(new Set());
  const [changed, setChanged] = useState<Set<string>>(new Set());
  const [confirmClose, setConfirmClose] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const wasOpen = useRef(false);
  const choiceRun = useRef(0);
  const alert = useRef<HTMLDivElement>(null);
  const live = decidableLots(incoming);
  const confirmed = new Map(lots.map(({ lot }) => [lot.slug, lot]));
  const form = useForm<Values>({ defaultValues: blankValues(lots) });
  const startRequest = useQCDialogSession(open);
  const { errors, isSubmitting } = form.formState;
  const watched = form.watch("rows");
  const dialogStandard = form.watch("standard");
  const choiceOf = (row: DecisionRow, standard = dialogStandard) => row.standard ?? standard;
  const shownRows = new Map(watched.map(row => [row.lot_slug, row]));
  // A lot on a chosen version compares the read of that version (versionDiffers), not the default plan (ui.md → comparison).
  const differs = ({ lot }: LotRow) => {
    const shown = confirmed.get(lot.slug);
    if (!shown || shown.version !== lot.version || shown.hold_qty !== lot.hold_qty) return true;
    const row = shownRows.get(lot.slug);
    const onChosen = row !== undefined && decisionLotPlan(shown.sampling_plan, choiceOf(row), reads, lot.slug).chosen;
    return onChosen ? shown.sampling_plan?.state !== lot.sampling_plan?.state
      : shown.sampling_plan?.plan_key !== lot.sampling_plan?.plan_key;
  };
  const defaultStandard = decisionDefaultStandard(lots.map(({ lot }) => lot.sampling_plan));
  const noStandard = lots.some(({ lot }) => lot.sampling_plan?.state === "NOT_APPLICABLE" && lot.sampling_plan.reason === "NO_ACTIVE_STANDARD");
  // One read per chosen version: each reload compares it with the confirmed plans (ui.md → comparison). A closed dialog
  // reads nothing (FD06); a resend uses the payload of the attempt slot.
  const inUse = [...new Set([dialogStandard, ...watched.map(row => row.standard ?? "")])].filter(standard => standard !== "");
  const versions = useIncomingSamplingPlans(incoming.slug, inUse, open && canChoose);
  // BR14: one state for the refresh cycle, the detail read, each chosen version read, and a choice read.
  const { state: refresh, refreshing, start: refreshPlans, reset: resetRefresh } =
    useDecisionRefresh({ open, detail: detailRead, reads: versions.reads, choosing: pending !== null });
  const versionRead = (standard: string) => versions.reads[inUse.indexOf(standard)];
  const versionGone = (standard: string) => isSamplingVersionGone(versionRead(standard)?.error);
  const versionDiffers = inUse.some(standard => {
    const latest = versionRead(standard)?.data;
    const shown = reads[standard];
    return versionGone(standard) || (latest !== undefined && shown !== undefined && !sameVersionPlans(shown, latest));
  });
  const search = useStandardSearch(open && canChoose && defaultStandard !== null);
  const uncertain = Boolean(command.attempt?.replay);
  const plansDiffer = live.length !== lots.length || live.some(differs) || versionDiffers;
  const warning = !uncertain && (planChanged || needsReview || plansDiffer);
  const busy = isSubmitting || command.isSaving;
  // "Simpan" waits until every read answered (ready), and for the version list of the active search (ui.md → States).
  const waiting = refresh !== "ready" || (canChoose && defaultStandard !== null && search.list.isError);

  useEffect(() => {
    const opening = open && !wasOpen.current;
    wasOpen.current = open;
    if (!open) {
      setConfirmClose(false);
      search.onSearchChange("");
      return;
    }
    if (opening && !command.attempt && !planChanged) {
      command.discard();
      const initial = decidableLots(incoming);
      setChanged(new Set());
      setLotPickers(new Set());
      resetRefresh();
      confirmSnapshot(initial, {}, blankValues(initial));
    } else if (!uncertain && plansDiffer) {
      setNeedsReview(true);
    }
  }, [open, form, incoming, command.attempt, command.discard, planChanged, plansDiffer, uncertain]);

  // The one apply point of a confirmed snapshot (BR13, BR14). It drops each choice read of the earlier snapshot, running
  // or failed, and takes the lots, the plans of their versions, and the settled values together.
  function confirmSnapshot(next: LotRow[], nextReads: VersionReads, values: Values) {
    choiceRun.current += 1;
    setPending(null);
    setReadFailed(null);
    confirmedDefault.current = defaultSlugOf(next);
    setLots(next);
    setReads(nextReads);
    setNeedsReview(false);
    form.reset(values);
  }

  // BR13: a reason belongs to the version it was written for, so another version starts with an empty reason. The choice
  // settles against the confirmed default at the answer: a lot keeps "" as its own default choice (BR12).
  function applyChoice({ target, standard: picked }: ChoiceRun) {
    const standard = settleChoice(picked, confirmedDefault.current);
    if (target === "") {
      if (form.getValues("standard") !== standard) form.setValue("standard_reason", "");
      form.setValue("standard", standard);
      form.clearErrors("standard_reason");
      return;
    }
    const index = form.getValues("rows").findIndex(row => row.lot_slug === target);
    if (index < 0) return;
    if (form.getValues(`rows.${index}.standard`) !== standard) form.setValue(`rows.${index}.standard_reason`, "");
    form.setValue(`rows.${index}.standard`, standard);
    form.clearErrors(`rows.${index}.standard_reason`);
  }

  // A change to another version reads its plans first, also when an earlier read is kept: the version can have left
  // PUBLISHED since (BR14). The new plans become the confirmed plans (ui.md → plan refresh). The default needs no read.
  async function choose(picked: ChoiceRun) {
    setReadFailed(null);
    const run = { ...picked, standard: settleChoice(picked.standard, confirmedDefault.current) };
    const { standard } = run;
    if (standard === "" || versionOf(form.getValues(), run.target) === standard) {
      applyChoice(run);
      return;
    }
    const current = ++choiceRun.current;
    setPending(run);
    try {
      // A running read of the same version answers this choice too; TanStack Query sends one request.
      const plans = await versions.read(standard);
      if (current !== choiceRun.current) return;
      // Lines that already show the version keep the plans they confirmed; a new read that differs shows the warning.
      const shown = versionsShown(form.getValues()).has(standard);
      setReads(previous => (shown && previous[standard] ? previous : { ...previous, [standard]: plans }));
      applyChoice(run);
    } catch {
      if (current === choiceRun.current) setReadFailed(run);
    } finally {
      if (current === choiceRun.current) setPending(null);
    }
  }

  function resetLotChoice(lotSlug: string, index: number) {
    form.setValue(`rows.${index}.standard`, null);
    form.setValue(`rows.${index}.standard_reason`, "");
    form.clearErrors(`rows.${index}.standard_reason`);
    setLotPickers(previous => new Set([...previous].filter(slug => slug !== lotSlug)));
    if (readFailed?.target === lotSlug) setReadFailed(null);
  }

  // Every reload from the dialog reads the detail and each chosen version together (BR14).
  const reloadPlans = () => refreshPlans(reload());

  function acceptPlans() {
    if (!command.discard()) return;
    const values = form.getValues();
    const previous = new Map(values.rows.map(row => [row.lot_slug, row]));
    // A chosen version that left PUBLISHED falls back to the default, and its lots lose their reason (AC18).
    const gone = new Set(inUse.filter(versionGone));
    const nextReads: Record<string, VersionReads[string]> = {};
    for (const standard of inUse) {
      const latest = versionRead(standard)?.data ?? reads[standard];
      if (!gone.has(standard) && latest) nextReads[standard] = latest;
    }
    // BR13: every choice settles against the new default; a choice that settles loses its reason.
    const nextDefault = defaultSlugOf(live);
    const dialogNext = settleChoice(values.standard, nextDefault, gone);
    const rows = live.map(entry => {
      const row = previous.get(entry.lot.slug);
      const fresh = blankRow(entry);
      if (!row) return fresh;
      // BR12: a lot's own choice that settles keeps the default as its own choice (""), so a later dialog choice does not
      // reach it; null stays "follows the dialog".
      const own = row.standard ?? null;
      const settled = own === null ? null : settleChoice(own, nextDefault, gone);
      return { ...row, expected_lot_version: fresh.expected_lot_version, sampling_plan_key: fresh.sampling_plan_key,
        standard: settled, standard_reason: settled === own ? row.standard_reason ?? "" : "",
        good_qty: row.good_touched ? row.good_qty : decisionGoodAfterReject(entry.lot.hold_qty, row.reject_qty) };
    });
    const shownKey = (lot: LotRow["lot"] | undefined, row: DecisionRow | undefined, standard: string, plans: VersionReads) =>
      lot && row ? decisionLotPlan(lot.sampling_plan, choiceOf(row, standard), plans, lot.slug).plan?.plan_key : undefined;
    setChanged(new Set(live.filter((entry, index) => {
      const before = previous.get(entry.lot.slug);
      const fellBack = before !== undefined && gone.has(choiceOf(before, values.standard)) && entry.lot.sampling_plan?.state === "APPLICABLE";
      return differs(entry) || fellBack
        || shownKey(confirmed.get(entry.lot.slug), before, values.standard, reads) !== shownKey(entry.lot, rows[index], dialogNext, nextReads);
    }).map(({ lot }) => lot.slug)));
    confirmSnapshot(live, nextReads, { rows, standard: dialogNext, standard_reason: dialogNext === values.standard ? values.standard_reason : "" });
    onAccept();
  }

  const refusal = command.firstSendFailure ?? command.postReplayRejection;
  useEffect(() => {
    if (!open || !refusal || !command.acknowledge(refusal.key)) return;
    const { error } = refusal;
    if (apiErrorCode(error) === "SAMPLING_PLAN_CHANGED") {
      // AC18, AC19: one cycle waits for the detail read of the page and reads each chosen version again, so the dialog
      // can compare them with the confirmed plans (BR14).
      void refreshPlans(onPlanChanged());
    } else if (isDecisionPlanFieldError(error)) {
      form.setError("root", { type: "server", message: decisionReloadMessage });
    } else {
      const rows = form.getValues("rows");
      const indexes = refusal.attempt.payload.decision_items.map(item => rows.findIndex(row => row.lot_slug === item.lot_slug));
      showQCApiError(error, form.setError, pathMapper(indexes, rows));
      // A reload of the detail also reads each chosen version again: the lots can change with it (BR14). The page keeps
      // the dialog through that read, also when it fails for a moment (L472).
      if (error.status === 409) void refreshPlans(onRefused());
    }
  }, [open, refusal, command.acknowledge, onPlanChanged, onRefused, form, versions.reads]);

  const submit = form.handleSubmit(async values => {
    if (warning) { alert.current?.focus(); return; }
    if (uncertain || busy || waiting) return;
    // L461: send the plan, the version, and the reason that each line showed.
    const planOf = (row: DecisionRow): DecisionPlanChoice => {
      const standard = choiceOf(row, values.standard);
      const { plan, chosen } = decisionLotPlan(confirmed.get(row.lot_slug)?.sampling_plan, standard, reads, row.lot_slug);
      if (!chosen) return { sampling_plan_key: plan?.plan_key };
      return { sampling_plan_key: plan?.plan_key, sampling_standard_slug: standard,
        sampling_reason: row.standard == null ? values.standard_reason : row.standard_reason };
    };
    const { items, wireRows } = buildDecisionItems(values.rows, planOf);
    if (items.some(item => !item.sampling_plan_key)) {
      form.setError("root", { type: "validate", message: decisionReloadMessage });
      return;
    }
    if (items.length === 0) {
      form.setError("root", { type: "validate", message: "Centang minimal satu lot yang diputuskan" });
      return;
    }
    form.clearErrors("root");
    // AC16 (BR15): GOOD and REJECT of an FG item are whole numbers in the item unit; the server checks it again.
    const wholeIssues = decisionWholeIssues(values.rows, (slug) => lots.find(({ lot }) => lot.slug === slug)?.item);
    if (wholeIssues.length > 0) {
      for (const { name, message } of wholeIssues) form.setError(name, { type: "validate", message });
      return;
    }
    const mapPath = pathMapper(wireRows, values.rows);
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
  const choiceProps = { control: form.control, disabled: uncertain || busy || pending !== null, search };
  // DS-M04: a choice read shows its busy lot lines. A dialog choice read without such a line shows its wait at the picker (FU04).
  const lineBusy = (lot: LotRow["lot"], row: DecisionRow | undefined) => lot.sampling_plan?.state === "APPLICABLE" && pending !== null
    && (pending.target === lot.slug || (pending.target === "" && row?.standard == null));
  const pickerBusy = pending?.target === "" && !lots.some(({ lot }) => lineBusy(lot, shownRows.get(lot.slug)));
  return (
    <><Dialog open={open} onOpenChange={next => { if (!next) close(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <QCDialogHeader
          icon={ShieldCheck}
          title="Keputusan Kualitas"
          description="Centang lot yang sudah diperiksa. GOOD mengikuti sisa HOLD dikurangi REJECT."
        />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
          {uncertain && <DecisionStatusNotice canResend={command.canResend} busy={busy} reload={reloadPlans} />}
          {!uncertain && <DecisionPlanAlert alertRef={alert} warning={warning} planChanged={planChanged} refresh={refresh}
            refreshing={refreshing} onAccept={acceptPlans} onReload={() => void reloadPlans()} />}
          <DecisionStandardField {...choiceProps} canChoose={canChoose} defaultStandard={defaultStandard} noStandard={noStandard}
            loading={pickerBusy} value={dialogStandard} selectedName={reads[dialogStandard]?.standard.name} readFailed={readFailed?.target === ""}
            onRetry={() => readFailed && void choose(readFailed)} onChange={standard => void choose({ target: "", standard })} />
          {lots.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada lot terhitung dengan saldo HOLD.</p>}
          {lots.map(({ item, lot }) => {
            // Rows keep their lot slug; a reload after 409 can change the lot list.
            const index = watched.findIndex((entry) => entry.lot_slug === lot.slug);
            const row = watched[index];
            if (!row) return null;
            const { plan } = decisionLotPlan(lot.sampling_plan, choiceOf(row), reads, lot.slug);
            const hasPlan = lot.sampling_plan?.state === "APPLICABLE";
            const own = row.standard ?? null;
            return (
              <DecisionLotFieldset key={lot.slug} form={form} item={item} lot={lot} index={index} row={row} plan={plan} loading={lineBusy(lot, row)}
                changed={changed.has(lot.slug)} disabled={uncertain || busy}
                standard={canChoose && hasPlan && defaultStandard && (
                  <LotStandardField {...choiceProps} index={index} lotSlug={lot.slug} lotCode={lot.lot_code} own={own}
                    open={lotPickers.has(lot.slug)} defaultStandard={defaultStandard} value={dialogStandard}
                    selectedName={reads[own ?? dialogStandard]?.standard.name} readFailed={readFailed?.target === lot.slug}
                    onRetry={() => readFailed && void choose(readFailed)}
                    onOpen={() => setLotPickers(previous => new Set(previous).add(lot.slug))}
                    onReset={() => resetLotChoice(lot.slug, index)}
                    onChange={standard => void choose({ target: lot.slug, standard })} />
                )} />
            );
          })}
          {errors.root?.message === decisionReloadMessage ? <MutationOutcomeNotice title={decisionReloadMessage} /> : <QCFormError message={errors.root?.message} />}
          <div className="sticky bottom-0 -mb-6 flex justify-end gap-2 border-t border-border bg-background py-3">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={close}>
              {uncertain ? "Tutup" : "Batal"}
            </Button>
            {uncertain ? command.canResend && <Button type="button" size="sm" disabled={busy} onClick={() => void resend()}>Kirim Ulang</Button>
              : <Button type="submit" variant="success" size="sm" disabled={busy || waiting || (!warning && lots.length === 0)}>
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
