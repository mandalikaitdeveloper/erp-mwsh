// S1 (A02) edge segment of the transaction control track be-basis (docs/plans/2026-12-29-purchase-transaction-control.md, N4).
// Add the edges that this track adds, and the change of the covered-import total that it makes through a new or an old
// edge, in the same commit as the import. Only this track edits this file.
import type { S1EdgeSegment } from "./s1-allowed-edges.js";

// No change yet.
export const S1_EDGES_PU3_BE_BASIS: S1EdgeSegment = { track: "pu3-be-basis", edges: [], coveredImportChange: 0 };
