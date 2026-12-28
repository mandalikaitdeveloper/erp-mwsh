// S1 (A02) edge segment of the recommendation approval track be-approve (docs/plans/2026-12-24-recommendation-approval.md, N16).
// Add the edges that this track adds, and the change of the covered-import total that it makes through a new or an old
// edge, in the same commit as the import (known: T35 E7; T36, T38, and T39 through E2).
import type { S1EdgeSegment } from "./s1-allowed-edges.js";

const A = "src/modules/application";
const RECOMMENDATION_APPROVAL_DOC = "docs/modules/forecast/recommendation-approval/README.md";

export const S1_EDGES_BE_APPROVE: S1EdgeSegment = {
    track: "be-approve",
    edges: [
        {
            from: `${A}/purchase/po/recommendation-approval/`,
            to: `${A}/forecast/rm/internal/rm-work-order.shared.js`,
            reason: "E7: the approve classification reads the exchange-rate snapshot and the period key of the RM work order rows (findApprovalRateSnapshot, workOrderPeriodKey).",
            doc: RECOMMENDATION_APPROVAL_DOC,
        },
    ],
    // 14 covered imports: 6 at T35 (one through E7 for the classification, five through E2 for the stage, content, and gate helpers
    // of forecast/internal/sign-off/), 7 at T36: one through E7 (the service reads the rate snapshot and locks the period rows)
    // and six through E2 (the service: the approver snapshot and the unit lock; the write helpers: the unit identity of a change
    // row, the stage message, the unit content type, and the unit key), and 1 at T37: one through E2 (the service runs the
    // approve through `runRecommendationAction`, the key check order of `recommendation-action-request.shared.ts`), and 2 at T38:
    // both through E2 (the draft delete takes the unit locks with `lockUnitsOfWorkOrderIds` and checks the locked units again with
    // `assertLockedWorkOrderUnits`, and it names the unit of a stored allocation with `unitKeyOfShape`), and 2 at T39: both
    // through E2 (the commercial approval takes the unit identity of a `PO_ALLOCATED` change row with
    // `recommendation-unit-identity.shared`, and names the unit of an allocation for its event with `unitKeyOfShape`).
    coveredImportChange: 18,
};
