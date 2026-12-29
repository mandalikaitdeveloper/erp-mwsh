// S1 (A02) edge segment of the transaction control track be-return-revise (docs/plans/2026-12-29-purchase-transaction-control.md, N4).
// Add the edges that this track adds, and the change of the covered-import total that it makes through a new or an old
// edge, in the same commit as the import. Only this track edits this file.
import type { S1EdgeSegment } from "./s1-allowed-edges.js";

// T45: `recommendation-approval.draft-adjust.shared.ts` imports `removeDraftInTransaction` (deleted-draft) and the PU2 draft action helpers
// `writeUnitEvents`, `recomputeDraft`, and `assertWorkOrderSumsUnchanged` (draft-action) through existing edges: three new covered imports.
export const S1_EDGES_PU3_BE_RETURN_REVISE: S1EdgeSegment = { track: "pu3-be-return-revise", edges: [], coveredImportChange: 3 };
