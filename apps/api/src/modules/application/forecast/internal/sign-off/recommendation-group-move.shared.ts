import type { ItemType, Prisma } from "@prisma/client";
import { EXCLUDED_FORECAST_SKUS } from "@erp/shared/forecast/rm/planning-constants";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { RECOMMENDATION_ERROR_CODE } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { ConflictError } from "../../../../../lib/errors.js";
import { SUPPLIER_CATEGORY, takeSharedDomainLock } from "../../../../../lib/locks.js";
import { isTesterItem, resolveItemPlanningGroups } from "../../rm/internal/rm-planning.item-scope.shared.js";
import {
    resolveFallbackPlanningGroup, resolvePlanningGroup, type PreferredSupplierGroupRow,
} from "../../rm/internal/rm-planning.utils.js";
import { WRITER_GATE, stageMessages } from "./recommendation-gate.shared.js";
import { resolveUnitFlows } from "./recommendation-legacy-guard.shared.js";
import { assertUnitStage, endStaleEmptyConfirmations, lockUnits } from "./recommendation-stage.shared.js";
import { findLegacyUnitKeys, unitKeyOf, type SignOffUnit } from "./sign-off-content.shared.js";

/**
 * Writers that change which WOs a Recommendation unit holds (recommendation-approval flow.md → WO writer guards, README
 * BR3, A14, A28). Two kinds, one set of locks:
 * - the planning group move of an item (an item save, the bulk `plan_purchase` change; the supplier writers of T26 reuse
 *   the same steps): the General WOs of the item go from the unit of the old group to the unit of the new group, in every
 *   month that holds one;
 * - the Trash and the restore of an item: they move no WO, but the unit content of every scope reads only items that are
 *   not in Trash, so they take WOs out of their units and put them back.
 * Both take the EXCLUSIVE unit locks (one set-based query, ascending key) before any supplier or item row lock, read what
 * decides the lock set again after the item row lock, and answer 409 RECOMMENDATION_LOCK_SET_CHANGED when it differs.
 * The helper takes the database client as an argument: `forecast/internal` never imports the Prisma singleton (D1).
 */

const lockSetChanged = () => new ConflictError(stageMessages.changed, RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_LOCK_SET_CHANGED);
const locked = (message: string = stageMessages.locked) => new ConflictError(message, RECOMMENDATION_ERROR_CODE.RECOMMENDATION_LOCKED);

const EXCLUDED_SKUS: readonly string[] = EXCLUDED_FORECAST_SKUS;

const unique = (units: readonly SignOffUnit[]): SignOffUnit[] => [...new Map(units.map((unit) => [unitKeyOf(unit), unit])).values()];

// ---------------------------------------------------------------------------------------------------------------------
// Planning group move
// ---------------------------------------------------------------------------------------------------------------------

/** What decides the planning group of an item after a write (BR10, BR11): the flag, the category, and the preferred supplier. */
export type ItemStateAfterWrite = {
    planPurchase: boolean;
    categorySlug: string | null;
    preferred: PreferredSupplierGroupRow[];
};

/** The planning group that an item has in `after` (the same rules as `resolveItemPlanningGroups`: TESTER wins). */
export const predictPlanningGroup = (item: { sku: string; type: ItemType }, after: ItemStateAfterWrite): RmPlanningGroupDTO =>
    isTesterItem({ sku: item.sku, type: item.type, plan_purchase: after.planPurchase })
        ? "TESTER"
        : resolvePlanningGroup(after.preferred) ?? resolveFallbackPlanningGroup(after.categorySlug);

/**
 * The planning group of each live item of `type` when its `plan_purchase` flag is `planPurchase` (README BR3, PF6): the
 * flag decides whether a `KT` FG item is TESTER. One read, without a lock; an item that is missing, of another type, or in
 * Trash is left out, and the write answers it.
 */
export const predictGroupsAfterPlanPurchase = async (
    tx: Prisma.TransactionClient,
    itemIds: readonly string[],
    type: ItemType,
    planPurchase: boolean,
): Promise<Map<string, RmPlanningGroupDTO>> => {
    const items = await tx.item.findMany({
        where: { id: { in: [...itemIds] }, type, deleted_at: null },
        select: { id: true, sku: true, type: true, plan_purchase: true },
    });
    const groups = await resolveItemPlanningGroups(tx, items.map((item) => ({ ...item, plan_purchase: planPurchase })));
    return new Map(items.flatMap((item) => { const group = groups.get(item.id)?.group; return group ? [[item.id, group] as const] : []; }));
};

type ItemGroupState = { group: RmPlanningGroupDTO; months: Array<{ month: number; year: number }> };

const monthKey = (period: { month: number; year: number }): string => `${period.year}-${String(period.month).padStart(2, "0")}`;
const monthsOf = (state: ItemGroupState | undefined): string => (state ? state.months.map(monthKey).join(",") : "");

/**
 * The planning group of each live item now, and the months in which it has a General WO (an item with an excluded SKU is in
 * no unit, so it has none). Two batched reads and one for the months, whatever the number of items (D09).
 */
const readItemGroupStates = async (tx: Prisma.TransactionClient, itemIds: readonly string[]): Promise<Map<string, ItemGroupState>> => {
    if (itemIds.length === 0) return new Map();
    const items = await tx.item.findMany({
        where: { id: { in: [...itemIds] }, deleted_at: null },
        select: { id: true, sku: true, type: true, plan_purchase: true },
    });
    const groups = await resolveItemPlanningGroups(tx, items);
    const rows = await tx.rMWorkOrder.findMany({
        where: { item_id: { in: items.map((item) => item.id) }, source: "GENERAL" },
        distinct: ["item_id", "month", "year"],
        select: { item_id: true, month: true, year: true },
        orderBy: [{ year: "asc" }, { month: "asc" }],
    });
    const excluded = new Set(items.filter((item) => EXCLUDED_SKUS.includes(item.sku)).map((item) => item.id));
    const states = new Map<string, ItemGroupState>();
    for (const item of items) {
        const group = groups.get(item.id)?.group;
        if (group) states.set(item.id, { group, months: [] });
    }
    for (const row of rows) {
        if (row.item_id === null || excluded.has(row.item_id)) continue;
        states.get(row.item_id)?.months.push({ month: row.month, year: row.year });
    }
    return states;
};

type PlannedMove = { itemId: string; from: RmPlanningGroupDTO; to: RmPlanningGroupDTO; months: Array<{ month: number; year: number }> };

/** The locks of a planning group move. `lockGroupMoveUnits` returns it; the later steps read it. */
export type GroupMoveFence = {
    /** The group that each item has after the write, as the caller predicts it. */
    destinations: ReadonlyMap<string, RmPlanningGroupDTO>;
    /** The first read, without a lock (step 1). */
    before: ReadonlyMap<string, ItemGroupState>;
    /** The items whose predicted group differs from the group now. Their WOs move. */
    moves: readonly PlannedMove[];
    /** Every origin and destination unit of every month of every move: the units that this write locked. */
    units: readonly SignOffUnit[];
};

export type GroupMoveLockOptions = {
    /**
     * True when the write can change the preferred supplier of an item (the item save with a `suppliers` field): it takes
     * the shared SUPPLIER_CATEGORY domain lock first, as lock 1 of the order. The supplier writers take it exclusive.
     */
    supplierCategory?: boolean;
};

const unitsOfMoves = (moves: readonly PlannedMove[]): SignOffUnit[] =>
    unique(moves.flatMap((move) => move.months.flatMap((period): SignOffUnit[] => [
        { scope: "RM_GROUP", group: move.from, ...period },
        { scope: "RM_GROUP", group: move.to, ...period },
    ])));

/**
 * Steps 1 and 2 (flow.md → Planning group move). Reads, without a lock, the group of each item and its months, then takes
 * the EXCLUSIVE locks of every origin and destination unit in one statement. A write whose group does not change takes no
 * unit lock (PV1). Call it before any supplier or item row lock.
 */
export const lockGroupMoveUnits = async (
    tx: Prisma.TransactionClient,
    destinations: ReadonlyMap<string, RmPlanningGroupDTO>,
    options: GroupMoveLockOptions = {},
): Promise<GroupMoveFence> => {
    if (options.supplierCategory) await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
    const before = await readItemGroupStates(tx, [...destinations.keys()]);
    const moves = [...destinations].flatMap(([itemId, to]): PlannedMove[] => {
        const state = before.get(itemId);
        return state && state.group !== to ? [{ itemId, from: state.group, to, months: state.months }] : [];
    });
    const units = unitsOfMoves(moves);
    await lockUnits(tx, units, "EXCLUSIVE");
    return { destinations, before, moves, units };
};

/**
 * Step 3: after the item row locks, read the group of each item and, for an item that moves, its months again. A difference
 * means a unit that this write did not lock (a group change, or a WO of a month that the first read did not see): roll back
 * with 409 RECOMMENDATION_LOCK_SET_CHANGED and the client repeats the save (AB15, AC40b, AC40c). An item that is missing or
 * in Trash in both reads is the caller's answer. A write that moves nothing still runs the group check (PV1).
 */
export const assertGroupMoveFence = async (tx: Prisma.TransactionClient, fence: GroupMoveFence): Promise<void> => {
    const now = await readItemGroupStates(tx, [...fence.destinations.keys()]);
    const moving = new Set(fence.moves.map((move) => move.itemId));
    for (const itemId of fence.destinations.keys()) {
        const first = fence.before.get(itemId);
        const second = now.get(itemId);
        if (!first && !second) continue;
        if (!first || !second || first.group !== second.group) throw lockSetChanged();
        if (moving.has(itemId) && monthsOf(first) !== monthsOf(second)) throw lockSetChanged();
    }
};

/** A WO that the move carries from its origin unit to its destination unit. */
export type MovedWorkOrder = { id: number; quantity: Prisma.Decimal; from: SignOffUnit; to: SignOffUnit };

const heldError = () => locked("Work Order sudah disetujui, dialokasikan ke PO, atau ada di unit lama yang belum selesai. Group planning tidak bisa berubah.");

/**
 * Steps 4 and 5, after the fence check and before the write. Under the unit locks and the item row locks:
 * - refuse (409 RECOMMENDATION_LOCKED) a move that carries a WO of a legacy unit that is not finished, an APPROVED WO, or a
 *   WO that holds an allocation row (A28, AC40d);
 * - refuse when any origin or destination unit is WAITING_APPROVAL or APPROVED (BR3, AC40). A legacy unit keeps DRAFT only.
 * Returns the WOs that move. A write that moves no WO gets an empty list and is never refused.
 */
export const guardGroupMove = async (tx: Prisma.TransactionClient, fence: GroupMoveFence): Promise<MovedWorkOrder[]> => {
    if (fence.moves.length === 0) return [];
    const byItem = new Map(fence.moves.map((move) => [move.itemId, move]));
    const rows = await tx.rMWorkOrder.findMany({
        where: { item_id: { in: [...byItem.keys()] }, source: "GENERAL" },
        select: { id: true, item_id: true, month: true, year: true, quantity: true, status: true },
        orderBy: { id: "asc" },
    });
    const carried = rows.flatMap((row) => {
        const move = row.item_id === null ? undefined : byItem.get(row.item_id);
        if (!move || !move.months.some((period) => period.month === row.month && period.year === row.year)) return [];
        const period = { month: row.month, year: row.year };
        return [{
            id: row.id, quantity: row.quantity, status: row.status,
            from: { scope: "RM_GROUP", group: move.from, ...period } as SignOffUnit,
            to: { scope: "RM_GROUP", group: move.to, ...period } as SignOffUnit,
        }];
    });
    if (carried.length === 0) return [];

    const flows = await resolveUnitFlows(tx, unique(carried.map((wo) => wo.from)));
    const inUnfinishedLegacy = carried.some((wo) => {
        const flow = flows.get(unitKeyOf(wo.from));
        return flow?.flow === "LEGACY" && !flow.finished;
    });
    const held = inUnfinishedLegacy || carried.some((wo) => wo.status === "APPROVED")
        || (await tx.pOWorkOrderAllocation.count({ where: { work_order_id: { in: carried.map((wo) => wo.id) } } })) > 0;
    if (held) throw heldError();

    await assertUnitStage(tx, unique(carried.flatMap((wo) => [wo.from, wo.to])), WRITER_GATE);
    return carried.map(({ id, quantity, from, to }) => ({ id, quantity, from, to }));
};

/**
 * Steps 6 and 7, after the write, in the same transaction. It checks that every item with a WO has the group that the
 * caller predicted (a different group means a unit that nobody locked: roll back with 409 RECOMMENDATION_LOCK_SET_CHANGED).
 * Then it writes `WO_MOVED_OUT` for the origin unit and `WO_MOVED_IN` for the destination unit of each moved WO (AC48), and
 * ends the empty confirmation of a unit that now holds a WO above 0 (`EMPTY_ENDED`, BR14b). A moved WO of quantity 0 leaves
 * the confirmation of its destination in place, because the content still has no WO above 0.
 */
export const recordGroupMove = async (
    tx: Prisma.TransactionClient,
    fence: GroupMoveFence,
    moved: readonly MovedWorkOrder[],
    actorEmail: string,
): Promise<void> => {
    const withWorkOrders = [...fence.before].filter(([, state]) => state.months.length > 0).map(([itemId]) => itemId);
    const after = await readItemGroupStates(tx, withWorkOrders);
    for (const itemId of withWorkOrders) {
        if (after.get(itemId)?.group !== fence.destinations.get(itemId)) throw lockSetChanged();
    }
    if (moved.length === 0) return;
    const shape = (unit: SignOffUnit) => ({
        scope: unit.scope, month: unit.month, year: unit.year,
        planning_group: unit.scope === "RM_GROUP" ? unit.group : null,
        prodev_projection_id: unit.scope === "PRODEV" ? unit.projectionId : null,
    });
    await tx.recommendationUnitEvent.createMany({
        data: moved.flatMap((wo) => [
            { ...shape(wo.from), event_type: "WO_MOVED_OUT" as const, work_order_id: wo.id, actor_email: actorEmail },
            { ...shape(wo.to), event_type: "WO_MOVED_IN" as const, work_order_id: wo.id, actor_email: actorEmail },
        ]),
    });
    await endStaleEmptyConfirmations(tx, unique(moved.flatMap((wo) => [wo.from, wo.to])), actorEmail);
};

// ---------------------------------------------------------------------------------------------------------------------
// Item Trash and restore
// ---------------------------------------------------------------------------------------------------------------------

/** The units that hold a WO of one item, and the identity of each WO (the first read of a Trash or a restore). */
export type ItemUnitFence = {
    itemId: string;
    /** The units that were locked. Empty when the item has no WO or does not match the route (type and Trash state). */
    units: readonly SignOffUnit[];
    /** `id|unit key` of each WO, sorted: the planning group, the scope, the period, and the WO set in one text. */
    identity: string;
};

/**
 * The unit of each WO of an item, whatever the Trash state of the item: a General WO takes the planning group of its item
 * (an item with an excluded SKU is in no unit), a Prodev WO its Projection, a Discontinue WO its month. Null when the item
 * does not match `type` and `trashed`: the caller's own 404 or 409 answers it.
 */
const unitsOfItemWorkOrders = async (
    tx: Prisma.TransactionClient,
    itemId: string,
    type: ItemType,
    trashed: boolean,
): Promise<Array<{ id: number; unit: SignOffUnit }> | null> => {
    const item = await tx.item.findFirst({
        where: { id: itemId, type, deleted_at: trashed ? { not: null } : null },
        select: { id: true, sku: true, type: true, plan_purchase: true },
    });
    if (!item) return null;
    const rows = await tx.rMWorkOrder.findMany({
        where: { item_id: itemId },
        select: { id: true, month: true, year: true, source: true, prodev_projection_id: true },
        orderBy: { id: "asc" },
    });
    const group = rows.some((row) => row.source === "GENERAL") && !EXCLUDED_SKUS.includes(item.sku)
        ? (await resolveItemPlanningGroups(tx, [item])).get(item.id)?.group
        : undefined;
    return rows.flatMap((row): Array<{ id: number; unit: SignOffUnit }> => {
        const period = { month: row.month, year: row.year };
        if (row.source === "DISCONTINUE") return [{ id: row.id, unit: { scope: "DISCONTINUE", ...period } }];
        if (row.source === "PRODEV") {
            return row.prodev_projection_id ? [{ id: row.id, unit: { scope: "PRODEV", projectionId: row.prodev_projection_id, ...period } }] : [];
        }
        return group ? [{ id: row.id, unit: { scope: "RM_GROUP", group, ...period } }] : [];
    });
};

const identityOf = (workOrders: ReadonlyArray<{ id: number; unit: SignOffUnit }>): string =>
    workOrders.map((wo) => `${wo.id}|${unitKeyOf(wo.unit)}`).sort().join(";");

/**
 * Steps 1 and 2 of a Trash or a restore (flow.md → WO writer guards, AC40g): read, without a lock, the units that hold a WO
 * of the item, then take their EXCLUSIVE locks in one statement. Call it before the item row lock. `type` and `trashed` are
 * the route type and the Trash state that the write needs, so an id of another type never reaches a 409.
 */
export const lockUnitsOfItemWorkOrders = async (
    tx: Prisma.TransactionClient,
    itemId: string,
    type: ItemType,
    trashed: boolean,
): Promise<ItemUnitFence> => {
    const workOrders = await unitsOfItemWorkOrders(tx, itemId, type, trashed);
    const units = unique((workOrders ?? []).map((wo) => wo.unit));
    await lockUnits(tx, units, "EXCLUSIVE");
    return { itemId, units, identity: identityOf(workOrders ?? []) };
};

/**
 * After the item row lock: read the unit identity of each WO and the WO set again. A move of the group, a new WO, or a new
 * month since the first read means a unit that this write did not lock: 409 RECOMMENDATION_LOCK_SET_CHANGED (P2-R5-F1).
 * Then refuse a new-flow unit that is WAITING_APPROVAL or APPROVED with 409 RECOMMENDATION_LOCKED (BR3). A legacy unit keeps
 * its old rule: the Trash had no WO gate. Call it with the lock held, before the write.
 */
export const guardItemTrashTransition = async (
    tx: Prisma.TransactionClient,
    fence: ItemUnitFence,
    type: ItemType,
    trashed: boolean,
): Promise<void> => {
    const now = await unitsOfItemWorkOrders(tx, fence.itemId, type, trashed);
    if (identityOf(now ?? []) !== fence.identity) throw lockSetChanged();
    if (fence.units.length === 0) return;
    const legacy = await findLegacyUnitKeys(tx, fence.units);
    await assertUnitStage(tx, fence.units.filter((unit) => !legacy.has(unitKeyOf(unit))), WRITER_GATE);
};

/**
 * After the restore write: a unit that was CONFIRMED_EMPTY and now holds a WO above 0 ends its confirmation
 * (`EMPTY_ENDED`, BR14b, AC40g). A restored WO of quantity 0 leaves it in place.
 */
export const endConfirmationsAfterRestore = async (tx: Prisma.TransactionClient, fence: ItemUnitFence, actorEmail: string): Promise<void> => {
    if (fence.units.length === 0) return;
    await endStaleEmptyConfirmations(tx, fence.units, actorEmail);
};
