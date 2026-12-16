import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { EXCLUDED_FORECAST_SKUS } from "@erp/shared/forecast/rm/planning-constants";
import { resolveItemPlanningGroups } from "../../rm/internal/rm-planning.item-scope.shared.js";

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

/** `rm_id` holds the subject of the row: the item id, for every unit scope (S3b-1 BR3, BR14; S9a BR18). */
type ContentRow = {
    kind: "wo" | "corr";
    id: number | null;
    rm_id: string;
    quantity: string | null;
    reason: string | null;
    month: number;
    year: number;
    projection_id: string | null;
};

// A quantity prints as numeric(18,2) text, the two decimals of the tuple.
const ITEM_WO_COLUMNS = Prisma.sql`'wo' AS kind, wo.id, wo.item_id AS rm_id, wo.quantity::numeric(18,2)::text AS quantity, NULL::text AS reason, wo.month, wo.year, wo.prodev_projection_id AS projection_id`;

/** The map key of a unit: the scope, the group or Projection, and the period. The stage and the lock helpers use the same key. */
export const unitKeyOf = (unit: SignOffUnit): string => {
    const period = `${unit.year}-${String(unit.month).padStart(2, "0")}`;
    if (unit.scope === "RM_GROUP") return `RM_GROUP:${unit.group}:${period}`;
    if (unit.scope === "PRODEV") return `PRODEV:${unit.projectionId}:${period}`;
    return `DISCONTINUE:${period}`;
};

/** One filter for the months and years of the units. It reads a superset of the pairs; each unit then keeps its own pair. */
const periodFilter = (units: readonly SignOffUnit[]): Prisma.Sql => Prisma.sql`
    wo.month IN (${Prisma.join([...new Set(units.map((unit) => unit.month))])})
    AND wo.year IN (${Prisma.join([...new Set(units.map((unit) => unit.year))])})`;

const inPeriod = (row: ContentRow, unit: SignOffUnit): boolean => row.month === unit.month && row.year === unit.year;

/**
 * Reads the rows of many units: one query per scope, never one per unit (D09). The result maps `unitKeyOf` to the rows
 * of that unit, with the same rules as a read of one unit.
 */
const readRows = async (db: Prisma.TransactionClient, units: readonly SignOffUnit[]): Promise<Map<string, ContentRow[]>> => {
    const rowsByUnit = new Map<string, ContentRow[]>();
    const general = units.filter((unit): unit is Extract<SignOffUnit, { scope: "RM_GROUP" }> => unit.scope === "RM_GROUP");
    const prodev = units.filter((unit): unit is Extract<SignOffUnit, { scope: "PRODEV" }> => unit.scope === "PRODEV");
    const discontinue = units.filter((unit) => unit.scope === "DISCONTINUE");

    if (general.length > 0) {
        // The whole month: the group of each item is decided afterwards, from the same source as the Recommendation list.
        // Only item Work Orders count (BR3): old RM rows never enter the fingerprint, so an old sign-off reads STALE (BR14).
        // Only items that the list can show count: not in Trash, and not an excluded SKU (BR17). A hidden item still counts.
        // RM corrections are not in the content (A7, BR29): the approver proposes them while the unit is DIAJUKAN, and the
        // maker sign-off must stay valid. Prodev corrections stay in the content (BR22).
        const rows = await db.$queryRaw<ContentRow[]>(Prisma.sql`
            SELECT ${ITEM_WO_COLUMNS} FROM "rm_work_orders" wo
            JOIN "items" i ON i.id = wo.item_id
            WHERE wo.source = 'GENERAL' AND ${periodFilter(general)}
              AND wo.item_id IS NOT NULL
              AND i.deleted_at IS NULL AND i.sku NOT IN (${Prisma.join([...EXCLUDED_FORECAST_SKUS])})
        `);
        const itemIds = [...new Set(rows.map((row) => row.rm_id))];
        const items = itemIds.length === 0 ? [] : await db.item.findMany({ where: { id: { in: itemIds } }, select: { id: true, sku: true, type: true, plan_purchase: true } });
        const groups = await resolveItemPlanningGroups(db, items);
        for (const unit of general) {
            rowsByUnit.set(unitKeyOf(unit), rows.filter((row) => inPeriod(row, unit) && groups.get(row.rm_id)?.group === unit.group));
        }
    }
    if (prodev.length > 0) {
        // S9a BR18: item Work Orders and corrections only (`item_id IS NOT NULL`). An old `rm_id` row never enters the content.
        const projectionIds = [...new Set(prodev.map((unit) => unit.projectionId))];
        const orders = await db.$queryRaw<ContentRow[]>(Prisma.sql`
            SELECT ${ITEM_WO_COLUMNS} FROM "rm_work_orders" wo
            WHERE wo.source = 'PRODEV' AND wo.item_id IS NOT NULL
              AND wo.prodev_projection_id IN (${Prisma.join(projectionIds)}) AND ${periodFilter(prodev)}
        `);
        const corrections = await db.$queryRaw<ContentRow[]>(Prisma.sql`
            SELECT 'corr' AS kind, NULL::int AS id, c.item_id AS rm_id, c.quantity::numeric(18,2)::text AS quantity, c.reason,
                   0 AS month, 0 AS year, c.projection_id
            FROM "prodev_recommendation_corrections" c
            WHERE c.item_id IS NOT NULL AND c.projection_id IN (${Prisma.join(projectionIds)})
        `);
        for (const unit of prodev) {
            const own = orders.filter((row) => row.projection_id === unit.projectionId && inPeriod(row, unit));
            const itemIds = new Set(own.map((row) => row.rm_id));
            // A correction counts only for an item that has a Work Order in the unit.
            const attached = corrections.filter((row) => row.projection_id === unit.projectionId && itemIds.has(row.rm_id));
            rowsByUnit.set(unitKeyOf(unit), [...own, ...attached]);
        }
    }
    if (discontinue.length > 0) {
        // Corrections apply to General WOs only, so a Discontinue unit has none. Item Work Orders only (S9b BR13, N8).
        const rows = await db.$queryRaw<ContentRow[]>(Prisma.sql`
            SELECT ${ITEM_WO_COLUMNS} FROM "rm_work_orders" wo
            WHERE wo.source = 'DISCONTINUE' AND wo.item_id IS NOT NULL AND ${periodFilter(discontinue)}
        `);
        for (const unit of discontinue) rowsByUnit.set(unitKeyOf(unit), rows.filter((row) => inPeriod(row, unit)));
    }
    return rowsByUnit;
};

const contentOf = (rows: readonly ContentRow[]): UnitContent => {
    const tuples = rows.map((row) => row.kind === "wo"
        ? workOrderTuple(row.id as number, row.rm_id, row.quantity as string)
        : correctionTuple(row.rm_id, row.quantity, row.reason));
    const workOrderIds = rows.filter((row) => row.kind === "wo").map((row) => row.id as number).sort((a, b) => a - b);
    return { fingerprint: fingerprintOf(tuples), workOrderIds };
};

/**
 * Reads the content of many units and their fingerprints, keyed by `unitKeyOf`. The number of queries depends on the
 * scopes of the units, never on how many units there are (D09). An RM_GROUP unit takes the item General WOs of the month (no
 * corrections, A7) whose item planning group now equals the unit group (the same grouping as the list: TESTER, preferred
 * supplier, category fallback); an item with no group is in no unit. The group map is one batched read.
 */
export const loadUnitContents = async (db: Prisma.TransactionClient, units: readonly SignOffUnit[]): Promise<Map<string, UnitContent>> => {
    const distinct = new Map<string, SignOffUnit>();
    for (const unit of units) distinct.set(unitKeyOf(unit), unit);
    if (distinct.size === 0) return new Map();
    const rowsByUnit = await readRows(db, [...distinct.values()]);
    return new Map([...distinct.keys()].map((key) => [key, contentOf(rowsByUnit.get(key) ?? [])]));
};

/** Reads the content of one unit and its fingerprint (the batch reader with one unit). */
export const loadUnitContent = async (db: Prisma.TransactionClient, unit: SignOffUnit): Promise<UnitContent> =>
    (await loadUnitContents(db, [unit])).get(unitKeyOf(unit)) as UnitContent;
