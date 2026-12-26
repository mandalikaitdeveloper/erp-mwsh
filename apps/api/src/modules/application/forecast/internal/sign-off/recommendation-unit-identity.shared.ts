import type { Prisma, RecommendationSignOffScope, RmPlanningGroup } from "@prisma/client";
import { unitsOfWorkOrders } from "./recommendation-stage.shared.js";
import type { SignOffUnit } from "./sign-off-content.shared.js";

/**
 * Unit identity of a new `rm_work_order_changes` row (recommendation-approval BR22, A29): the unit that holds the change
 * when it happens. The input is the item, the scope (the Projection of a Prodev row), and the period, never only a WO id:
 * a correction can exist before its WO and writes its change row without `work_order_id`. Every writer track calls it
 * (N16). It takes the database client as an argument: `forecast/internal` never imports the Prisma singleton.
 */
export type ChangeRowUnitSource =
    | { source: "GENERAL"; itemId: string; month: number; year: number }
    | { source: "PRODEV"; itemId: string; projectionId: string; month: number; year: number }
    | { source: "DISCONTINUE"; itemId: string; month: number; year: number };

/** The three unit columns of a change row. All null when the item is in no unit (no planning group). */
export type ChangeRowUnitIdentity = {
    unit_scope: RecommendationSignOffScope | null;
    unit_planning_group: RmPlanningGroup | null;
    unit_prodev_projection_id: string | null;
};

/** The columns of a unit, in the shape of `rm_work_order_changes_unit_shape_check`. */
export const changeRowUnitIdentityOf = (unit: SignOffUnit | null): ChangeRowUnitIdentity => {
    if (!unit) return { unit_scope: null, unit_planning_group: null, unit_prodev_projection_id: null };
    if (unit.scope === "RM_GROUP") return { unit_scope: "RM_GROUP", unit_planning_group: unit.group, unit_prodev_projection_id: null };
    if (unit.scope === "PRODEV") return { unit_scope: "PRODEV", unit_planning_group: null, unit_prodev_projection_id: unit.projectionId };
    return { unit_scope: "DISCONTINUE", unit_planning_group: null, unit_prodev_projection_id: null };
};

/**
 * The identity of each source, in the order of `sources`. A General row takes the planning group of its item now (the
 * group after a move); a Prodev row takes its Projection; a Discontinue row takes the month. One batched group read for
 * all General rows, so the number of queries does not depend on the number of rows (D09).
 */
export const resolveChangeRowUnits = async (
    db: Prisma.TransactionClient,
    sources: readonly ChangeRowUnitSource[],
): Promise<ChangeRowUnitIdentity[]> => {
    const units = await unitsOfWorkOrders(db, sources.map((source) => ({
        rm_id: null,
        item_id: source.itemId,
        month: source.month,
        year: source.year,
        source: source.source,
        prodev_projection_id: source.source === "PRODEV" ? source.projectionId : null,
    })));
    return units.map(changeRowUnitIdentityOf);
};

/** The identity of one source (the batch reader with one source). */
export const resolveChangeRowUnit = async (db: Prisma.TransactionClient, source: ChangeRowUnitSource): Promise<ChangeRowUnitIdentity> =>
    (await resolveChangeRowUnits(db, [source]))[0] as ChangeRowUnitIdentity;
