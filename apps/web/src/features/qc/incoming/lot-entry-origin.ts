import { z } from "zod";

// The entries of Cek Kuantitas and Cek Kualitas belong to one lot, one stage, and one HOLD (full-inspection BR8, BR10, BR13). Another
// user can save a HOLD or move it while a dialog is open or a draft waits, so the entries name their origin and one rule decides what
// passes on.

/** CHECK takes a new sample. FOLLOW_UP decides an open HOLD without a new sample. RESULT is the full inspection of an ordered HOLD. */
export const LotEntryOriginSchema = z.object({ lot: z.string(), stage: z.enum(["CHECK", "FOLLOW_UP", "RESULT"]), hold: z.string().nullable() });
/** `hold`: the open HOLD of the lot at the entry. A "Cek lagi" is a CHECK with the HOLD that it replaces. */
export type LotEntryOrigin = z.infer<typeof LotEntryOriginSchema>;

export type LotEntryFlags = {
  /** Absent in a draft from before the origin was kept. */
  origin?: LotEntryOrigin | undefined;
  recheck: boolean;
  without_result?: boolean | undefined;
};
/** `lot`: the slug of the lot. `hold`: the slug of its open HOLD. `ordered`: that HOLD waits for its full inspection. */
export type LotHoldState = { lot: string; hold: string | null; ordered: boolean };

/** The origin of entries that start now with these choices of the user. */
export function lotEntryOrigin({ recheck, without_result }: LotEntryFlags, { lot, hold, ordered }: LotHoldState): LotEntryOrigin {
  if (hold === null) return { lot, stage: "CHECK", hold };
  if (ordered) return { lot, stage: without_result ? "FOLLOW_UP" : "RESULT", hold };
  return { lot, stage: recheck ? "CHECK" : "FOLLOW_UP", hold };
}

export const isSameOrigin = (one: LotEntryOrigin | undefined, other: LotEntryOrigin): boolean =>
  one?.lot === other.lot && one.stage === other.stage && one.hold === other.hold;

/**
 * An older draft names no origin. Its key names the lot. Its flags leave open whether it was a first check or a follow-up, so it can only
 * be a check: a first check, or a "Cek lagi" of a plain HOLD. The form asks for its choice again.
 */
function originOf({ origin, recheck, without_result }: LotEntryFlags, { lot, hold, ordered }: LotHoldState): LotEntryOrigin | null {
  if (origin) return origin;
  if (without_result || (recheck && (hold === null || ordered))) return null;
  return { lot, stage: "CHECK", hold: recheck ? hold : null };
}

/**
 * Where entries go on the lot as it is now, or null when they belong to another lot or HOLD. The same stage keeps them, also when the
 * HOLD of a new check is gone and the lot waits for a check. For another stage of the same HOLD, the form decides what it takes.
 */
export function lotEntryStep(entries: LotEntryFlags, lot: LotHoldState): { from: LotEntryOrigin; to: LotEntryOrigin } | null {
  const from = originOf(entries, lot);
  if (from === null || from.lot !== lot.lot) return null;
  if (lot.hold === null) return from.stage === "CHECK" ? { from, to: { lot: lot.lot, stage: "CHECK", hold: null } } : null;
  return from.hold === lot.hold ? { from, to: lotEntryOrigin(entries, lot) } : null;
}
