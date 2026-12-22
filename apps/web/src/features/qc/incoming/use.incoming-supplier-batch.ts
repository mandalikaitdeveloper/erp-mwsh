import { useRef, useState } from "react";
import type { RequestQCIncomingSupplierBatchDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { purchaseTrackingKeys } from "@/features/purchase/tracking/tracking.queries";
import { qcIssueKeys } from "../issue/issue.queries";
import * as incomingService from "./incoming.service";
import { useLotCommandRecovery, type LotCommandRecovery } from "./use.lot-command-recovery";

/**
 * One save of "Ubah Terima Fisik": the changed lots with the batch that the dialog showed, the real SJ number of an internal
 * one, or both (final-decision api.md). `display` is the stored number that its checked lots showed; the attempt keeps it for a
 * reopen, and the request never sends it (DS-M07).
 */
export type SupplierBatchCommand = Omit<RequestQCIncomingSupplierBatchDTO, "idempotency_key"> & { display?: { internal_batch_number: string } };
export type SupplierBatchRecovery = LotCommandRecovery<SupplierBatchCommand> & {
  /** A 409 STALE_VERSION waits for "Muat Ulang". The page keeps its data through a failed read meanwhile (L472). */
  stale: boolean;
  setStale: (stale: boolean) => void;
};

// Refusals that the server gives only after its replay check, under the Incoming lock: a resend with one of them did not
// commit (FS12, L305). A field error (422 VALIDATION_ERROR) can come before that check, so it is not listed.
export const SUPPLIER_BATCH_POST_REPLAY_CODES = [
  "STALE_VERSION",
  "QC_STATE_INVALID",
  "QC_SUPPLIER_BATCH_DUPLICATE",
  "QC_SUPPLIER_BATCH_UNCHANGED",
  // The internal batch number (final-decision api.md → Supplier batch request): another Incoming stores it, or this Incoming has another.
  "QC_INTERNAL_BATCH_TAKEN",
  "QC_INTERNAL_BATCH_FIXED",
  // The real SJ number (api.md → Goods without an SJ number, BR69): it equals the internal number, or its date is after the receipt.
  "QC_SJ_NUMBER_INTERNAL",
  "STOCK_DATE_INVALID",
] as const;

/** The toast of a save names what changed (ui.md → Unknown result, DS-M01). */
const savedTitleOf = ({ sj, lots }: SupplierBatchCommand): string => {
  if (!sj) return "Batch supplier tersimpan";
  return lots ? "Nomor SJ dan batch supplier tersimpan" : "Nomor SJ tersimpan";
};

/**
 * The supplier batch write that the Incoming page owns, so its key and body outlive the dialog (FS10, FS12, L472). It
 * refreshes the scoped detail and invalidates the lists. A replaced SJ number also shows in Goods Issue and PO Tracking, so a
 * confirmed replacement refreshes them (ui.md → Mark of an internal SJ number). It keeps no entries on the device, so no draft
 * ends with it.
 */
export function useIncomingSupplierBatch(slug: string): SupplierBatchRecovery {
  const [stale, setStale] = useState(false);
  // Whether the attempt that the commit confirms sends `sj`. One attempt runs at a time, so its last send names it.
  const replacesSj = useRef(false);
  const recovery = useLotCommandRecovery<SupplierBatchCommand>({
    slug,
    send: (target, { display: _display, ...command }, idempotencyKey, isCurrent) => {
      replacesSj.current = command.sj !== undefined;
      return incomingService.updateSupplierBatches(target, command, idempotencyKey, isCurrent);
    },
    postReplayCodes: SUPPLIER_BATCH_POST_REPLAY_CODES,
    savedTitle: savedTitleOf,
    draftOf: () => null,
    onCommit: (client) => {
      if (!replacesSj.current) return;
      void client.invalidateQueries({ queryKey: qcIssueKeys.all });
      void client.invalidateQueries({ queryKey: purchaseTrackingKeys.all });
    },
  });
  return { ...recovery, pending: recovery.pending || stale, stale, setStale };
}
