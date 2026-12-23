import type { SupplierSource } from "@prisma/client";
import { ValidationError } from "../../../../../lib/errors.js";
import { isPrismaUniqueViolationOn } from "../../../../../lib/prisma-errors.js";
import type { QCClient } from "../../internal/qc.shared.js";
import { QC_SUPPLIER_BATCH_MAX_LENGTH } from "../incoming.schema.js";

// The internal batch number of an Incoming (final-decision BR57–BR59, I18, I19; flow.md → Internal batch number). The receive and
// the batch change run the check and the store under the Incoming row lock, after the replay check, and before the number
// sequences. The suggestion read takes no lock.

/** The unique index of I18; a write that loses a race against another Incoming fails on it. */
const INTERNAL_BATCH_UNIQUE_KEY = "qc_incomings_internal_batch_number_key";

/** 400 at the field: another Incoming stores this number (BR59, api.md → New error codes). */
export const internalBatchTaken = (number: string): ValidationError => {
    const message = `Nomor ${number} sudah dipakai`;
    return new ValidationError(message, [{ path: ["internal_batch_number"], message }], 400, "QC_INTERNAL_BATCH_TAKEN");
};

/**
 * 400 at the field: a batch change sends another number than the one the Incoming stores (BR57, I19, api.md → Supplier batch request).
 * The label is "Nomor internal" (BR64).
 */
export const internalBatchFixed = (stored: string): ValidationError => {
    const message = `Nomor internal Incoming ini sudah ${stored}`;
    return new ValidationError(message, [{ path: ["internal_batch_number"], message }], 400, "QC_INTERNAL_BATCH_FIXED");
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

const SOURCE_CODE: Record<SupplierSource, string> = { IMPORT: "IMP", LOCAL: "LCL" };

/** The head `SJ-<YYMM>-<IMP|LCL>-` of a business date `YYYY-MM-DD` and a PO supplier source (BR58). */
export const internalBatchHead = (source: SupplierSource, businessDate: string): string =>
    `SJ-${businessDate.slice(2, 4)}${businessDate.slice(5, 7)}-${SOURCE_CODE[source]}-`;

/**
 * The next number of a head (BR58, flow.md → Internal batch number, "Suggestion"). One aggregate over the stored numbers that are
 * the head followed by digits only, read as `numeric`, so a suffix of any length counts exactly and `0009` counts as 9. The suffix
 * is padded to 3 digits or more. Null when the next number would pass the field length. No lock and no write: it reserves nothing (W17).
 */
export async function suggestInternalBatch(client: QCClient, head: string): Promise<string | null> {
    const [row] = await client.$queryRaw<Array<{ next: string }>>`
        SELECT (COALESCE(MAX(substr(internal_batch_number, ${head.length + 1}::int)::numeric), 0) + 1)::text AS next
        FROM qc_incomings
        WHERE left(internal_batch_number, ${head.length}::int) = ${head}
          AND substr(internal_batch_number, ${head.length + 1}::int) ~ '^[0-9]+$'`;
    const number = `${head}${(row?.next ?? "1").padStart(3, "0")}`;
    // The field length of the batch fields (BR57, `qc_incomings.internal_batch_number` VARCHAR(100)).
    return number.length > QC_SUPPLIER_BATCH_MAX_LENGTH ? null : number;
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
