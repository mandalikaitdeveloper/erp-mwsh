import type { Prisma } from "@prisma/client";
import { ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { hashRequest, IDEMPOTENCY_CONFLICT_MESSAGE } from "../../../../../lib/idempotency.js";
import { readSalesImportDetail } from "./outlet-sales-read.shared.js";
import type { RequestCancelItemStockSalesImportDTO, ResponseItemStockSalesImportDTO } from "./outlet-sales.schema.js";

// Cancel helpers of the S7g sales import (flow.md → S7g → Cancel; README BR93; S11). The module client is passed in, so the service
// stays the only file that imports config/prisma (arch D1).

export type SalesImportCancelActor = { id: string; email: string };

// The idempotency scope per actor: the same key from another actor is a new request. The column holds 64 characters; this is 24 + 36.
export const salesImportCancelScope = (actorId: string): string => `ITEM_STOCK_SALES_CANCEL:${actorId}`;

export const SALES_IMPORT_CANCEL_REASON = "Batal impor penjualan";

export const salesImportNotFound = () => new NotFoundError("Impor penjualan tidak ditemukan", "SALES_IMPORT_NOT_FOUND");
export const salesImportCancelled = () => new ConflictError("Impor penjualan sudah dibatalkan", "SALES_IMPORT_CANCELLED");
export const salesImportStale = () => new ConflictError("Versi impor sudah berubah, muat ulang data", "STALE_VERSION");
export const salesImportIdempotencyConflict = () => new ConflictError(IDEMPOTENCY_CONFLICT_MESSAGE, "IDEMPOTENCY_CONFLICT");

type ReplayClient = Pick<Prisma.TransactionClient, "itemStockSalesImport" | "itemStockSalesImportLine" | "$queryRaw">;

// The payload that a cancel key stands for: the import, the version, and the trimmed reason. Stored with the cancel (S11).
export const salesImportCancelRequestHash = (slug: string, body: RequestCancelItemStockSalesImportDTO): string =>
    hashRequest(["item-stock-sales-import-cancel", slug, body.expected_version, body.reason.trim()]);

/**
 * The stored result of an earlier cancel with the same key (S11). The cancel stores its request hash in the same transaction. The same
 * key with another hash (another import, reason, or version) is `409 IDEMPOTENCY_CONFLICT`. Null when no cancel used the key.
 */
export async function findSalesImportCancelReplay(
    client: ReplayClient,
    scope: string,
    key: string,
    slug: string,
    requestHash: string,
): Promise<ResponseItemStockSalesImportDTO | null> {
    const stored = await client.itemStockSalesImport.findFirst({
        where: { cancel_idempotency_scope: scope, cancel_idempotency_key: key },
        select: { slug: true, cancel_request_hash: true },
    });
    if (!stored) return null;
    if (stored.cancel_request_hash !== requestHash) throw salesImportIdempotencyConflict();
    const detail = await readSalesImportDetail(client, stored.slug);
    if (!detail) throw salesImportNotFound();
    return detail;
}
