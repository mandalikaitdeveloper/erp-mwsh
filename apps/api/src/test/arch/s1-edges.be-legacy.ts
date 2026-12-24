// S1 (A02) edge segment of the recommendation approval track be-legacy (docs/plans/2026-12-24-recommendation-approval.md, N16).
// Add the edges that this track adds, and the change of the covered-import total that it makes through a new or an old
// edge, in the same commit as the import (known: T47 through E1 and E2; T48 when its imports change the total).
import type { S1EdgeSegment } from "./s1-allowed-edges.js";

export const S1_EDGES_BE_LEGACY: S1EdgeSegment = { track: "be-legacy", edges: [], coveredImportChange: 0 };
