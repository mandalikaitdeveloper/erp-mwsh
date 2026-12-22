import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { isReceiptCorrected } from "./incoming-count-forms";
import { decisionContext, type DecisionLotRow, type IncomingLot } from "./incoming-decision-forms";

/**
 * What the Berita Acara of a HOLD still allows. OPEN: every action. ENDED: a later check replaced the HOLD, so its signed files stay
 * as they are, and its texts can still change (form-templates BR7). CORRECTED: the HOLD or its receipt was corrected, so only the
 * print stays (form-templates BR8).
 */
export type BaState = "OPEN" | "ENDED" | "CORRECTED";

export function baStateOf(lot: IncomingLot, hold: { reversed: boolean }, open: boolean): BaState {
  if (hold.reversed || isReceiptCorrected(lot)) return "CORRECTED";
  return open ? "OPEN" : "ENDED";
}

/** A quality HOLD with its lot, as the detail shows them now. */
export type PresentQualityHold = DecisionLotRow & { hold: IncomingLot["decisions"][number]; state: BaState };

/**
 * The follow-up keeps its lot with the entries of the user, and that lot can be older than the detail. The BA must not be: a
 * corrected HOLD prints "DIBATALKAN" (form-templates BR8, AC10).
 */
export function presentQualityHold(incoming: ResponseQCIncomingDTO, lotSlug: string, holdSlug: string): PresentQualityHold | undefined {
  for (const item of incoming.items ?? []) {
    const lot = item.lots.find(({ slug }) => slug === lotSlug);
    const hold = lot?.decisions.find(({ slug }) => slug === holdSlug);
    if (lot && hold) return { item, lot, hold, state: baStateOf(lot, hold, decisionContext(lot, item.rm.uom, lot.sampling_plan).hold?.slug === holdSlug) };
  }
  return undefined;
}
