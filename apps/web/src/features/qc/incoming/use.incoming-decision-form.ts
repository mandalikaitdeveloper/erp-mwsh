import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type Resolver } from "react-hook-form";
import { canRejectLot } from "@erp/shared/qc/incoming/decision-calculation";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { apiErrorCode } from "@/lib/api";
import { showQCApiError } from "../qc-form";
import { useQCDialogSession } from "../use.qc-dialog-session";
import { useQCDraft } from "../use.qc-draft";
import { decisionFormSchema, parseDecisionDraft } from "./incoming-decision-form.schema";
import {
  decidableLots, decisionContext, decisionPathMapper, defectSum, entryResult, finalLots, isHeldLot, rejectsLot, startDecisionValues, toDecisionCommand,
  type DecisionFormValues, type DecisionLotRow,
} from "./incoming-decision-forms";
import {
  decisionDefaultStandard, decisionLotPlan, isSamplingVersionGone, sameLotPlan, settleChoice, type VersionReads,
} from "./incoming-decision-plans";
import { decisionReloadMessage, isDecisionPlanFieldError } from "./incoming-errors";
import { useIncomingSamplingPlans } from "./use.incoming-decide";
import type { DecisionRecovery } from "./use.incoming-decision-recovery";
import { useDecisionRefresh } from "./use.incoming-decision-refresh";

/** "next": the next lot. "stay": the same lot, for its next check. "final": "Keputusan Akhir". "close": the dialog closes. */
type AfterSave = "next" | "stay" | "final" | "close";
/** The entries of the last sent save. The dialog shows them again while the answer of that save is unknown (DS-M07). */
export type DecisionDraft = { row: DecisionLotRow; values: DecisionFormValues; reads: VersionReads; after: AfterSave };

type Options = {
  incoming: ResponseQCIncomingDTO;
  recovery: DecisionRecovery;
  canChoose: boolean;
  draft: DecisionDraft | null;
  onDraft: (draft: DecisionDraft) => void;
  /** The lot that the user chose on the page. */
  initialLot: string | undefined;
  onClose: () => void;
  /** The last lot was released: the page goes on with "Keputusan Akhir" when a lot is ready for it (final-decision BR14, BR28). */
  onFinal: (lotSlug?: string) => void;
};

const defaultSlugOf = (row: DecisionLotRow | null) => decisionDefaultStandard([row?.lot.sampling_plan])?.slug;

/**
 * The state of "Cek Kualitas" for the shown lot: its entries, its confirmed plan, the version choice, and the save. The
 * page owns the attempt (use.incoming-decision-recovery.ts). Mount it while the dialog is open.
 */
export function useIncomingDecisionForm({ incoming, recovery, canChoose, draft, onDraft, initialLot, onClose, onFinal }: Options) {
  const { command, saved, planChanged, detailRead, readAt, onPlanChanged, onRefused, onAccept, reload } = recovery;
  const all = decidableLots(incoming);
  // BR34: a held lot waits for its own follow-up, so "Simpan & Lanjut" never goes to it.
  const waitingRows = all.filter((entry) => !isHeldLot(entry));
  const [confirmed, setConfirmed] = useState<DecisionLotRow | null>(() => draft?.row ?? all.find(({ lot }) => lot.slug === initialLot) ?? waitingRows[0] ?? all[0] ?? null);
  // The confirmed plans of each chosen version: the reads that the dialog showed (L461).
  const [reads, setReads] = useState<VersionReads>(draft?.reads ?? {});
  const [pending, setPending] = useState<string | null>(null);
  const [failedChoice, setFailedChoice] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [preparing, setPreparing] = useState(0);
  // Each refused save, so the dialog moves the focus to its first error (DS-O04).
  const [refusals, setRefusals] = useState(0);
  // A saved lot whose fresh detail is not here yet. Each save changes the version of the Incoming.
  const [moving, setMoving] = useState<{ after: AfterSave; version: number; lot: string; order: string[] } | null>(null);
  const alert = useRef<HTMLDivElement>(null);
  const batchAlert = useRef<HTMLDivElement>(null);
  // BR43: a server refusal of the batch holds for the detail read that it refused. The batch write raises no lot version
  // (api.md), so the next successful read decides from its own batch.
  const [batchRefused, setBatchRefused] = useState<{ lot: string; readAt: number } | null>(null);
  const choiceRun = useRef(0);

  const rows = confirmed && isHeldLot(confirmed) ? all.filter(({ lot }) => lot.slug === confirmed.lot.slug) : waitingRows;
  const hasNext = rows.some(({ lot }) => lot.slug !== confirmed?.lot.slug);
  const live = all.find(({ lot }) => lot.slug === confirmed?.lot.slug);
  const openHold = (row: DecisionLotRow | null | undefined) =>
    row ? decisionContext(row.lot, row.item.rm.uom, row.lot.sampling_plan).hold?.slug : undefined;

  const check = useRef<ReturnType<typeof decisionFormSchema> | null>(null);
  const resolver: Resolver<DecisionFormValues> = (values, context, options) =>
    check.current ? zodResolver(check.current)(values, context, options) : { values, errors: {} };
  const [start, setStart] = useState(() => (confirmed ? startDecisionValues(confirmed.lot) : null));
  const form = useForm<DecisionFormValues>({
    defaultValues: draft?.values ?? start ?? undefined, resolver,
    // The whole form is checked again after each change of a refused save, because one line changes the errors of others.
    reValidateMode: "onSubmit", shouldFocusError: false,
  });
  const values = form.watch();
  // The follow-up of a HOLD shows no plan to confirm: a new BA file only changes the version of the lot, and the entries stay.
  const followsLive = live !== undefined && !values.recheck && openHold(live) !== undefined && openHold(live) === openHold(confirmed);
  const row = followsLive ? live : confirmed;
  const { isSubmitted, isSubmitting } = form.formState;
  const startRequest = useQCDialogSession(true);

  const defaultStandard = decisionDefaultStandard([row?.lot.sampling_plan]);
  const { plan, chosen } = row ? decisionLotPlan(row.lot.sampling_plan, values.standard, reads, row.lot.slug) : { plan: undefined, chosen: false };
  const context = row ? decisionContext(row.lot, row.item.rm.uom, plan, values.recheck) : null;
  check.current = context && decisionFormSchema(context, chosen);
  // ui.md → Batch gate: the hold offers "Tolak seluruh lot" (BR28, lot-inspection AC66), or a restored draft holds it, and the
  // lot has no supplier batch (BR43).
  const batchMissing = Boolean(row && context?.stage === "HOLD" && canRejectLot(context.lot) && (context.counted || values.result === "REJECT_LOT")
    && (row.lot.supplier_batch === null || (batchRefused?.lot === row.lot.slug && batchRefused.readAt === readAt)));
  // A choice that the lot does not offer, such as a draft of a lot whose count was corrected, fails the check of the form.
  const rejectBlocked = batchMissing && context !== null && rejectsLot(values, context);

  const versions = useIncomingSamplingPlans(incoming.slug, values.standard ? [values.standard] : [], canChoose);
  const { state: refresh, refreshing, start: refreshPlans } = useDecisionRefresh({ open: true, detail: detailRead, reads: versions.reads, choosing: pending !== null });
  const versionRead = values.standard ? versions.reads[0] : undefined;
  const versionGone = isSamplingVersionGone(versionRead?.error);

  const uncertain = Boolean(command.attempt?.replay);
  const busy = isSubmitting || command.isSaving;
  const settling = busy || moving !== null || saved !== null;
  const plansDiffer = !settling && !followsLive && confirmed !== null && differsFromLive();
  const warning = !uncertain && moving === null && (planChanged || needsReview || plansDiffer);
  // "Simpan" waits until every read answered (ready), and until each chosen photo has its copy.
  const waiting = refresh !== "ready" || preparing > 0 || moving !== null;
  const entered = JSON.stringify(values);
  const dirty = start !== null && entered !== JSON.stringify(start);
  const entries = useQCDraft<DecisionFormValues>({
    form: "quality", lot: row?.lot.slug ?? null, values, dirty, paused: uncertain || moving !== null, parse: parseDecisionDraft, onRestore: restore,
  });

  function differsFromLive(): boolean {
    const shown = confirmed!.lot;
    if (!live || shown.version !== live.lot.version || shown.hold_qty !== live.lot.hold_qty) return true;
    const before = shown.sampling_plan;
    const now = live.lot.sampling_plan;
    if (!chosen) return before?.state !== now?.state || before?.plan_key !== now?.plan_key;
    // A lot on a chosen version compares a new read of that version, not the default plan (ui.md → comparison).
    const latest = versionRead?.data;
    const known = reads[values.standard];
    return before?.state !== now?.state || versionGone || (latest !== undefined && known !== undefined && !sameLotPlan(known, latest, shown.slug));
  }

  // A warning waits for the user, also when the data changes back meanwhile (BR14).
  useEffect(() => {
    if (!uncertain && plansDiffer) setNeedsReview(true);
  }, [uncertain, plansDiffer]);

  // A fresh open shows fresh plans, so an earlier "plan changed" mark of the page has nothing left to confirm.
  useEffect(() => {
    if (draft) return;
    command.discard();
    if (planChanged) onAccept();
  }, []);

  const checkedEntries = useRef(entered);
  useEffect(() => {
    if (checkedEntries.current === entered) return;
    checkedEntries.current = entered;
    if (isSubmitted) void form.trigger();
  }, [entered, isSubmitted, form]);

  /** The entries of an earlier visit. A chosen version reads its plans again first, so the save names the plans of now (BR14). */
  function restore({ standard, standard_reason, ...entered }: DecisionFormValues) {
    form.reset({ ...entered, standard: "", standard_reason: "" }, { keepDefaultValues: true });
    if (!standard || !canChoose) return;
    void choose(standard).then(() => { if (form.getValues("standard") === standard) form.setValue("standard_reason", standard_reason); });
  }

  /** Shows a lot from its start values. The next lot starts with the version and the reason of the lot before it (D6). */
  function openLot(next: DecisionLotRow | null, carried?: Pick<DecisionFormValues, "standard" | "standard_reason">, recheck = false) {
    choiceRun.current += 1;
    setPending(null);
    setFailedChoice(null);
    setChanged(false);
    setNeedsReview(false);
    setConfirmed(next);
    if (!next) return;
    const takesVersion = carried !== undefined && carried.standard !== defaultSlugOf(next)
      && decisionLotPlan(next.lot.sampling_plan, carried.standard, reads, next.lot.slug).chosen;
    const values = { ...startDecisionValues(next.lot, recheck), ...(takesVersion && { standard: carried.standard, standard_reason: carried.standard_reason }) };
    setStart(values);
    form.reset(values);
  }

  useEffect(() => {
    if (!moving) return;
    if (saved === "failed") { onClose(); return; }
    if (saved === "refreshing" || incoming.version < moving.version) return;
    setMoving(null);
    if (moving.after === "final") {
      const ready = finalLots(incoming);
      if (ready.length > 0) onFinal((ready.find(({ lot }) => lot.slug === moving.lot) ?? ready[0])?.lot.slug);
      else onClose();
      return;
    }
    const place = moving.order.indexOf(moving.lot);
    const order = moving.after === "stay" ? [moving.lot] : [...moving.order.slice(place + 1), ...moving.order.slice(0, place)];
    const target = order.map((slug) => (moving.after === "stay" ? all : waitingRows).find(({ lot }) => lot.slug === slug)).find((entry) => entry !== undefined);
    if (target) openLot(target, form.getValues());
    else onClose();
  }, [moving, saved, incoming]);

  /** BR13: a reason belongs to the version it was written for, so another version starts with an empty reason. */
  function applyChoice(picked: string) {
    const standard = settleChoice(picked, defaultSlugOf(confirmed));
    if (form.getValues("standard") !== standard) form.setValue("standard_reason", "");
    form.setValue("standard", standard);
    form.clearErrors("standard_reason");
  }

  // A change to another version reads its plans first, also when an earlier read is kept: the version can have left PUBLISHED
  // since (BR14). The new plans become the confirmed plans: this is the user's own action (ui.md → plan refresh).
  async function choose(picked: string) {
    setFailedChoice(null);
    const standard = settleChoice(picked, defaultSlugOf(confirmed));
    if (standard === "" || form.getValues("standard") === standard) {
      choiceRun.current += 1;
      setPending(null);
      applyChoice(standard);
      return;
    }
    const run = ++choiceRun.current;
    setPending(standard);
    try {
      const plans = await versions.read(standard);
      if (run !== choiceRun.current) return;
      setReads((previous) => ({ ...previous, [standard]: plans }));
      applyChoice(standard);
    } catch {
      if (run === choiceRun.current) setFailedChoice(standard);
    } finally {
      if (run === choiceRun.current) setPending(null);
    }
  }

  const reloadPlans = () => refreshPlans(reload());

  /** "Tampilkan Rencana Terbaru": the entries stay, and the plan, the quantity, and the versions are the new ones. */
  function acceptPlans() {
    if (!command.discard()) return;
    onAccept();
    if (!live) { openLot(waitingRows[0] ?? null); return; }
    const gone = new Set(versionGone ? [values.standard] : []);
    const standard = settleChoice(values.standard, defaultSlugOf(live), gone);
    const latest = standard ? versionRead?.data ?? reads[standard] : undefined;
    const nextReads = standard && latest ? { [standard]: latest } : {};
    const nextPlan = decisionLotPlan(live.lot.sampling_plan, standard, nextReads, live.lot.slug).plan;
    choiceRun.current += 1;
    setPending(null);
    setFailedChoice(null);
    setChanged(nextPlan?.plan_key !== plan?.plan_key || nextPlan?.state !== plan?.state || live.lot.hold_qty !== confirmed?.lot.hold_qty);
    setReads(nextReads);
    setConfirmed(live);
    setNeedsReview(false);
    if (standard !== values.standard) {
      form.setValue("standard", standard);
      form.setValue("standard_reason", "");
    }
    form.clearErrors();
  }

  const refusal = command.firstSendFailure ?? command.postReplayRejection;
  useEffect(() => {
    if (!refusal || !context || !command.acknowledge(refusal.key)) return;
    const { error } = refusal;
    if (apiErrorCode(error) === "SAMPLING_PLAN_CHANGED") {
      // One cycle waits for the detail read of the page and reads the chosen version again (BR14).
      void refreshPlans(onPlanChanged());
      return;
    }
    if (apiErrorCode(error) === "QC_SUPPLIER_BATCH_REQUIRED" && row) {
      // A sure refusal (N11): the entries stay, the page reloads the lot, and the other choices stay open.
      setBatchRefused({ lot: row.lot.slug, readAt });
      void refreshPlans(onRefused());
      setTimeout(() => batchAlert.current?.focus(), 0);
      return;
    }
    if (isDecisionPlanFieldError(error)) form.setError("root", { type: "server", message: decisionReloadMessage });
    else showQCApiError(error, form.setError, decisionPathMapper(form.getValues(), context));
    setRefusals((count) => count + 1);
    // The page keeps the dialog through that read, also when it fails for a moment (L472).
    if (error.status === 409) void refreshPlans(onRefused());
  }, [refusal, command.acknowledge, onPlanChanged, onRefused, form]);

  function settle(result: Awaited<ReturnType<typeof command.submit>> | null, sentDraft: DecisionDraft, isCurrent: () => boolean) {
    if (!result?.sent || !isCurrent()) return;
    entries.clear();
    if (sentDraft.after === "close") onClose();
    else setMoving({ after: sentDraft.after, version: result.response.version, lot: sentDraft.row.lot.slug, order: rows.map(({ lot }) => lot.slug) });
  }

  async function save(after: "next" | "close") {
    if (warning) { alert.current?.focus(); return; }
    // Enter submits the form too: a rejection that waits for the batch sends nothing and points to the Alert.
    if (rejectBlocked) { batchAlert.current?.focus(); return; }
    if (uncertain || busy || waiting || !row || !context || defectSum(form.getValues(), context)?.matches === false) return;
    await form.handleSubmit(async (entered) => {
      if (context.stage === "FIRST" && !plan?.plan_key) {
        form.setError("root", { type: "validate", message: decisionReloadMessage });
        return;
      }
      const result = entryResult(entered, context);
      const sentDraft: DecisionDraft = { row, values: entered, reads, 
        // BR13: a Hold ends the check. Its BA and its follow-up are on the page.
        after: result === "HOLD" ? "close" : result === "RECHECK" ? "stay" : result === "RELEASED" && !hasNext ? "final" : after };
      onDraft(sentDraft);
      // L461: the request names the plan, the version, and the reason that the dialog showed.
      const payload = toDecisionCommand(entered, context,
        { lot_slug: row.lot.slug, lot_code: row.lot.lot_code, expected_lot_version: row.lot.version, expected_version: incoming.version },
        { sampling_plan_key: plan?.plan_key, ...(chosen && { sampling_standard_slug: entered.standard, sampling_reason: entered.standard_reason }) });
      const isCurrent = startRequest();
      settle(await command.submit(payload).catch(() => null), sentDraft, isCurrent);
    }, () => setRefusals((count) => count + 1))();
  }

  async function resend() {
    const isCurrent = startRequest();
    const result = await command.resend().catch(() => null);
    if (draft) settle(result, draft, isCurrent);
  }

  return {
    form, values, row, rows, context, plan, changed, alert, dirty, uncertain, busy, waiting, warning,
    refusals, refresh, refreshing, reloadPlans, acceptPlans, save, resend, openLot,
    /** The entries stay on this device after a close (final-decision BR21). */
    kept: entries.kept,
    restored: entries.restored,
    /** "Cek lagi": the next check of the held lot (final-decision BR34). */
    startRecheck: () => openLot(live ?? row, undefined, true),
    /** "Mulai dari awal". */
    restart: () => { entries.clear(); openLot(row); },
    /** Another lot can be checked, so "Simpan & Lanjut" has a place to go. */
    hasNext,
    /** The fresh detail of the next lot loads. */
    moving: moving !== null,
    /** The held lot offers "Tolak seluruh lot" without its supplier batch: the choice is off and the `Alert` shows (BR43). */
    batchMissing,
    /** "Tolak seluruh lot" is chosen while it waits for the batch: the save is off. */
    rejectBlocked,
    batchAlert,
    /** A photo copy starts (+1) or ends (−1). */
    onPreparing: (change: 1 | -1) => setPreparing((count) => count + change),
    standard: {
      defaultStandard, value: values.standard, selectedName: reads[values.standard]?.standard.name, loading: pending !== null,
      readFailed: failedChoice !== null, choose: (picked: string) => void choose(picked), retry: () => { if (failedChoice !== null) void choose(failedChoice); },
    },
  };
}
export type IncomingDecisionForm = ReturnType<typeof useIncomingDecisionForm>;
