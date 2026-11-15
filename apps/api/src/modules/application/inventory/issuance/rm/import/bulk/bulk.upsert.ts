import { applyIssuanceImport, chunkArray, type BulkIssuanceRow, type IssuanceBulkResult } from "../../../internal/issuance-bulk.shared.js";

// Plan T8: the shared item_issuances writer, locked per chunk (IM4); the RM menu needs the active RM role
// and `is_others`, and a fractional quantity is refused for an item with the FG role (IM9).
export { chunkArray };
export type BulkRMIssuanceRow = BulkIssuanceRow;
export type RMIssuanceBulkResult = IssuanceBulkResult;

export const applyRMIssuanceImport = (rows: BulkRMIssuanceRow[], actorEmail: string): Promise<RMIssuanceBulkResult> =>
    applyIssuanceImport(rows, actorEmail, "RM");
