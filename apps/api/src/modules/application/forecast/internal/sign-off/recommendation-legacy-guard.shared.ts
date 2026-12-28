import type { Prisma } from "@prisma/client";
import { RECOMMENDATION_APPROVAL_ERROR_CODE, type RecommendationFlowDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ConflictError } from "../../../../../lib/errors.js";
import { loadUnitContents, unitKeyOf, type SignOffUnit } from "./sign-off-content.shared.js";

/**
 * Legacy closing guard of the old endpoints (docs/modules/forecast/recommendation-approval/flow.md → Cutover, Legacy closing;
 * README BR20, BR27). A unit without a legacy row is a new-flow unit. A legacy unit is finished when every WO of its
 * content has sum(allocated − cancelled) at least equal to its quantity (an over-allocation counts as full): a WO of
 * quantity 0 and a unit without a WO count as finished.
 * Nothing stores the status; each request computes it under the unit lock, before its write.
 */
export type UnitFlowState = { flow: RecommendationFlowDTO; finished: boolean };

const messages = {
    flowUnit: "Unit ini disetujui lewat approval Rekomendasi, bukan lewat alur lama",
    legacyClosed: "Unit lama sudah selesai. Tidak ada aksi lagi.",
} as const;

/**
 * The flow of each unit and, for a legacy unit, whether it is finished, keyed by `unitKeyOf`. The content read gives the
 * legacy rows and the WOs of each unit; one more read sums the allocations of the legacy WOs. The number of queries depends
 * on the scopes of the units, never on how many units there are (D09). `finished` is false for a new-flow unit.
 */
export const resolveUnitFlows = async (db: Prisma.TransactionClient, units: readonly SignOffUnit[]): Promise<Map<string, UnitFlowState>> => {
    const contents = await loadUnitContents(db, units);
    const legacyWorkOrderIds = [...contents.values()].flatMap((content) => (content.flow === "LEGACY" ? content.workOrderIds : []));
    // Allocations store allocated_qty and cancelled_qty in the item unit, the unit of the WO quantity (A24).
    const open = legacyWorkOrderIds.length === 0 ? [] : await db.$queryRaw<Array<{ id: number }>>`
        SELECT wo.id FROM "rm_work_orders" wo
        LEFT JOIN (
            SELECT a.work_order_id, SUM(a.allocated_qty - a.cancelled_qty) AS placed
            FROM "po_work_order_allocations" a
            WHERE a.work_order_id = ANY(${legacyWorkOrderIds}::int[])
            GROUP BY a.work_order_id
        ) p ON p.work_order_id = wo.id
        WHERE wo.id = ANY(${legacyWorkOrderIds}::int[]) AND wo.quantity > COALESCE(p.placed, 0)`;
    const openIds = new Set(open.map((row) => row.id));
    return new Map([...contents].map(([key, content]) => [key, {
        flow: content.flow,
        finished: content.flow === "LEGACY" && content.workOrderIds.every((id) => !openIds.has(id)),
    }]));
};

/**
 * Lets only an unfinished legacy unit pass (BR27). A new-flow unit is 409 RECOMMENDATION_FLOW_UNIT (BR21, AC45); a finished
 * legacy unit is 409 RECOMMENDATION_LEGACY_CLOSED (AC27c). The caller holds the unit lock (D14): call it after `lockUnits`.
 * For many units, the first refused unit in the order of `units` decides the answer.
 */
export const assertLegacyUnitsOpen = async (db: Prisma.TransactionClient, units: readonly SignOffUnit[]): Promise<void> => {
    const flows = await resolveUnitFlows(db, units);
    for (const unit of units) {
        const state = flows.get(unitKeyOf(unit));
        if (!state || state.flow !== "LEGACY") {
            throw new ConflictError(messages.flowUnit, RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_FLOW_UNIT);
        }
        if (state.finished) throw new ConflictError(messages.legacyClosed, RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_LEGACY_CLOSED);
    }
};
