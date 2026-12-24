import { useEffect, useState } from "react";
import type { RequestQCIncomingCountCorrectionDTO, RequestQCIncomingCountDTO } from "@erp/shared/qc/incoming/incoming-count.schema";
import { invalidateItemStockCaches } from "@/features/warehouse/stock/stock/stock.queries";
import { invalidateRecommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { CountFormValues } from "./incoming-count-form.schema";
import { countLots, type CountLot } from "./incoming-count-forms";
import * as incomingCountService from "./incoming-count.service";
import { INCOMING_PURCHASE_KEYS } from "./use.incoming";
import { useLotCommandRecovery, type LotCommandRecovery } from "./use.lot-command-recovery";

/** "Simpan" closes the dialog. A Cek ulang stays on the lot. A Hold ends the check ("held"). */
export type AfterCount = "stay" | "held" | "close";

/** One save of Cek Kuantitas, or of Koreksi Hitung with a source count. A reopened dialog shows `values` again (DS-M07). */
export type CountCommand = {
  lot: { slug: string; lot_code: string };
  values: CountFormValues;
  /** "Kirim Ulang" ends like the save that lost its answer. */
  after: AfterCount;
  body: Omit<RequestQCIncomingCountDTO, "idempotency_key"> | Omit<RequestQCIncomingCountCorrectionDTO, "idempotency_key">;
};
export type CountRecovery = LotCommandRecovery<CountCommand> & {
  /**
   * The lot of the last send as the dialog showed it. The dialog shows it until the answer is sure, also after a reopen (DS-M07). It stays
   * out of the payload, because a fresh read of an unchanged lot must not end the key of an unchanged save (FS10).
   */
  sentLot: CountLot | null;
  onSend: (lot: CountLot) => void;
};

// The count and its correction raise these codes after their replay check, below the lock of the PO: a resend with one of
// them did not commit (FS12). A field error (422 VALIDATION_ERROR) can come before that check, so it is not listed.
export const COUNT_POST_REPLAY_CODES = [
  "QC_STATE_INVALID",
  "STALE_VERSION",
  "QC_RECHECK_LIMIT",
  "QC_LOT_ALREADY_COUNTED",
  "QC_DOWNSTREAM_EXISTS",
  // "Hitung 100%" (full-inspection api.md → Lost answers).
  "QC_FULL_INSPECTION_NOT_OFFERED",
  "QC_COUNT_CONFIRMATION_REQUIRED",
  "QC_FG_QTY_NOT_WHOLE",
  "STOCK_INSUFFICIENT",
  "STOCK_WAREHOUSE_FROZEN",
] as const;

/** The count and the correction share one attempt, so the page never sends two writes of the quantity at once. */
export function useIncomingCountCommand(slug: string): CountRecovery {
  const [sentLot, onSend] = useState<CountLot | null>(null);
  const recovery = useLotCommandRecovery<CountCommand>({
    slug,
    send: (target, { body }, idempotency_key, isCurrent) => "correction_kind" in body
      ? incomingCountService.correctCount(target, { ...body, idempotency_key }, isCurrent)
      : incomingCountService.count(target, { ...body, idempotency_key }, isCurrent),
    postReplayCodes: COUNT_POST_REPLAY_CODES,
    savedTitle: ({ lot }) => `Hitungan ${lot.lot_code} tersimpan`,
    draftOf: ({ lot, body }) => ("correction_kind" in body ? null : { form: "count", lot: lot.slug }),
    // A count changes the supplier coverage of the PO, so the open PO quantity of a Recommendation unit, and the RM stock (BR16, BR22).
    onCommit: (client) => {
      for (const queryKey of INCOMING_PURCHASE_KEYS) void client.invalidateQueries({ queryKey });
      void invalidateRecommendationQueries(client);
      void invalidateItemStockCaches(client);
    },
  });
  return { ...recovery, sentLot, onSend };
}

/** What the page opens: the count, or the correction of one stored count. */
export type CountTarget = { kind: "COUNT"; lotSlug?: string } | { kind: "CORRECTION"; sourceSlug: string; lotSlug: string };

/** The count state that the Incoming page owns, so it outlives its dialogs (L472). */
export function useIncomingCountPart(slug: string) {
  const recovery = useIncomingCountCommand(slug);
  const [target, setTarget] = useState<CountTarget | null>(null);
  const [finished, setFinished] = useState<string | null>(null);
  const attempt = recovery.command.attempt;
  const kept = attempt?.payload;
  return {
    recovery,
    target,
    /** A kept attempt opens its own dialog, whatever the user chose (DS-M07). */
    open: (chosen: CountTarget) => {
      // FS10: a new open without a kept attempt starts with a new key, also after a sure refusal.
      if (!kept) recovery.command.discard();
      setTarget(!kept ? chosen : "correction_kind" in kept.body
        ? { kind: "CORRECTION", sourceSlug: kept.body.source_event_slug, lotSlug: kept.lot.slug } : { kind: "COUNT" });
    },
    close: () => setTarget(null),
    /** Closes the dialog after a saved count of this lot. A correction only closes it. */
    finish: (lotSlug: string) => {
      setTarget(null);
      setFinished(lotSlug);
    },
    finished,
    clearFinished: () => setFinished(null),
    /** The result of a save is not known: the page offers no other write of the Incoming until it is. */
    uncertain: attempt?.replay ?? false,
  };
}
export type IncomingCountPart = ReturnType<typeof useIncomingCountPart>;

/**
 * After the count of the last lot that waits for one the user goes on with "Keputusan Akhir" when the quality check of that lot is done too
 * (final-decision BR28). It waits for the fresh Incoming, because the decision takes its lots from it. A failed read ends the wait: the page then shows "Muat Ulang" and the normal buttons.
 */
export function useAfterLastCount({ finished, clearFinished, recovery }: IncomingCountPart, incoming: ResponseQCIncomingDTO, next: (lotSlug: string) => void) {
  const lots = countLots(incoming);
  const failed = recovery.saved === "failed";
  const fresh = recovery.saved === null && lots.some((lot) => lot.slug === finished && !lot.countable);
  useEffect(() => {
    if (finished === null || !(failed || fresh)) return;
    clearFinished();
    if (fresh && !lots.some((lot) => lot.countable && !lot.hold)) next(finished);
  });
}
