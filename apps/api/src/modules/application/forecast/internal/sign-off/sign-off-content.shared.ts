import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { excludedBarcodeSql, fetchPlanningGroupMap } from "../../rm/internal/rm-planning.scope.shared.js";

/**
 * Unit content and fingerprint of a Recommendation sign-off (docs/modules/forecast/wo-signature/flow.md).
 * One helper builds the fingerprint for the sign and for every read, so the two never use different rules (BR9).
 * It takes the database client as an argument: `forecast/internal` never imports the Prisma singleton (D1).
 */
export type SignOffUnit =
    | { scope: "RM_GROUP"; group: RmPlanningGroupDTO; month: number; year: number }
    | { scope: "PRODEV"; projectionId: string; month: number; year: number }
    | { scope: "DISCONTINUE"; month: number; year: number };

export type WorkOrderTuple = readonly ["wo", number, string, string];
export type CorrectionTuple = readonly ["corr", string, string | null, string | null];
type Quantity = number | string | Prisma.Decimal;

const twoDecimals = (value: Quantity): string => new Prisma.Decimal(value).toFixed(2);

export const workOrderTuple = (id: number, rmId: string, quantity: Quantity): WorkOrderTuple => ["wo", id, rmId, twoDecimals(quantity)];

export const correctionTuple = (rmId: string, quantity: Quantity | null, reason: string | null): CorrectionTuple => [
    "corr", rmId, quantity === null ? null : twoDecimals(quantity), reason,
];

/** SHA-256 hex of the JSON text of the tuples, sorted by their own JSON text. JSON keeps null apart from "null" and escapes every delimiter. */
export const fingerprintOf = (tuples: ReadonlyArray<WorkOrderTuple | CorrectionTuple>): string => {
    const lines = tuples.map((tuple) => JSON.stringify(tuple)).sort();
    return createHash("sha256").update(`[${lines.join(",")}]`).digest("hex");
};

export type UnitContent = {
    fingerprint: string;
    /** Ids of the Work Orders of the unit, in id order. */
    workOrderIds: number[];
};

type ContentRow = { kind: "wo" | "corr"; id: number | null; rm_id: string; quantity: string | null; reason: string | null };

// A quantity prints as numeric(18,2) text, the two decimals of the tuple.
const WO_COLUMNS = Prisma.sql`'wo' AS kind, wo.id, wo.rm_id, wo.quantity::numeric(18,2)::text AS quantity, NULL::text AS reason`;

const readRows = (db: Prisma.TransactionClient, unit: SignOffUnit): Promise<ContentRow[]> => {
    if (unit.scope === "RM_GROUP") {
        // The whole month: the group of each RM is decided afterwards, from the same source as the Recommendation list.
        // Corrections count only for RMs that have a General WO of the month (the group filter then keeps the unit's RMs).
        // Only RMs that the list can show count: not deleted, and not an excluded barcode (same filter as the list scope).
        // A hidden RM still counts.
        return db.$queryRaw<ContentRow[]>(Prisma.sql`
            SELECT ${WO_COLUMNS} FROM "rm_work_orders" wo
            JOIN "raw_materials" rm ON rm.id = wo.rm_id
            WHERE wo.source = 'GENERAL' AND wo.month = ${unit.month} AND wo.year = ${unit.year}
              AND rm.deleted_at IS NULL ${excludedBarcodeSql}
            UNION ALL
            SELECT 'corr', NULL, c.rm_id, c.quantity::numeric(18,2)::text, c.reason FROM "rm_recommendation_corrections" c
            JOIN "raw_materials" rm ON rm.id = c.rm_id
            WHERE c.month = ${unit.month} AND c.year = ${unit.year}
              AND rm.deleted_at IS NULL ${excludedBarcodeSql}
              AND c.rm_id IN (
                  SELECT wo.rm_id FROM "rm_work_orders" wo
                  WHERE wo.source = 'GENERAL' AND wo.month = ${unit.month} AND wo.year = ${unit.year}
              )
        `);
    }
    if (unit.scope === "PRODEV") {
        return db.$queryRaw<ContentRow[]>(Prisma.sql`
            WITH wos AS (
                SELECT wo.id, wo.rm_id, wo.quantity FROM "rm_work_orders" wo
                WHERE wo.source = 'PRODEV' AND wo.prodev_projection_id = ${unit.projectionId}
                  AND wo.month = ${unit.month} AND wo.year = ${unit.year}
            )
            SELECT 'wo' AS kind, wos.id, wos.rm_id, wos.quantity::numeric(18,2)::text AS quantity, NULL::text AS reason FROM wos
            UNION ALL
            SELECT 'corr', NULL, c.rm_id, c.quantity::numeric(18,2)::text, c.reason FROM "prodev_recommendation_corrections" c
            WHERE c.projection_id = ${unit.projectionId} AND c.rm_id IN (SELECT rm_id FROM wos)
        `);
    }
    // Corrections apply to General WOs only, so a Discontinue unit has none.
    return db.$queryRaw<ContentRow[]>(Prisma.sql`
        SELECT ${WO_COLUMNS} FROM "rm_work_orders" wo
        WHERE wo.source = 'DISCONTINUE' AND wo.month = ${unit.month} AND wo.year = ${unit.year}
    `);
};

/**
 * Reads the content of one unit and its fingerprint. An RM_GROUP unit takes the General WOs of the month whose
 * RM planning group now equals the unit group (the same grouping as the list: TESTER, preferred supplier, category
 * fallback); an RM with no group is in no unit. The group map is a batched read, never one query per RM (D09).
 */
export const loadUnitContent = async (db: Prisma.TransactionClient, unit: SignOffUnit): Promise<UnitContent> => {
    let rows = await readRows(db, unit);
    if (unit.scope === "RM_GROUP") {
        const groups = await fetchPlanningGroupMap(db, [...new Set(rows.map((row) => row.rm_id))]);
        rows = rows.filter((row) => groups.get(row.rm_id)?.group === unit.group);
    }
    const tuples = rows.map((row) => row.kind === "wo"
        ? workOrderTuple(row.id as number, row.rm_id, row.quantity as string)
        : correctionTuple(row.rm_id, row.quantity, row.reason));
    const workOrderIds = rows.filter((row) => row.kind === "wo").map((row) => row.id as number).sort((a, b) => a - b);
    return { fingerprint: fingerprintOf(tuples), workOrderIds };
};
