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
  /** The read can still fill the form: nothing was sent, written, or cleared. */
  fillable: boolean;
  /** The stored draft of another stage of this lot. It stays stored until the user types, saves, or starts again. */
  resting: T | null;
  /** False after a read or a write that failed. */
  available: boolean;
  closed: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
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
};

/**
 * The entries of one lot form that stay on this device (final-decision BR21): per account, form, and lot. They are written
 * 300 ms after the last change, when a save starts, and at a close, also when the read of the storage has not ended. Call `clear`
 * after a save and `resume` after a sure refusal. Without storage `kept` stays false, so the form asks before it drops entries.
 */
export function useQCDraft<T extends object>({ form, lot, values, dirty, paused, sending, parse, fit = (stored) => stored, onRestore }: QCDraftOptions<T>) {
  const account = useAtomValue(currentUserAtom)?.id;
  const key = lot && account ? qcDraftKey(account, form, lot) : null;
  const [read, setRead] = useState<{ key: string; kept: boolean; restored: boolean } | null>(null);
  const latest = useRef({ dirty, fit, onRestore });
  latest.current = { dirty, fit, onRestore };
  const active = useRef<Visit<T> | null>(null);
  const text = JSON.stringify(values);
  const setRestored = (restored: boolean) => setRead((now) => (now && now.restored !== restored ? { ...now, restored } : now));

  /** Brings the storage in line with the shown entries: typed ones go in, and an emptied form takes its draft out. */
  const settle = (visit: Visit<T>) => {
    clearTimeout(visit.timer);
    const writes = visit.phase === "typed";
    if (!visit.available || !(writes || (visit.phase === "clean" && visit.held))) return;
    const entries = visit.shown.values;
    if (writes) visit.phase = "stored";
    visit.held = writes;
    visit.fillable = false;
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
      key, phase: "clean", shown: { text, values, dirty }, held: false, fillable: true, resting: null, available: true, closed: false, timer: undefined,
    };
    active.current = visit;
    void afterChanges(key, () => readDraft(key, parse)).then(({ available, value }) => {
      if (visit.closed) return;
      if (!available) visit.available = false;
      const waits = value !== null && visit.fillable && !latest.current.dirty;
      const fitting = waits ? latest.current.fit(value) : null;
      visit.fillable = false;
      if (fitting) {
        visit.held = true;
        latest.current.onRestore(fitting);
      } else if (waits) visit.resting = value;
      setRead({ key, kept: visit.available, restored: fitting !== null });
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
    visit.fillable = false;
    if (paused) setRestored(false);
  }, [key, text, dirty, paused, sending]);

  const clear = () => {
    const visit = active.current;
    if (visit && visit.key === key) {
      clearTimeout(visit.timer);
      Object.assign(visit, { phase: "ended", held: false, fillable: false, resting: null } satisfies Partial<Visit<T>>);
      setRestored(false);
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
    if (!visit) return null;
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
    setRestored(fitting !== null);
    return fitting;
  };
  const own = read?.key === key ? read : null;
  return {
    /** The entries survive a close, so the form closes without a question. */
    kept: own !== null && own.kept && !paused,
    /** The form shows the entries of an earlier visit. */
    restored: own?.restored ?? false,
    clear,
    resume,
    changeStage,
  };
}
export type QCDraft = ReturnType<typeof useQCDraft>;
