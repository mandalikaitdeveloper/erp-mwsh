import { useEffect, useRef, useState } from "react";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { readDraft, removeDraft, writeDraft } from "@/lib/draft-store";

const WRITE_DELAY_MS = 300;

export type QCDraftForm = "count" | "quality" | "final";
/** One draft per account, form, and lot. */
export const qcDraftKey = (account: string, form: QCDraftForm, lot: string): string => `qc:${account}:${form}:${lot}`;

type QCDraftOptions<T extends object> = {
  form: QCDraftForm;
  /** The lot of the form. Null: this form keeps no draft. */
  lot: string | null;
  values: T;
  /** The values differ from the start of the form. A form at its start has no draft. */
  dirty: boolean;
  /** A save has an unknown result: the page shows its entries, so the draft waits. */
  paused: boolean;
  parse: (value: unknown) => T | null;
  onRestore: (values: T) => void;
};

/**
 * The entries of one lot form that stay on this device (final-decision BR21): per account, form, and lot. They are written
 * 300 ms after the last change and at a close. Call `clear` after a save. Without storage `kept` stays false, so the form asks
 * before it drops entries.
 */
export function useQCDraft<T extends object>({ form, lot, values, dirty, paused, parse, onRestore }: QCDraftOptions<T>) {
  const account = useAtomValue(currentUserAtom)?.id;
  const key = lot && account ? qcDraftKey(account, form, lot) : null;
  const [read, setRead] = useState<{ key: string; kept: boolean; restored: boolean } | null>(null);
  const latest = useRef({ dirty, onRestore });
  latest.current = { dirty, onRestore };
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; run: () => void } | null>(null);
  // The entries that a save or "Mulai dari awal" ended. They stay in the form for a moment and must not come back.
  const ended = useRef<string | null>(null);

  const cancel = () => {
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
  };

  const active = key !== null && !paused;
  useEffect(() => {
    if (!active) return;
    let current = true;
    void readDraft(key, parse).then(({ available, value }) => {
      if (!current) return;
      const restored = value !== null && !latest.current.dirty;
      if (restored) latest.current.onRestore(value);
      setRead({ key, kept: available, restored });
    });
    return () => {
      current = false;
      const write = pending.current;
      cancel();
      write?.run();
    };
  }, [active, key]);

  const own = read?.key === key ? read : null;
  const ready = active && own !== null && own.kept;
  const text = JSON.stringify(values);
  useEffect(() => {
    if (!ready || ended.current === text) return;
    ended.current = null;
    const run = () => {
      pending.current = null;
      void (dirty ? writeDraft(key, values) : removeDraft(key)).then((stored) => {
        if (!stored) setRead((now) => (now?.key === key ? { ...now, kept: false } : now));
      });
    };
    cancel();
    pending.current = { timer: setTimeout(run, WRITE_DELAY_MS), run };
  }, [ready, text, dirty]);

  const clear = () => {
    cancel();
    ended.current = text;
    setRead((now) => now && { ...now, restored: false });
    if (key) void removeDraft(key);
  };
  return {
    /** The entries survive a close, so the form closes without a question. */
    kept: ready,
    /** The form shows the entries of an earlier visit. */
    restored: own?.restored ?? false,
    clear,
  };
}
export type QCDraft = ReturnType<typeof useQCDraft>;
