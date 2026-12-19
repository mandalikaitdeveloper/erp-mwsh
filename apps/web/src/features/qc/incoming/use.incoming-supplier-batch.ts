import type { RequestQCIncomingSupplierBatchDTO } from "@erp/shared/qc/incoming/incoming.schema";
import * as incomingService from "./incoming.service";
import { useLotCommandRecovery, type LotCommandRecovery } from "./use.lot-command-recovery";

/** One save of "Ubah Terima Fisik": the changed lots with the batch that the dialog showed (final-decision api.md). */
export type SupplierBatchCommand = Omit<RequestQCIncomingSupplierBatchDTO, "idempotency_key">;
export type SupplierBatchRecovery = LotCommandRecovery<SupplierBatchCommand>;

// Refusals that the server gives only after its replay check, under the Incoming lock: a resend with one of them did not
// commit (FS12, L305). A field error (422 VALIDATION_ERROR) can come before that check, so it is not listed.
export const SUPPLIER_BATCH_POST_REPLAY_CODES = [
  "STALE_VERSION",
  "QC_STATE_INVALID",
  "QC_SUPPLIER_BATCH_DUPLICATE",
  "QC_SUPPLIER_BATCH_UNCHANGED",
] as const;

/**
 * The supplier batch write that the Incoming page owns, so its key and body outlive the dialog (FS10, FS12, L472). It
 * refreshes the scoped detail and invalidates the lists. It keeps no entries on the device, so no draft ends with it.
 */
export function useIncomingSupplierBatch(slug: string): SupplierBatchRecovery {
  return useLotCommandRecovery<SupplierBatchCommand>({
    slug,
    send: (target, command, idempotencyKey, isCurrent) => incomingService.updateSupplierBatches(target, command, idempotencyKey, isCurrent),
    postReplayCodes: SUPPLIER_BATCH_POST_REPLAY_CODES,
    savedTitle: () => "Batch supplier tersimpan",
    draftOf: () => null,
  });
}
