// S1 (A02) edge segment of the draft flexibility track be-basis (docs/plans/2026-12-29-purchase-draft-flexibility.md, N5).
// Add the edges that this track adds, and the change of the covered-import total that it makes through a new or an old
// edge, in the same commit as the import. Only this track edits this file.
import type { S1EdgeSegment } from "./s1-allowed-edges.js";

// T10: `draft-action.locks.shared.ts` adds one import through E2 (purchase/po/ → forecast/internal/sign-off/): the unit locks
// (`lockUnitsOfWorkOrderIds`, `assertLockedWorkOrderUnits`). No new edge.
export const S1_EDGES_PU2_BE_BASIS: S1EdgeSegment = { track: "pu2-be-basis", edges: [], coveredImportChange: 1 };
