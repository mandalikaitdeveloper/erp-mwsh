import { useEffect, useRef, useState } from "react";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { readDraft, removeDraft, writeDraft } from "@/lib/draft-store";

const WRITE_DELAY_MS = 300;

export type QCDraftForm = "count" | "quality" | "final";
/** One draft per account, form, and lot. */
export const qcDraftKey = (account: string, form: QCDraftForm, lot: string): string => `qc:${account}:${form}:${lot}`;

/** The last change of each key that still runs. */
const running = new Map<string, Promise<unknown>>();
const afterChanges = <R>(key: string, run: () => Promise<R>): Promise<R> => running.get(key)?.then(run) ?? run();
/** The changes of one key run in their order, so a removal also ends a write that was on its way. */
function change(key: string, run: () => Promise<boolean>): Promise<boolean> {
  const next = afterChanges(key, run);
  running.set(key, next);
  void next.then(() => { if (running.get(key) === next) running.delete(key); });
  return next;
}
/** Removes the draft of a confirmed save. */
export const removeQCDraft = (key: string): Promise<boolean> => change(key, () => removeDraft(key));

/**
 * The shown entries of a visit.
 * clean: the user typed nothing that must stay. typed: not in the storage yet. stored: in the storage.
 * sent: a save runs or its answer is unknown, so nothing is written until `resume`. ended: a save or a clear ended them for good.
 */
type Phase = "clean" | "typed" | "stored" | "sent" | "ended";
/** One key from its open to its close or lot change. The same lot later is a new visit. */
type Visit<T> = {
  readonly key: string;
  phase: Phase;
  shown: { text: string; values: T; dirty: boolean };
  /** The storage holds entries of this visit, so an emptied form removes them. */
  held: boolean;
  /** The read has not ended, and it can still fill the form. The form takes no entry, and nothing is written (full-inspection BR20). */
  opening: boolean;
  /** The stored draft of another stage of this lot. It stays stored until the user types, saves, or starts again. */
  resting: T | null;
  /** False after a read or a write that failed. */
  available: boolean;
  closed: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
};

/** What the form shows about the storage. Null until the form opens. */
type DraftView = {
  key: string;
  kept: boolean;
  restored: boolean;
  /** Entries of another stage or check wait in the storage, or were in the form until now. */
  unused: boolean;
  /** The read that opened the form failed. */
  failed: boolean;
};

type QCDraftOptions<T extends object> = {
  form: QCDraftForm;
  /** The lot of the form. Null: this form keeps no draft. */
  lot: string | null;
  values: T;
  /** The values differ from the start of the form. A form at its start has no draft. */
  dirty: boolean;
  /** A save has an unknown result: the page shows its entries, so the draft waits. */
  paused: boolean;
  /** A save runs. */
  sending: boolean;
  parse: (value: unknown) => T | null;
  /** The draft on the lot as it is now, or null when it belongs to another stage: then it stays stored. Default: the draft as it is. */
  fit?: (stored: T) => T | null;
  onRestore: (values: T) => void;
  /** The form opens without the stored draft, because `fit` refused it. */
  onUnused?: () => void;
};

/**
 * The entries of one lot form that stay on this device (final-decision BR21): per account, form, and lot. They are written
 * 300 ms after the last change, when a save starts, and at a close. While `opening`, the form shows its loading state and takes no
 * entry, so nothing is written before the read ends (full-inspection BR20). Call `clear` after a save and `resume` after a sure refusal.
 * Without storage `kept` stays false, so the form asks before it drops entries.
 */
export function useQCDraft<T extends object>({ form, lot, values, dirty, paused, sending, parse, fit = (stored) => stored, onRestore, onUnused }: QCDraftOptions<T>) {
  const account = useAtomValue(currentUserAtom)?.id;
  const key = lot && account ? qcDraftKey(account, form, lot) : null;
  const [read, setRead] = useState<DraftView | null>(null);
  const latest = useRef({ dirty, fit, onRestore, onUnused });
  latest.current = { dirty, fit, onRestore, onUnused };
  const active = useRef<Visit<T> | null>(null);
  const text = JSON.stringify(values);
  /** Opens the form, or changes what an open form shows. */
  const show = (view: Partial<Omit<DraftView, "key">>) => {
    if (key) setRead((now) => ({ kept: false, restored: false, unused: false, failed: false, ...(now?.key === key && now), ...view, key }));
  };

  /** Brings the storage in line with the shown entries: typed ones go in, and an emptied form takes its draft out. */
  const settle = (visit: Visit<T>) => {
    clearTimeout(visit.timer);
    const writes = visit.phase === "typed";
    if (visit.opening || !visit.available || !(writes || (visit.phase === "clean" && visit.held))) return;
    const entries = visit.shown.values;
    if (writes) visit.phase = "stored";
    visit.held = writes;
    visit.resting = null;
    void change(visit.key, () => (writes ? writeDraft(visit.key, entries) : removeDraft(visit.key))).then((stored) => {
      if (stored) return;
      visit.available = false;
      if (!visit.closed) setRead((now) => now && { ...now, kept: false });
    });
  };
  const settleLater = (visit: Visit<T>) => {
    clearTimeout(visit.timer);
    visit.timer = setTimeout(() => settle(visit), WRITE_DELAY_MS);
  };

  useEffect(() => {
    if (key === null) return;
    const visit: Visit<T> = {
      key, phase: "clean", shown: { text, values, dirty }, held: false, opening: true, resting: null, available: true, closed: false, timer: undefined,
    };
    active.current = visit;
    void afterChanges(key, () => readDraft(key, parse)).then(({ available, value }) => {
      if (visit.closed) return;
      if (!available) visit.available = false;
      const opens = visit.opening;
      const waits = value !== null && opens && !latest.current.dirty;
      const fitting = waits ? latest.current.fit(value) : null;
      visit.opening = false;
      if (fitting) {
        visit.held = true;
        latest.current.onRestore(fitting);
      } else if (waits) {
        visit.resting = value;
        latest.current.onUnused?.();
      }
      show(opens ? { kept: visit.available, restored: fitting !== null, unused: visit.resting !== null, failed: !available } : { kept: visit.available });
    });
    return () => {
      settle(visit);
      visit.closed = true;
      active.current = null;
      setRead(null);
    };
  }, [key]);

  useEffect(() => {
    const visit = active.current;
    if (!visit) return;
    const before = visit.shown;
    visit.shown = { text, values, dirty };
    const locked = visit.phase === "sent" || visit.phase === "ended";
    if (before.text !== text || (before.dirty !== dirty && !locked)) visit.phase = paused ? "sent" : dirty ? "typed" : "clean";
    if (!paused && !sending) return settleLater(visit);
    settle(visit);
    if (visit.phase !== "ended") visit.phase = "sent";
    // The sent entries are the ones to show, so this form waits for no read.
    if (visit.opening || paused) show({ restored: false });
    visit.opening = false;
  }, [key, text, dirty, paused, sending]);

  const clear = () => {
    const visit = active.current;
    if (visit && visit.key === key) {
      clearTimeout(visit.timer);
      Object.assign(visit, { phase: "ended", held: false, opening: false, resting: null } satisfies Partial<Visit<T>>);
      show({ restored: false, unused: false });
    }
    if (key) void removeQCDraft(key);
  };
  /** Call it when the server refused the sent entries for sure: they are a draft again. */
  const resume = () => {
    const visit = active.current;
    if (!visit || visit.phase === "ended") return;
    visit.phase = visit.shown.dirty ? "typed" : "clean";
    if (visit.shown.dirty) visit.held = true;
    settleLater(visit);
  };
  /**
   * The lot left the stage of the shown entries, and the form starts again. Typed entries wait in the storage for their stage.
   * Without them, a waiting draft that fits the new stage comes back: the caller shows it.
   */
  const changeStage = (): T | null => {
    const visit = active.current;
    // The read fits the draft to the stage of its end.
    if (!visit || visit.opening) return null;
    settle(visit);
    const shows = visit.shown.dirty && visit.phase !== "clean" && visit.phase !== "ended";
    if (shows) {
      visit.resting = visit.shown.values;
      visit.shown = { ...visit.shown, dirty: false };
      visit.phase = "clean";
      visit.held = false;
    }
    const fitting = shows || !visit.resting ? null : fit(visit.resting);
    if (fitting) {
      visit.resting = null;
      visit.held = true;
    }
    show({ restored: fitting !== null, unused: visit.resting !== null });
    return fitting;
  };
  const own = read?.key === key ? read : null;
  return {
    /** The read has not ended: the form shows its loading state (full-inspection BR20). A form that shows a sent save does not wait for it. */
    opening: key !== null && own === null,
    /** The entries survive a close, so the form closes without a question. */
    kept: own !== null && own.kept && !paused,
    /** The form shows the entries of an earlier visit. */
    restored: own?.restored ?? false,
    /** Entries of another stage or check are not used. The first new entry takes their place in the storage. */
    unused: own?.unused ?? false,
    /** The entries of an earlier visit could not be read, so the form opened empty. */
    failed: own?.failed ?? false,
    clear,
    resume,
    changeStage,
  };
}
export type QCDraft = ReturnType<typeof useQCDraft>;
