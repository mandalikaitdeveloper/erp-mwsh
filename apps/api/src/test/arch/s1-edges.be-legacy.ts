// S1 (A02) edge segment of the recommendation approval track be-legacy (docs/plans/2026-12-24-recommendation-approval.md, N16).
// Add the edges that this track adds, and the change of the covered-import total that it makes through a new or an old
// edge, in the same commit as the import (known: T47 through E1 and E2; T48 when its imports change the total).
import type { S1EdgeSegment } from "./s1-allowed-edges.js";

// T47: `candidates.service.ts` adds three imports through E2 (purchase/po/ → forecast/internal/sign-off/): the legacy closing
// guard (`recommendation-legacy-guard.shared`), the change-row unit identity (`recommendation-unit-identity.shared`), and the
// `SignOffUnit` type (`sign-off-content.shared`). No new edge: all three fall under E2. The Forecast RM service stays inside the forecast module.
// T48: seven more imports through E2: `candidates.units.shared.ts` the legacy closing guard (1), `candidates.totals.shared.ts` the stage
// helpers and the `SignOffUnit` type (2), and `candidates.approvers.service.ts` the release guard, the legacy closing guard, the stage
// helpers, and the `SignOffUnit` type (4). The other new symbols join imports that already exist. No new edge.
// T17 (purchase-estimate be-legacy): the take-down deletes the folders candidates and suppliers of `purchase/po`. It removes the
// 10 covered imports that T47 and T48 added, and 8 more of the base count (the E3 import of `rm-work-order.shared` and the E2 imports
// of the old candidate files): 18 in total, 75 before and 57 after on the arch count. The edge E3 is deleted (it would be stale).
// T18 (purchase-estimate be-legacy): the Prodev sign-off service no longer imports the approver sign file of the forecast
// sign-off folder (E1), which T18 deletes: 1 more covered import goes, 56 after on the arch count.
export const S1_EDGES_BE_LEGACY: S1EdgeSegment = { track: "be-legacy", edges: [], coveredImportChange: -9 };
