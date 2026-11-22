import type { Prisma, StockDocumentSequenceType } from "@prisma/client";
import prisma from "../config/prisma.js";
import { ConflictError } from "./errors.js";

/**
 * Monthly sequence per prefix (#135): PREFIX-YYYYMM-NNNNN.
 * One statement allocates the number. Without a client it commits on its own, before the caller's
 * transaction, so a slow posting never blocks the numbers of other documents. A caller that rolls back
 * after this call leaves a gap; document_number @unique still guards the value.
 * The month is the UTC month. A caller that counts in another time zone (the warehouse transfer, Jakarta)
 * passes its own `YYYYMM` key.
 */
export async function nextStockDocumentNumber(
    prefix: StockDocumentSequenceType,
    client: Prisma.TransactionClient = prisma,
    month?: string,
): Promise<string> {
    const now = new Date();
    const periodKey = month ?? `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    const [row] = await client.$queryRaw<Array<{ sequence_value: number }>>`
        INSERT INTO stock_document_sequences (document_type, period_key, next_value, updated_at)
        VALUES (${prefix}::"StockDocumentSequenceType", ${periodKey}, 2, NOW() AT TIME ZONE 'UTC')
        ON CONFLICT (document_type, period_key)
        DO UPDATE SET next_value = stock_document_sequences.next_value + 1, updated_at = NOW() AT TIME ZONE 'UTC'
        WHERE stock_document_sequences.next_value <= 99999
        RETURNING next_value - 1 AS sequence_value
    `;
    if (!row) throw new ConflictError("Nomor dokumen bulanan sudah habis", "STOCK_DOCUMENT_SEQUENCE_EXHAUSTED");
    return `${prefix}-${periodKey}-${String(row.sequence_value).padStart(5, "0")}`;
}
