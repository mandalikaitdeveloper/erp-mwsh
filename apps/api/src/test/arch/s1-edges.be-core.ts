// S1 (A02) edge segment of the recommendation approval track be-core (docs/plans/2026-12-24-recommendation-approval.md, N16).
// Add the edges that this track adds, and the change of the covered-import total that it makes through a new or an old
// edge, in the same commit as the import (known: T24 through E1, T25 E8, T26 E9).
import type { S1EdgeSegment } from "./s1-allowed-edges.js";

const A = "src/modules/application";

// T24: `prodev/work-order/work-order.service.ts` imports the unit identity helper through E1 (+1 covered import, P2-R5-F3).
// T25: `item/item.service.ts`, `item/fg/fg-plan-purchase.service.ts`, and `item/item-trash.service.ts` import the planning group
// move helper through E8 (+3 covered imports, A14).
// T26: `suppliers/supplier.service.ts`, `suppliers/fragrance/fragrance.service.ts`, and `suppliers/import/bulk/bulk.upsert.ts` import
// the same helper through the new edge E9 (+3, PD1, PE3); `item/import/bulk/bulk.upsert.ts` imports it through E8 (+1, N1).
// T34 (CODE review r1, C3-R1-F1): `prodev/projection/projection.service.ts` imports the item Trash guard through E1 (+1 covered import).
// T34 (C1-R1-F12): `prodev/work-order/work-order.service.ts` imports the held-allocation helpers of the General save through the new
// edge E10 (+1) and drops its own copy.
export const S1_EDGES_BE_CORE: S1EdgeSegment = {
    track: "be-core",
    edges: [
        {
            from: `${A}/item/`,
            to: `${A}/forecast/internal/sign-off/`,
            reason: "E8: the item save, the bulk plan_purchase change, and the item Trash and restore take the unit locks and follow the unit stage of the recommendation approval (A14).",
            doc: "docs/modules/forecast/recommendation-approval/README.md",
        },
        {
            from: `${A}/suppliers/`,
            to: `${A}/forecast/internal/sign-off/`,
            reason: "E9: the supplier source change, delete, and restore, and the supplier import take the unit locks of every item that prefers the supplier and follow the unit stage (A14, PD1, PE3).",
            doc: "docs/modules/forecast/recommendation-approval/README.md",
        },
        {
            from: `${A}/prodev/work-order/`,
            to: `${A}/forecast/rm/internal/rm-work-order.shared.js`,
            reason: "E10: the Prodev upsert uses the one aggregation of the quantity that a WO holds on PO lines and the one 422 WORK_ORDER_BELOW_ALLOCATED of the General save (BR16, AC23b), not a second copy (C1-R1-F12).",
            doc: "docs/modules/forecast/recommendation-approval/README.md",
        },
    ],
    coveredImportChange: 10,
};
