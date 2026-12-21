import { ValidationError } from "../../../../../lib/errors.js";
import { isPrismaUniqueViolationOn } from "../../../../../lib/prisma-errors.js";
import type { QCClient } from "../../internal/qc.shared.js";

// The internal batch number of an Incoming (final-decision BR57, BR59, I18, I19; flow.md → Internal batch number). The receive and
// the batch change run these helpers under the Incoming row lock, after the replay check, and before the number sequences.

/** The unique index of I18; a write that loses a race against another Incoming fails on it. */
const INTERNAL_BATCH_UNIQUE_KEY = "qc_incomings_internal_batch_number_key";

/** 400 at the field: another Incoming stores this number (BR59, api.md → New error codes). */
export const internalBatchTaken = (number: string): ValidationError => {
    const message = `Nomor ${number} sudah dipakai`;
    return new ValidationError(message, [{ path: ["internal_batch_number"], message }], 400, "QC_INTERNAL_BATCH_TAKEN");
};

/**
 * Refuses a number that another Incoming stores. The advisory lock on the number serializes two requests with one number, so the
 * read after it sees a committed winner (flow.md step 2). Call it after the Incoming lock, before any write of the request.
 */
export async function assertInternalBatchFree(tx: QCClient, incomingId: string, number: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`qc-internal-batch:${number}`}))`;
    const owner = await tx.qCIncoming.findFirst({ where: { internal_batch_number: number, id: { not: incomingId } }, select: { id: true } });
    if (owner) throw internalBatchTaken(number);
}

/** Stores the number on the Incoming before its lots (I19, I20). A writer without the advisory lock still meets the index (N4). */
export async function storeInternalBatch(tx: QCClient, incomingId: string, number: string): Promise<void> {
    try {
        await tx.qCIncoming.update({ where: { id: incomingId }, data: { internal_batch_number: number } });
    } catch (err) {
        if (isPrismaUniqueViolationOn(err, INTERNAL_BATCH_UNIQUE_KEY)) throw internalBatchTaken(number);
        throw err;
    }
}
