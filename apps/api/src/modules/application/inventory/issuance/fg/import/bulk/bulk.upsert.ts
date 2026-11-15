import { applyIssuanceImport, chunkArray, type BulkIssuanceRow, type IssuanceBulkResult } from "../../../internal/issuance-bulk.shared.js";

// Plan T8: the shared item_issuances writer, locked per chunk (IM4); the FG menu needs the active FG role.
export { chunkArray };
export type BulkFGIssuanceRow = BulkIssuanceRow;
export type FGIssuanceBulkResult = IssuanceBulkResult;

export const applyFGIssuanceImport = (rows: BulkFGIssuanceRow[], actorEmail: string): Promise<FGIssuanceBulkResult> =>
    applyIssuanceImport(rows, actorEmail, "FG");
