// S1 (A02) edge segment of the draft flexibility track be-supplier (docs/plans/2026-12-29-purchase-draft-flexibility.md, N5).
// Add the edges that this track adds, and the change of the covered-import total that it makes through a new or an old
// edge, in the same commit as the import. Only this track edits this file.
import type { S1EdgeSegment } from "./s1-allowed-edges.js";

// No change yet.
export const S1_EDGES_PU2_BE_SUPPLIER: S1EdgeSegment = { track: "pu2-be-supplier", edges: [], coveredImportChange: 0 };
