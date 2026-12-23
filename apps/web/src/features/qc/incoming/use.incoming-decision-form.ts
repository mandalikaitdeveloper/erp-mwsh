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
  canRecheck, DECISION_PAYLOAD_TOO_LARGE, decidableLots, decisionBaseOf, decisionContext, decisionEntriesFor, decisionOriginOf, decisionPathMapper, decisionPayloadTooLarge, defectSum, entryResult, finalLots, isHeldLot,
  openDecisionHold, rejectsLot, savesSortResult, sendsSpecialTests, startDecisionValues, toDecisionCommand, withoutCopiedLines,
  type DecisionFormValues, type DecisionLotRow, type IncomingLot, type SpecialTestLine,
} from "./incoming-decision-forms";
import {
  clearSpecialChoice, decisionDefaultStandard, decisionLotPlan, isSamplingVersionGone, sameLotPlan, settleChoice, specialTestPlan, type VersionReads,
} from "./incoming-decision-plans";
import { decisionReloadMessage, isDecisionPlanFieldError } from "./incoming-errors";
import { useIncomingSamplingPlans } from "./use.incoming-decide";
import type { DecisionRecovery } from "./use.incoming-decision-recovery";
import { useDecisionRefresh } from "./use.incoming-decision-refresh";

/** "stay": the same lot, for its next check. "final": "Keputusan Akhir". "close": the dialog closes. */
type AfterSave = "stay" | "final" | "close";
/**
 * The entries of the last sent save. A reopened dialog shows them until the answer of that save is shown (DS-M07, FS12). `reads` are the
 * VISUAL plans of the chosen versions, `specialReads` the SPECIAL plans of the versions that the special test cards chose.
 */
export type DecisionDraft = { row: DecisionLotRow; values: DecisionFormValues; reads: VersionReads; specialReads: VersionReads; after: AfterSave };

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

/**
 * How a form starts apart from its normal start. A held lot goes on with "Cek lagi" (final-decision BR34) or "Putuskan tanpa hasil"
 * (full-inspection BR10). "empty": the entries belonged to another check (BR20).
 */
type StartWay = "recheck" | "without-result" | "empty";

const defaultSlugOf = (row: DecisionLotRow | null) => decisionDefaultStandard([row?.lot.sampling_plan])?.slug;
/** A record by card key: the key that a special test card keeps for its life (see `cardKeys`). */
type ByCard = Readonly<Record<number, string>>;
const withoutCard = (record: ByCard, key: number): ByCard => Object.fromEntries(Object.entries(record).filter(([card]) => Number(card) !== key));

/**
 * The state of "Cek Kualitas" for the shown lot: its entries, its confirmed plan, the version choice, and the save. The
 * page owns the attempt (use.incoming-decision-recovery.ts). Mount it while the dialog is open.
 */
export function useIncomingDecisionForm({ incoming, recovery, canChoose, draft, onDraft, initialLot, onClose, onFinal }: Options) {
  const { command, saved, planChanged, detailRead, readAt, onPlanChanged, onRefused, onAccept, reload } = recovery;
  const all = decidableLots(incoming);
  // BR34: a held lot waits for its own follow-up, so the list of the lots to check never offers it.
  const waitingRows = all.filter((entry) => !isHeldLot(entry));
  const [confirmed, setConfirmed] = useState<DecisionLotRow | null>(() => draft?.row ?? all.find(({ lot }) => lot.slug === initialLot) ?? waitingRows[0] ?? all[0] ?? null);
  // The confirmed plans of each chosen version: the reads that the dialog showed (L461).
  const [reads, setReads] = useState<VersionReads>(draft?.reads ?? {});
  // special-test BR5: the confirmed SPECIAL plans of the versions that the cards chose, a cache of their own per version.
  const [specialReads, setSpecialReads] = useState<VersionReads>(draft?.specialReads ?? {});
  // The choice read and the passing failure of each card, by card key.
  const [specialPending, setSpecialPending] = useState<ByCard>({});
  const [specialFailed, setSpecialFailed] = useState<ByCard>({});
  // One key per card for its life, in the order of the cards: a removal moves the cards after it, a lot change and a reset give new
  // keys, so the answer of a read never reaches another card (ui.md → States). Each read has its own request number.
  const cardKeys = useRef<number[]>([]);
  const lastCardKey = useRef(0);
  const specialRequests = useRef<Record<number, number>>({});
  const lastSpecialRequest = useRef(0);
  // The keys of restored cards that the form hides and whose chosen version waits for its read. The handler that shows them, the tick
  // or "Tampilkan Rencana Terbaru", reads them (BR5, BR16). Nothing renders from it.
  const keptChoices = useRef<readonly number[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [failedChoice, setFailedChoice] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [preparing, setPreparing] = useState(0);
  // Each refused save, so the dialog moves the focus to its first error (DS-O04).
  const [refusals, setRefusals] = useState(0);
  // A saved lot whose fresh detail is not here yet. Each save changes the version of the Incoming.
  const [moving, setMoving] = useState<{ after: AfterSave; version: number; lot: string } | null>(null);
  const alert = useRef<HTMLDivElement>(null);
  const batchAlert = useRef<HTMLDivElement>(null);
  // BR43: a server refusal of the batch holds for the detail read that it refused. The batch write raises no lot version
  // (api.md), so the next successful read decides from its own batch.
  const [batchRefused, setBatchRefused] = useState<{ lot: string; readAt: number } | null>(null);
  // DS-O04: the focus goes to the Alert after the render that shows it.
  useEffect(() => { if (batchRefused) batchAlert.current?.focus(); }, [batchRefused]);
  const choiceRun = useRef(0);

  const rows = confirmed && isHeldLot(confirmed) ? all.filter(({ lot }) => lot.slug === confirmed.lot.slug) : waitingRows;
  const hasNext = rows.some(({ lot }) => lot.slug !== confirmed?.lot.slug);
  const live = all.find(({ lot }) => lot.slug === confirmed?.lot.slug);
  const openHold = (row: DecisionLotRow | null | undefined) => (row ? openDecisionHold(row.lot)?.slug : undefined);

  const check = useRef<ReturnType<typeof decisionFormSchema> | null>(null);
  const resolver: Resolver<DecisionFormValues> = (values, context, options) =>
    check.current ? zodResolver(check.current)(values, context, options) : { values, errors: {} };
  const [start, setStart] = useState(() => (confirmed ? startedOn(confirmed.lot) : null));
  const form = useForm<DecisionFormValues>({
    defaultValues: draft?.values ?? start ?? undefined, resolver,
    // The whole form is checked again after each change of a refused save, because one line changes the errors of others.
    reValidateMode: "onSubmit", shouldFocusError: false,
  });
  const values = form.watch();
  // The follow-up of a HOLD shows no plan to confirm: a new BA file only changes the version of the lot, and the entries stay.
  // `recheck`: the entries of the form, also the restored entries before their render. A HOLD that waits for its sort result has no
  // new check, so such entries follow it too (full-inspection BR10).
  const followedLive = (recheck: boolean) => (live !== undefined && !(recheck && canRecheck(live)) && openHold(live) !== undefined && openHold(live) === openHold(confirmed) ? live : undefined);
  // The lot of a sent save stays until its answer is sure, also when the fresh Incoming has a new stage (DS-M07, FS12).
  const uncertain = Boolean(command.attempt?.replay);
  const locked = uncertain || command.isSaving;
  const followed = locked ? undefined : followedLive(values.recheck);
  const followsLive = followed !== undefined;
  const row = followed ?? confirmed;
  const { isSubmitted, isSubmitting } = form.formState;
  const startRequest = useQCDialogSession(true);

  const defaultStandard = decisionDefaultStandard([row?.lot.sampling_plan]);
  // A chosen version belongs to a new sample. The follow-up and the sort result of a HOLD read, restore, and check none.
  const takesSample = row !== null && decisionContext(row.lot, row.item.unit.name, row.lot.sampling_plan, values.recheck).stage === "FIRST";
  const standardSlug = takesSample ? values.standard : "";
  const { plan, chosen } = row ? decisionLotPlan(row.lot.sampling_plan, standardSlug, reads, row.lot.slug) : { plan: undefined, chosen: false };
  const specialDefault = row?.lot.special_plan;
  // A dialog without a lot left has no entries at all (no start values), so the cards read as none.
  const cards: readonly SpecialTestLine[] = values.special_tests ?? [];
  // A card added at the end takes a new key. `forgetCard` removes the key of a removed card first.
  if (cardKeys.current.length !== cards.length) cardKeys.current = cards.map((_, index) => cardKeys.current[index] ?? ++lastCardKey.current);
  const specialPlans = row ? cards.map((test) => specialTestPlan(specialDefault, test.sampling_standard_slug, specialReads, row.lot.slug)) : [];
  const context = row ? decisionContext(row.lot, row.item.unit.name, plan, values.recheck, specialPlans) : null;
  check.current = context && decisionFormSchema(context, chosen);
  // ui.md → Batch gate: the hold offers "Tolak seluruh lot" (BR28, lot-inspection AC66), or a restored draft holds it, and the
  // lot has no supplier batch (BR43).
  // The sort result has no "Tolak seluruh lot", so it has no gate.
  const batchMissing = Boolean(row && context?.stage === "HOLD" && !savesSortResult(values, context) && canRejectLot(context.lot) && (context.counted || values.result === "REJECT_LOT")
    && (row.lot.supplier_batch === null || (batchRefused?.lot === row.lot.slug && batchRefused.readAt === readAt)));
  // A choice that the lot does not offer, such as a draft of a lot whose count was corrected, fails the check of the form.
  const rejectBlocked = batchMissing && context !== null && rejectsLot(values, context);

  const versions = useIncomingSamplingPlans(incoming.slug, standardSlug ? [standardSlug] : [], canChoose);
  const versionRead = standardSlug ? versions.reads[0] : undefined;
  const versionGone = isSamplingVersionGone(versionRead?.error);
  // BR1, BR16: the reads of the cards hold the save only while the form sends the special tests (offered and ticked). Hidden draft
  // entries, such as the cards of a lot that another operator held since, stay in the form without a read of their plans.
  const sendsSpecial = context !== null && sendsSpecialTests(values, context);
  // The cards keep their chosen versions mounted, so a reload compares each with a new SPECIAL read (BR5, ui.md → States).
  const specialChosen = [...new Set(sendsSpecial ? cards.map((test) => test.sampling_standard_slug).filter(Boolean) : [])];
  const specialVersions = useIncomingSamplingPlans(incoming.slug, specialChosen, canChoose, "SPECIAL");
  const specialReadOf = (slug: string) => specialVersions.reads[specialChosen.indexOf(slug)];
  const anyCard = (record: ByCard) => sendsSpecial && cardKeys.current.some((key) => record[key] !== undefined);
  const { state: refresh, refreshing, start: refreshPlans } = useDecisionRefresh({
    open: true, detail: detailRead, reads: [...versions.reads, ...specialVersions.reads], choosing: pending !== null || anyCard(specialPending),
  });

  const busy = isSubmitting || command.isSaving;
  const settling = busy || moving !== null || saved !== null;
  const plansDiffer = !settling && !followsLive && confirmed !== null && differsFromLive();
  const warning = !uncertain && moving === null && (planChanged || needsReview || plansDiffer);
  const entered = JSON.stringify(values);
  const dirty = start !== null && entered !== JSON.stringify(start);
  const entries = useQCDraft<DecisionFormValues>({
    form: "quality", lot: row?.lot.slug ?? null, values, dirty, paused: uncertain || moving !== null, sending: command.isSaving, parse: parseDecisionDraft,
    fit: (stored) => {
      const target = followedLive(stored.recheck) ?? confirmed;
      return target && decisionEntriesFor(stored, target.lot);
    },
    onRestore: restore,
    onUnused: () => {
      const empty = withoutCopiedLines(form.getValues());
      setStart(empty);
      form.reset(empty);
    },
  });
  // full-inspection BR20: the form opens after the draft of the lot is read. A sent save shows its own entries.
  const opening = entries.opening && !locked;
  // "Simpan" waits until every read answered (ready), and until each chosen photo has its copy. A card whose plan read failed for a
  // moment keeps "Simpan" off until its retry (special-test ui.md → States).
  const waiting = opening || refresh !== "ready" || preparing > 0 || moving !== null || anyCard(specialFailed);

  /** Entries that start on this lot now: they name their lot, their stage, their HOLD (lot-entry-origin.ts), and the checks before them (BR20). */
  function startedOn(lot: IncomingLot, way?: StartWay): DecisionFormValues {
    const values = startDecisionValues(lot, way === "recheck", way === "without-result");
    const started = way === "empty" ? withoutCopiedLines(values) : values;
    return { ...started, origin: decisionOriginOf(started, lot), base: decisionBaseOf(lot) };
  }

  function differsFromLive(): boolean {
    const shown = confirmed!.lot;
    if (!live || shown.version !== live.lot.version || shown.hold_qty !== live.lot.hold_qty) return true;
    return visualPlanDiffers(shown, live.lot) || specialPlansDiffer(shown, live.lot);
  }

  function visualPlanDiffers(shown: IncomingLot, now: IncomingLot): boolean {
    const before = shown.sampling_plan;
    const after = now.sampling_plan;
    if (!chosen) return before?.state !== after?.state || before?.plan_key !== after?.plan_key;
    // A lot on a chosen version compares a new read of that version, not the default plan (ui.md → comparison).
    const latest = versionRead?.data;
    const known = reads[values.standard];
    return before?.state !== after?.state || versionGone || (latest !== undefined && known !== undefined && !sameLotPlan(known, latest, shown.slug));
  }

  /** special-test AC10: a card on the default compares the Default Uji Khusus of the lot, a card on a chosen version a new SPECIAL read. */
  function specialPlansDiffer(shown: IncomingLot, now: IncomingLot): boolean {
    if (!context?.special.offered || !values.has_special_tests) return false;
    return cards.some(({ sampling_standard_slug: slug }) => {
      if (!slug) return shown.special_plan?.plan_key !== now.special_plan?.plan_key;
      const read = specialReadOf(slug);
      const known = specialReads[slug];
      return isSamplingVersionGone(read?.error) || (read?.data !== undefined && known !== undefined && !sameLotPlan(known, read.data, shown.slug));
    });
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

  // full-inspection BR13, BR20: another user can save or correct a check, or move a HOLD, while the dialog is open. The entries belong to
  // the check and the stage before that, so the form starts empty, and they wait in the storage (final-decision BR21). A sent save keeps
  // what it sent; the refusal that unlocks the form runs this again (FS12).
  const shownStage = row ? JSON.stringify([decisionOriginOf(values, row.lot), decisionBaseOf(row.lot)]) : null;
  useEffect(() => {
    if (!row || locked || moving) return;
    if (decisionEntriesFor(form.getValues(), row.lot)) return;
    const { root } = form.formState.errors;
    const kept = entries.changeStage();
    openLot(row, undefined, "empty");
    if (kept) restore(kept);
    if (root?.message) form.setError("root", { type: "server", message: root.message });
  }, [shownStage, locked, moving]);

  /** The entries of an earlier visit that fit the shown lot. A chosen version reads its plans again first, so the save names the plans of now (BR14). */
  function restore(fitting: DecisionFormValues) {
    const { standard, standard_reason, ...entered } = fitting;
    // The cards keep their special tests (special-test ui.md → States). A card on a chosen version keeps the version and its reason
    // in the form, so the entries on this device keep them too; the card has no plan until a new read of that version confirms it.
    const restored = canChoose ? entered.special_tests : entered.special_tests.map((card) => ({ ...card, sampling_standard_slug: "", sampling_reason: "" }));
    const kept = { ...entered, standard: "", standard_reason: "", special_tests: restored };
    // BR1, BR16: the restored values decide the stage (a restored Cek 2 of a HOLD) and the tick, not the values before the reset. The
    // cards that these values send read now; hidden cards read nothing until a handler shows them (`confirmKept`).
    const shownRow = followedLive(kept.recheck) ?? confirmed;
    const shownContext = shownRow && decisionContext(shownRow.lot, shownRow.item.unit.name, shownRow.lot.sampling_plan, kept.recheck);
    form.reset(kept, { keepDefaultValues: true });
    renewCards(restored.length);
    if (!canChoose) return;
    keptChoices.current = cardKeys.current.filter((_, index) => restored[index]?.sampling_standard_slug);
    if (shownContext && sendsSpecialTests(kept, shownContext)) confirmKept(shownRow.lot.special_plan?.standard.slug);
    if (!standard || shownContext?.stage !== "FIRST") return;
    void choose(standard).then(() => { if (form.getValues("standard") === standard) form.setValue("standard_reason", standard_reason); });
  }

  /**
   * Shows a lot from its start values. A lot chosen in the select starts with the version and the reason of the lot before it (D6).
   */
  function openLot(next: DecisionLotRow | null, carried?: Pick<DecisionFormValues, "standard" | "standard_reason">, way?: StartWay) {
    choiceRun.current += 1;
    setPending(null);
    setFailedChoice(null);
    // special-test BR16: the next check starts without a card, so no card read of the shown lot is left.
    renewCards(0);
    setChanged(false);
    setNeedsReview(false);
    setConfirmed(next);
    if (!next) return;
    const takesVersion = carried !== undefined && carried.standard !== defaultSlugOf(next)
      && decisionLotPlan(next.lot.sampling_plan, carried.standard, reads, next.lot.slug).chosen;
    const values = { ...startedOn(next.lot, way), ...(takesVersion && { standard: carried.standard, standard_reason: carried.standard_reason }) };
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
    const target = all.find(({ lot }) => lot.slug === moving.lot);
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

  /**
   * BR5, BR16: the kept cards confirm their chosen versions. Call it where the form starts to send them: the restore, the tick, and
   * "Tampilkan Rencana Terbaru". A card that left, or that is on the default now, has nothing to read. `defaultSlug`: the version that
   * holds the mark for the lot that the handler shows, also when the render of that lot did not happen yet (BR7).
   */
  function confirmKept(defaultSlug: string | undefined) {
    const keys = keptChoices.current;
    keptChoices.current = [];
    keys.forEach((key) => {
      const index = cardKeys.current.indexOf(key);
      const slug = index < 0 ? "" : form.getValues(`special_tests.${index}.sampling_standard_slug`);
      if (slug) void chooseSpecial(index, slug, true, defaultSlug);
    });
  }

  /** New cards (a lot change, a reset): no read of the cards before them reaches them. */
  function renewCards(count: number) {
    cardKeys.current = Array.from({ length: count }, () => ++lastCardKey.current);
    specialRequests.current = {};
    setSpecialPending({});
    setSpecialFailed({});
    keptChoices.current = [];
  }

  /** "Keluarkan" of one card: call it before the card leaves the form. The other cards keep their keys and their read states. */
  function forgetCard(index: number) {
    const key = cardKeys.current[index];
    if (key === undefined) return;
    cardKeys.current = cardKeys.current.filter((_, position) => position !== index);
    delete specialRequests.current[key];
    setSpecialPending((pendingNow) => withoutCard(pendingNow, key));
    setSpecialFailed((failed) => withoutCard(failed, key));
    keptChoices.current = keptChoices.current.filter((card) => card !== key);
  }

  /** The position of the card of a read now, or -1 when a newer read of the card started or the card left. */
  const answerTo = (key: number, request: number) => (specialRequests.current[key] === request ? cardKeys.current.indexOf(key) : -1);

  /** special-test BR7: a card on another version reads its SPECIAL plans first. The reason belongs to the version it was written for. */
  function applySpecialChoice(index: number, standard: string) {
    if (form.getValues(`special_tests.${index}.sampling_standard_slug`) !== standard) form.setValue(`special_tests.${index}.sampling_reason`, "");
    form.setValue(`special_tests.${index}.sampling_standard_slug`, standard);
    form.clearErrors(`special_tests.${index}.sampling_reason`);
  }

  /**
   * The version choice of one card. ui.md → States: a gone version (`isSamplingVersionGone`) clears the choice and the reason of this
   * card only, so it returns to the Default Uji Khusus; a passing failure keeps the last plan and offers a retry. `confirm`: read
   * also when the card names that version already (a restored card, a retry), so the version and its reason stay. `defaultSlug`: the
   * Default Uji Khusus of the lot that the card belongs to; the default of this render when the user acts on the shown card.
   */
  async function chooseSpecial(index: number, picked: string, confirm = false, defaultSlug = specialDefault?.standard.slug) {
    const key = cardKeys.current[index];
    if (key === undefined) return;
    const standard = settleChoice(picked, defaultSlug);
    const request = ++lastSpecialRequest.current;
    specialRequests.current[key] = request;
    setSpecialFailed((failed) => withoutCard(failed, key));
    if (standard === "" || (!confirm && form.getValues(`special_tests.${index}.sampling_standard_slug`) === standard)) {
      delete specialRequests.current[key];
      setSpecialPending((pendingNow) => withoutCard(pendingNow, key));
      applySpecialChoice(index, standard);
      return;
    }
    setSpecialPending((pendingNow) => ({ ...pendingNow, [key]: standard }));
    try {
      const plans = await specialVersions.read(standard);
      const at = answerTo(key, request);
      if (at < 0) return;
      setSpecialReads((previous) => ({ ...previous, [standard]: plans }));
      applySpecialChoice(at, standard);
    } catch (error) {
      const at = answerTo(key, request);
      if (at < 0) return;
      if (isSamplingVersionGone(error)) form.setValue("special_tests", clearSpecialChoice(form.getValues("special_tests"), at));
      else setSpecialFailed((failed) => ({ ...failed, [key]: standard }));
    } finally {
      if (specialRequests.current[key] === request) {
        delete specialRequests.current[key];
        setSpecialPending((pendingNow) => withoutCard(pendingNow, key));
      }
    }
  }

  const reloadPlans = () => refreshPlans(reload());
  // BR2-F2: "Muat Ulang" of the batch Alert runs the same cycle as the read of its refusal, so a success ends a failed cycle.
  // onRefused keeps the dialog and its entries through a failed read (L472).
  const reloadBatch = () => refreshPlans(onRefused());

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
    // special-test ui.md → States: each card takes the new read of its version; a gone version clears only its own card. BR7: a card
    // on the version that holds the mark now is a card on the default, so its choice and its reason end too (AC10).
    let nextCards = form.getValues("special_tests");
    const nextSpecialReads: Record<string, VersionReads[string]> = {};
    nextCards.forEach(({ sampling_standard_slug: slug }, index) => {
      if (!slug) return;
      const read = specialReadOf(slug);
      if (settleChoice(slug, live.lot.special_plan?.standard.slug, new Set(isSamplingVersionGone(read?.error) ? [slug] : [])) === "") {
        nextCards = clearSpecialChoice(nextCards, index);
        return;
      }
      const latest = read?.data ?? specialReads[slug];
      if (latest) nextSpecialReads[slug] = latest;
    });
    const specialChanged = values.has_special_tests && nextCards.some((card, index) =>
      specialTestPlan(live.lot.special_plan, card.sampling_standard_slug, nextSpecialReads, live.lot.slug).plan?.plan_key !== specialPlans[index]?.plan?.plan_key);
    choiceRun.current += 1;
    setPending(null);
    setFailedChoice(null);
    // A choice read that runs belongs to the plans before; a passing failure of a card stays with its retry (ui.md → States).
    specialRequests.current = {};
    setSpecialPending({});
    setChanged(nextPlan?.plan_key !== plan?.plan_key || nextPlan?.state !== plan?.state || live.lot.hold_qty !== confirmed?.lot.hold_qty || specialChanged);
    setReads(nextReads);
    setSpecialReads(nextSpecialReads);
    if (nextCards !== form.getValues("special_tests")) form.setValue("special_tests", nextCards);
    setConfirmed(live);
    setNeedsReview(false);
    if (standard !== values.standard) {
      form.setValue("standard", standard);
      form.setValue("standard_reason", "");
    }
    form.clearErrors();
    // The new plans can show the hidden cards of a restored draft, for example after a reversed HOLD: they confirm their versions now.
    const accepted = form.getValues();
    if (sendsSpecialTests(accepted, decisionContext(live.lot, live.item.unit.name, nextPlan, accepted.recheck))) confirmKept(live.lot.special_plan?.standard.slug);
  }

  const refusal = command.firstSendFailure ?? command.postReplayRejection;
  useEffect(() => {
    if (!refusal || !context || !command.acknowledge(refusal.key)) return;
    entries.resume();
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
      return;
    }
    if (isDecisionPlanFieldError(error)) form.setError("root", { type: "server", message: decisionReloadMessage });
    else showQCApiError(error, form.setError, decisionPathMapper(form.getValues(), context, apiErrorCode(error)));
    setRefusals((count) => count + 1);
    // The page keeps the dialog through that read, also when it fails for a moment (L472).
    // special-test-required BR9: the flag changed after the dialog opened, so the reload shows the lot with its tick locked.
    if (error.status === 409 || apiErrorCode(error) === "QC_SPECIAL_TEST_REQUIRED") void refreshPlans(onRefused());
  }, [refusal, command.acknowledge, onPlanChanged, onRefused, form]);

  function settle(result: Awaited<ReturnType<typeof command.submit>> | null, sentDraft: DecisionDraft, isCurrent: () => boolean) {
    if (!result?.sent || !isCurrent()) return;
    entries.clear();
    if (sentDraft.after === "close") onClose();
    else setMoving({ after: sentDraft.after, version: result.response.version, lot: sentDraft.row.lot.slug });
  }

  async function save() {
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
      const sentDraft: DecisionDraft = { row, values: entered, reads, specialReads,
        // BR13: a Hold ends the check. Its BA and its follow-up are on the page.
        after: result === "HOLD" ? "close" : result === "RECHECK" ? "stay" : result === "RELEASED" && !hasNext ? "final" : "close" };
      // L461: the request names the plan, the version, and the reason that the dialog showed.
      const payload = toDecisionCommand(entered, context,
        { lot_slug: row.lot.slug, lot_code: row.lot.lot_code, expected_lot_version: row.lot.version, expected_version: incoming.version },
        { sampling_plan_key: plan?.plan_key, ...(chosen && { sampling_standard_slug: entered.standard, sampling_reason: entered.standard_reason }) });
      // BR4, API4: the API refuses a text above its limit. Nothing is sent, the entries stay, and the message above "Simpan" names
      // the limit (DS-O04).
      if (decisionPayloadTooLarge(payload)) {
        form.setError("root", { type: "validate", message: DECISION_PAYLOAD_TOO_LARGE });
        setRefusals((count) => count + 1);
        return;
      }
      onDraft(sentDraft);
      setConfirmed(row);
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
    restored: entries.restored && dirty,
    /** The draft of the lot is not read yet: the form shows its loading state (full-inspection BR20). */
    opening,
    /** The entries of an earlier check are not used. */
    unused: entries.unused,
    /** The read of the draft failed, so the form opened empty. */
    draftFailed: entries.failed,
    /** "Cek lagi": the next check of the held lot (final-decision BR34). */
    startRecheck: () => openLot(live ?? row, undefined, "recheck"),
    /** "Putuskan tanpa hasil": the Release or the rejection of a HOLD that waits for its sort result (full-inspection BR10). `restart` goes back. */
    decideWithoutResult: () => openLot(live ?? row, undefined, "without-result"),
    /** "Mulai dari awal". */
    restart: () => { entries.clear(); openLot(row); },
    /** The fresh detail of the next check of the same lot loads. */
    moving: moving !== null,
    /** The held lot offers "Tolak seluruh lot" without its supplier batch: the choice is off and the `Alert` shows (BR43). */
    batchMissing,
    /** "Tolak seluruh lot" is chosen while it waits for the batch: the save is off. */
    rejectBlocked,
    batchAlert,
    /** "Muat Ulang" of the batch Alert: the refresh cycle of the dialog with the read of a refusal (BR43). */
    reloadBatch,
    /** A photo copy starts (+1) or ends (−1). */
    onPreparing: (change: 1 | -1) => setPreparing((count) => count + change),
    standard: {
      defaultStandard, value: values.standard, selectedName: reads[values.standard]?.standard.name, loading: pending !== null,
      readFailed: failedChoice !== null, choose: (picked: string) => void choose(picked), retry: () => { if (failedChoice !== null) void choose(failedChoice); },
    },
    /** The special test cards (special-test ui.md → Standar): the plan of each card, its version choice, and its read state. */
    special: {
      /** The plan of the Default Uji Khusus for the shown lot; null when no version holds the mark (BR7). */
      defaultPlan: specialDefault ?? null,
      plans: specialPlans,
      selectedName: (index: number) => specialReads[cards[index]?.sampling_standard_slug ?? ""]?.standard.name,
      choose: (index: number, picked: string) => chooseSpecial(index, picked),
      retry: (index: number) => {
        const failed = specialFailed[cardKeys.current[index] ?? -1];
        return failed === undefined ? Promise.resolve() : chooseSpecial(index, failed, true);
      },
      loading: (index: number) => specialPending[cardKeys.current[index] ?? -1] !== undefined,
      readFailed: (index: number) => specialFailed[cardKeys.current[index] ?? -1] !== undefined,
      /** "Keluarkan": call before the card leaves the form. */
      forget: forgetCard,
      /** The change of "Ada uji khusus": the tick shows the kept cards of a restored draft, so they confirm their versions. */
      onTick: (checked: boolean) => { if (checked) confirmKept(specialDefault?.standard.slug); },
    },
  };
}
export type IncomingDecisionForm = ReturnType<typeof useIncomingDecisionForm>;
