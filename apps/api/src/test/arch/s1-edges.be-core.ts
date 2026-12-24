// S1 (A02) edge segment of the recommendation approval track be-core (docs/plans/2026-12-24-recommendation-approval.md, N16).
// Add the edges that this track adds, and the change of the covered-import total that it makes through a new or an old
// edge, in the same commit as the import (known: T24 through E1, T25 E8, T26 E9).
import type { S1EdgeSegment } from "./s1-allowed-edges.js";

// T24: `prodev/work-order/work-order.service.ts` imports the unit identity helper through E1 (+1 covered import, P2-R5-F3).
export const S1_EDGES_BE_CORE: S1EdgeSegment = { track: "be-core", edges: [], coveredImportChange: 1 };
