// S1 (A02) edge segment of the transaction control track be-approval-doc (docs/plans/2026-12-29-purchase-transaction-control.md, N4).
// Add the edges that this track adds, and the change of the covered-import total that it makes through a new or an old
// edge, in the same commit as the import. Only this track edits this file.
import type { S1EdgeSegment } from "./s1-allowed-edges.js";

// T11: `purchase-order-revision.shared.ts` takes the unit locks (`lockUnitsOfWorkOrderIds`, `assertLockedWorkOrderUnits`) in one
// import, as `draft-action.locks.shared.ts` does through E2. E2 covers `purchase/po/` only, so the PU3 lock helper in
// `purchase/internal/` needs its own edge.
export const S1_EDGES_PU3_BE_APPROVAL_DOC: S1EdgeSegment = {
    track: "pu3-be-approval-doc",
    edges: [
        {
            from: "src/modules/application/purchase/internal/",
            to: "src/modules/application/forecast/internal/sign-off/",
            reason: "E11: the PO revision lock helper takes the same unit locks as the draft actions (N6 step 2) and checks the WO set again at step 7 (L659).",
            doc: "docs/modules/forecast/wo-signature/README.md",
        },
    ],
    coveredImportChange: 1,
};
