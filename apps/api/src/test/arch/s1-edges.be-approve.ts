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
    // 6 covered imports at T35: one through E7 (the classification), five through E2 (the stage, content, and gate helpers of forecast/internal/sign-off/).
    coveredImportChange: 6,
};
