// S1 (A02) edge segment of the recommendation approval track be-core (docs/plans/2026-12-24-recommendation-approval.md, N16).
// Add the edges that this track adds, and the change of the covered-import total that it makes through a new or an old
// edge, in the same commit as the import (known: T24 through E1, T25 E8, T26 E9).
import type { S1EdgeSegment } from "./s1-allowed-edges.js";

const A = "src/modules/application";

// T24: `prodev/work-order/work-order.service.ts` imports the unit identity helper through E1 (+1 covered import, P2-R5-F3).
// T25: `item/item.service.ts`, `item/fg/fg-plan-purchase.service.ts`, and `item/item-trash.service.ts` import the planning group
// move helper through E8 (+3 covered imports, A14).
export const S1_EDGES_BE_CORE: S1EdgeSegment = {
    track: "be-core",
    edges: [
        {
            from: `${A}/item/`,
            to: `${A}/forecast/internal/sign-off/`,
            reason: "E8: the item save, the bulk plan_purchase change, and the item Trash and restore take the unit locks and follow the unit stage of the recommendation approval (A14).",
            doc: "docs/modules/forecast/recommendation-approval/README.md",
        },
    ],
    coveredImportChange: 4,
};
