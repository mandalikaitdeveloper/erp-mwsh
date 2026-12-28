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

/** 409 RECOMMENDATION_LOCK_SET_CHANGED: what decides the lock set changed after the read that built it. The client repeats the write. */
export const lockSetChanged = () => new ConflictError(stageMessages.changed, RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_LOCK_SET_CHANGED);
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
 * The planning group of each live item now (each item in Trash with `trashed`: the item of a restore row), and the months in
 * which it has a General WO (an item with an excluded SKU is in no unit, so it has none). Two batched reads and one for the
 * months, whatever the number of items (D09).
 */
const readItemGroupStates = async (tx: Prisma.TransactionClient, itemIds: readonly string[], trashed = false): Promise<Map<string, ItemGroupState>> => {
    if (itemIds.length === 0) return new Map();
    const items = await tx.item.findMany({
        where: { id: { in: [...itemIds] }, deleted_at: trashed ? { not: null } : null },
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

const unitsOfMoves = (moves: readonly PlannedMove[]): SignOffUnit[] =>
    unique(moves.flatMap((move) => move.months.flatMap((period): SignOffUnit[] => [
        { scope: "RM_GROUP", group: move.from, ...period },
        { scope: "RM_GROUP", group: move.to, ...period },
    ])));

/**
 * Steps 1 and 2 (flow.md → Planning group move). Reads, without a lock, the group of each item and its months, then takes
 * the EXCLUSIVE locks of every origin and destination unit in one statement. A write whose group does not change takes no
 * unit lock (PV1). Call it before any supplier or item row lock. A caller whose prediction reads a candidate supplier takes the
 * shared SUPPLIER_CATEGORY lock (lock 1) BEFORE it predicts, never here: the prediction is an argument of this call (B1-R1-F1).
 */
export const lockGroupMoveUnits = async (
    tx: Prisma.TransactionClient,
    destinations: ReadonlyMap<string, RmPlanningGroupDTO>,
): Promise<GroupMoveFence> => {
    const before = await readItemGroupStates(tx, [...destinations.keys()]);
    const moves = movesOf(destinations, before);
    const units = unitsOfMoves(moves);
    await lockUnits(tx, units, "EXCLUSIVE");
    return { destinations, before, moves, units };
};

/** The items whose predicted group differs from the group now. */
const movesOf = (destinations: ReadonlyMap<string, RmPlanningGroupDTO>, before: ReadonlyMap<string, ItemGroupState>): PlannedMove[] =>
    [...destinations].flatMap(([itemId, to]): PlannedMove[] => {
        const state = before.get(itemId);
        return state && state.group !== to ? [{ itemId, from: state.group, to, months: state.months }] : [];
    });

/**
 * Step 3: after the item row locks, read the group of each item and, for an item that moves, its months again. A difference
 * means a unit that this write did not lock (a group change, or a WO of a month that the first read did not see): roll back
 * with 409 RECOMMENDATION_LOCK_SET_CHANGED and the client repeats the save (AB15, AC40b, AC40c). An item that is missing or
 * in Trash in both reads is the caller's answer. A write that moves nothing still runs the group check (PV1).
 */
export const assertGroupMoveFence = async (tx: Prisma.TransactionClient, fence: GroupMoveFence, trashed = false): Promise<void> => {
    const now = await readItemGroupStates(tx, [...fence.destinations.keys()], trashed);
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
    // BE-R2-F1: check every item of the write that holds a General WO now, not only the items that had one at the first read. A WO
    // that appeared after that read sits in a unit that nobody locked when the actual group is not the predicted one. One statement
    // finds the holders; the group read covers only them and the items of the first read.
    const holders = fence.destinations.size === 0 ? [] : await tx.rMWorkOrder.findMany({
        where: { item_id: { in: [...fence.destinations.keys()] }, source: "GENERAL" },
        distinct: ["item_id"],
        select: { item_id: true },
    });
    const hadWorkOrders = (itemId: string) => (fence.before.get(itemId)?.months.length ?? 0) > 0;
    const toCheck = [...new Set([
        ...[...fence.before].filter(([itemId]) => hadWorkOrders(itemId)).map(([itemId]) => itemId),
        ...holders.flatMap((row) => (row.item_id === null ? [] : [row.item_id])),
    ])];
    const after = await readItemGroupStates(tx, toCheck);
    for (const itemId of toCheck) {
        if (!hadWorkOrders(itemId) && (after.get(itemId)?.months.length ?? 0) === 0) continue;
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
type ItemWorkOrderUnit = { id: number; unit: SignOffUnit };

/**
 * The same read for many items, in three statements whatever the number of items (D09). An item that does not match `type`
 * and `trashed` has no entry. `groupOverride` gives the planning group of an item that replaces the stored one (the group
 * that an import row gives to a trashed item that it restores).
 */
const unitsOfItemsWorkOrders = async (
    tx: Prisma.TransactionClient,
    itemIds: readonly string[],
    type: ItemType,
    trashed: boolean,
    groupOverride?: ReadonlyMap<string, RmPlanningGroupDTO>,
): Promise<Map<string, ItemWorkOrderUnit[]>> => {
    const result = new Map<string, ItemWorkOrderUnit[]>();
    if (itemIds.length === 0) return result;
    const items = await tx.item.findMany({
        where: { id: { in: [...itemIds] }, type, deleted_at: trashed ? { not: null } : null },
        select: { id: true, sku: true, type: true, plan_purchase: true },
    });
    if (items.length === 0) return result;
    const rows = await tx.rMWorkOrder.findMany({
        where: { item_id: { in: items.map((item) => item.id) } },
        select: { id: true, item_id: true, month: true, year: true, source: true, prodev_projection_id: true },
        orderBy: { id: "asc" },
    });
    const general = new Set(rows.filter((row) => row.source === "GENERAL").map((row) => row.item_id));
    const needGroup = items.filter((item) => general.has(item.id) && !EXCLUDED_SKUS.includes(item.sku) && !groupOverride?.has(item.id));
    const groups = await resolveItemPlanningGroups(tx, needGroup);
    for (const item of items) {
        const group = EXCLUDED_SKUS.includes(item.sku) || !general.has(item.id) ? undefined : groupOverride?.get(item.id) ?? groups.get(item.id)?.group;
        result.set(item.id, rows.filter((row) => row.item_id === item.id).flatMap((row): ItemWorkOrderUnit[] => {
            const period = { month: row.month, year: row.year };
            if (row.source === "DISCONTINUE") return [{ id: row.id, unit: { scope: "DISCONTINUE", ...period } }];
            if (row.source === "PRODEV") {
                return row.prodev_projection_id ? [{ id: row.id, unit: { scope: "PRODEV", projectionId: row.prodev_projection_id, ...period } }] : [];
            }
            return group ? [{ id: row.id, unit: { scope: "RM_GROUP", group, ...period } }] : [];
        }));
    }
    return result;
};

const unitsOfItemWorkOrders = async (
    tx: Prisma.TransactionClient,
    itemId: string,
    type: ItemType,
    trashed: boolean,
): Promise<ItemWorkOrderUnit[] | null> => (await unitsOfItemsWorkOrders(tx, [itemId], type, trashed)).get(itemId) ?? null;

const identityOf = (workOrders: ReadonlyArray<{ id: number; unit: SignOffUnit }>): string =>
    workOrders.map((wo) => `${wo.id}|${unitKeyOf(wo.unit)}`).sort().join(";");

/**
 * Steps 1 and 2 of a Trash or a restore (flow.md → WO writer guards, AC40g): read, without a lock, the units that hold a WO
 * of the item, then take their EXCLUSIVE locks in one statement. Call it before the item row lock. `type` and `trashed` are
 * the route type and the Trash state that the write needs, so an id of another type never reaches a 409.
 * A restore passes `supplierCategory`: the planning group of a trashed item follows its preferred supplier, and the supplier
 * writers skip an item in Trash, so the restore takes the shared SUPPLIER_CATEGORY lock (lock 1) before it reads the units and
 * keeps it until commit (C1-R1-F1).
 */
export const lockUnitsOfItemWorkOrders = async (
    tx: Prisma.TransactionClient,
    itemId: string,
    type: ItemType,
    trashed: boolean,
    options: { supplierCategory?: boolean } = {},
): Promise<ItemUnitFence> => {
    if (options.supplierCategory) await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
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

/** The units that hold a WO of several items, and the identity of those WOs (the first read of a Trash of many items). */
export type ItemsUnitFence = {
    itemIds: readonly string[];
    type: ItemType;
    trashed: boolean;
    /** The units that were locked. Empty when no item has a WO. */
    units: readonly SignOffUnit[];
    identity: string;
};

/**
 * The Trash of several items in one write (the Prodev Projection edit and delete move the items that Prodev created to Trash,
 * C3-R1-F1, BR3, BR15, BR16, D14): the same steps as `lockUnitsOfItemWorkOrders`, for the units of all the items at once. The
 * EXCLUSIVE unit locks come from one statement in ascending key (lock 2), before any item row lock. Items that do not match
 * `type` and `trashed` have no WO here: the caller's own checks answer them.
 */
export const lockUnitsOfItemsWorkOrders = async (
    tx: Prisma.TransactionClient,
    itemIds: readonly string[],
    type: ItemType,
    trashed: boolean,
): Promise<ItemsUnitFence> => {
    const byItem = await unitsOfItemsWorkOrders(tx, itemIds, type, trashed);
    const workOrders = [...byItem.values()].flat();
    const units = unique(workOrders.map((wo) => wo.unit));
    await lockUnits(tx, units, "EXCLUSIVE");
    return { itemIds, type, trashed, units, identity: identityOf(workOrders) };
};

/**
 * After the item row locks: read the unit identity of every WO of the items again. A move of a group, a new WO, or a new month
 * since the first read is a unit that this write did not lock: 409 RECOMMENDATION_LOCK_SET_CHANGED. Then refuse a new-flow unit
 * that is WAITING_APPROVAL or APPROVED with 409 RECOMMENDATION_LOCKED, as `guardItemTrashTransition` does for one item (BR3).
 * A legacy unit keeps its old rule.
 */
export const guardItemsTrashTransition = async (tx: Prisma.TransactionClient, fence: ItemsUnitFence): Promise<void> => {
    const now = await unitsOfItemsWorkOrders(tx, fence.itemIds, fence.type, fence.trashed);
    if (identityOf([...now.values()].flat()) !== fence.identity) throw lockSetChanged();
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

// ---------------------------------------------------------------------------------------------------------------------
// Supplier writers (T26: PD1, PE3, AC40e, AC40f)
// ---------------------------------------------------------------------------------------------------------------------

/** What a supplier write leaves in the columns that decide a planning group (README BR3, A14). */
export type SupplierAfterWrite = { id: number; source: "LOCAL" | "IMPORT"; isFragrance: boolean; deleted: boolean };

type SupplierStored = { source: "LOCAL" | "IMPORT"; isFragrance: boolean; deleted: boolean };

// The group columns of a supplier: a Fragrance supplier gives FFO whatever its `source` (rm-planning.utils.ts:69-73).
const storedKey = (stored: SupplierStored | undefined): string =>
    stored ? `${stored.isFragrance ? "FRAGRANCE" : stored.source}|${stored.deleted}` : "missing";

/**
 * The planning group that each live item has after the supplier writes: every item that prefers one of the suppliers, with
 * the preferred supplier row read as `after` says (a deleted supplier gives no row, a restored one gives its row back). Three
 * batched reads and no lock (D09).
 */
export const predictGroupsAfterSupplierWrites = async (
    tx: Prisma.TransactionClient,
    after: readonly SupplierAfterWrite[],
): Promise<Map<string, RmPlanningGroupDTO>> => {
    if (after.length === 0) return new Map();
    const afterById = new Map(after.map((supplier) => [supplier.id, supplier]));
    const supplierIds = [...afterById.keys()];
    const links = await tx.itemSupplier.findMany({
        where: { supplier_id: { in: supplierIds }, is_preferred: true, item: { deleted_at: null } },
        select: { item_id: true },
        distinct: ["item_id"],
    });
    const itemIds = links.map((link) => link.item_id);
    if (itemIds.length === 0) return new Map();
    const [items, preferredRows] = await Promise.all([
        tx.item.findMany({ where: { id: { in: itemIds } }, select: { id: true, sku: true, type: true, plan_purchase: true, category: { select: { slug: true } } } }),
        tx.itemSupplier.findMany({
            where: { item_id: { in: itemIds }, is_preferred: true, OR: [{ supplier: { deleted_at: null } }, { supplier_id: { in: supplierIds } }] },
            select: { item_id: true, supplier_id: true, supplier: { select: { is_fragrance: true, source: true } } },
            orderBy: { id: "asc" },
        }),
    ]);
    const preferredByItem = new Map<string, PreferredSupplierGroupRow[]>();
    for (const row of preferredRows) {
        const changed = afterById.get(row.supplier_id);
        const kind = changed ? (changed.deleted ? null : { is_fragrance: changed.isFragrance, source: changed.source }) : { is_fragrance: row.supplier.is_fragrance, source: row.supplier.source };
        if (kind) preferredByItem.set(row.item_id, [...(preferredByItem.get(row.item_id) ?? []), kind]);
    }
    return new Map(items.map((item) => [
        item.id,
        predictPlanningGroup(item, { planPurchase: item.plan_purchase, categorySlug: item.category.slug, preferred: preferredByItem.get(item.id) ?? [] }),
    ]));
};

/** The locks of a supplier write. `beginSupplierWrite` returns it; `finishSupplierWrite` reads it. */
export type SupplierWriteFence = GroupMoveFence & {
    after: readonly SupplierAfterWrite[];
    /** The group columns of each supplier at the first read. Empty when the write changes none of them (no lock is taken). */
    stored: ReadonlyMap<number, string>;
};

const readSuppliersStored = async (tx: Prisma.TransactionClient, ids: readonly number[]): Promise<Map<number, string>> => {
    const rows = await tx.supplier.findMany({ where: { id: { in: [...ids] } }, select: { id: true, source: true, is_fragrance: true, deleted_at: true } });
    return new Map(rows.map((row) => [row.id, storedKey({ source: row.source, isFragrance: row.is_fragrance, deleted: row.deleted_at !== null })]));
};

/**
 * Steps 1 to 5 of the planning group move for a supplier write (flow.md → Planning group move, PD1). The caller holds the
 * exclusive SUPPLIER_CATEGORY lock already (lock 1). This reads the items that prefer the suppliers and their groups, takes the
 * EXCLUSIVE locks of every origin and destination unit in one statement (lock 2), then the supplier rows (lock 3) and the
 * item rows in ascending id (lock 5). It reads the suppliers, the items, the groups, and the months again after those locks
 * and answers 409 RECOMMENDATION_LOCK_SET_CHANGED when they differ (AC40f). Last it refuses a move that carries a held WO or
 * touches a WAITING_APPROVAL or APPROVED unit with 409 RECOMMENDATION_LOCKED (A28, BR3). A write that changes no group column
 * takes none of these locks and is never refused.
 */
export const beginSupplierWrite = async (
    tx: Prisma.TransactionClient,
    after: readonly SupplierAfterWrite[],
): Promise<{ fence: SupplierWriteFence; moved: MovedWorkOrder[] }> => {
    const stored = await readSuppliersStored(tx, after.map((supplier) => supplier.id));
    const unchanged = after.every((supplier) => stored.get(supplier.id) === storedKey(supplier));
    if (unchanged) {
        const none: SupplierWriteFence = { destinations: new Map(), before: new Map(), moves: [], units: [], after: [], stored: new Map() };
        return { fence: none, moved: [] };
    }
    const destinations = await predictGroupsAfterSupplierWrites(tx, after);
    const fence: SupplierWriteFence = { ...(await lockGroupMoveUnits(tx, destinations)), after, stored };
    await tx.$queryRaw`SELECT id FROM suppliers WHERE id = ANY(${after.map((supplier) => supplier.id)}::int[]) ORDER BY id FOR UPDATE`;
    const itemIds = [...destinations.keys()].sort();
    if (itemIds.length > 0) await tx.$queryRaw`SELECT id FROM items WHERE id = ANY(${itemIds}::text[]) ORDER BY id FOR UPDATE`;

    const storedNow = await readSuppliersStored(tx, after.map((supplier) => supplier.id));
    if ([...stored].some(([id, key]) => storedNow.get(id) !== key)) throw lockSetChanged();
    await assertGroupMoveFence(tx, fence);
    const now = await predictGroupsAfterSupplierWrites(tx, after);
    if (now.size !== destinations.size || [...now].some(([id, group]) => destinations.get(id) !== group)) throw lockSetChanged();
    return { fence, moved: await guardGroupMove(tx, fence) };
};

/** Steps 6 and 7 for a supplier write, after the write, in the same transaction. */
export const finishSupplierWrite = async (
    tx: Prisma.TransactionClient,
    begun: { fence: SupplierWriteFence; moved: readonly MovedWorkOrder[] },
    actorEmail: string,
): Promise<void> => {
    if (begun.fence.after.length === 0) return;
    await recordGroupMove(tx, begun.fence, begun.moved, actorEmail);
};

// ---------------------------------------------------------------------------------------------------------------------
// Item import batch (T26: PE3, P2-R5-F2)
// ---------------------------------------------------------------------------------------------------------------------

/** What an import row sets that decides the planning group of its item. */
export type ItemRowGroupInput = {
    sku: string;
    categorySlug: string;
    /** FG only: the setting of the row; `undefined` keeps the stored one. */
    planPurchase: boolean | undefined;
    /** The supplier cell, in upper case; `undefined` when the row has none (the stored preferred supplier stays). */
    supplierCode: string | undefined;
};

export type ItemBatchPlan = {
    /** The group of each live item after the rows (an update row). */
    destinations: ReadonlyMap<string, RmPlanningGroupDTO>;
    /** The group of each trashed item after the rows (a restore row). */
    restoreDestinations: ReadonlyMap<string, RmPlanningGroupDTO>;
};

/**
 * The planning group that each existing item of the batch has after its row, in four batched reads without a lock. The rows
 * of an item that does not exist, or has another type, are the batch's own answer. The prediction is a superset of what the
 * batch writes: a row that fails its own check later is simply not guarded.
 */
export const planItemBatchGroups = async (
    tx: Prisma.TransactionClient,
    type: ItemType,
    rows: readonly ItemRowGroupInput[],
): Promise<ItemBatchPlan> => {
    const empty: ItemBatchPlan = { destinations: new Map(), restoreDestinations: new Map() };
    if (rows.length === 0) return empty;
    const items = await tx.item.findMany({
        where: { sku: { in: rows.map((row) => row.sku) }, type },
        select: { id: true, sku: true, type: true, plan_purchase: true, deleted_at: true },
    });
    if (items.length === 0) return empty;
    const codes = [...new Set(rows.flatMap((row) => (row.supplierCode === undefined ? [] : [row.supplierCode])))];
    const [storedLinks, codeKinds] = await Promise.all([
        tx.itemSupplier.findMany({
            where: { item_id: { in: items.map((item) => item.id) }, is_preferred: true, supplier: { deleted_at: null } },
            select: { item_id: true, supplier: { select: { is_fragrance: true, source: true } } },
            orderBy: { id: "asc" },
        }),
        codes.length === 0 ? [] : tx.supplier.findMany({ where: { code: { in: codes }, deleted_at: null }, select: { code: true, is_fragrance: true, source: true } }),
    ]);
    const storedByItem = new Map<string, PreferredSupplierGroupRow[]>();
    for (const link of storedLinks) storedByItem.set(link.item_id, [...(storedByItem.get(link.item_id) ?? []), link.supplier]);
    const kindByCode = new Map(codeKinds.map((supplier) => [supplier.code, { is_fragrance: supplier.is_fragrance, source: supplier.source }]));
    const rowBySku = new Map(rows.map((row) => [row.sku, row]));
    const destinations = new Map<string, RmPlanningGroupDTO>();
    const restoreDestinations = new Map<string, RmPlanningGroupDTO>();
    for (const item of items) {
        const row = rowBySku.get(item.sku);
        if (!row) continue;
        const kind = row.supplierCode === undefined ? undefined : kindByCode.get(row.supplierCode);
        const group = predictPlanningGroup(item, {
            planPurchase: type === "FG" ? row.planPurchase ?? item.plan_purchase : item.plan_purchase,
            categorySlug: row.categorySlug,
            preferred: kind ? [kind] : storedByItem.get(item.id) ?? [],
        });
        (item.deleted_at === null ? destinations : restoreDestinations).set(item.id, group);
    }
    return { destinations, restoreDestinations };
};

/**
 * The plan of an item import batch under the shared SUPPLIER_CATEGORY lock (lock 1). A batch with a supplier cell takes the lock
 * before the first read. A batch with a restore row takes it too, because the planning group of a trashed item follows its
 * preferred supplier and the supplier writers skip an item in Trash: the batch that found a restore row takes the lock and
 * plans again, so the prediction never comes from before the lock (C1-R1-F1, F3). A batch of live items without a supplier
 * cell takes none. The lock stays until commit.
 */
export const planItemBatch = async (
    tx: Prisma.TransactionClient,
    type: ItemType,
    rows: readonly ItemRowGroupInput[],
    options: { supplierCategory: boolean },
): Promise<ItemBatchPlan> => {
    if (options.supplierCategory) await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
    const plan = await planItemBatchGroups(tx, type, rows);
    if (options.supplierCategory || plan.restoreDestinations.size === 0) return plan;
    await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
    return planItemBatchGroups(tx, type, rows);
};

/** The locks of an item import batch. `lockItemBatchUnits` returns it; the later steps read it. */
export type ItemBatchFence = {
    type: ItemType;
    move: GroupMoveFence;
    /** The group move of the restore rows: a trashed item that a row restores into another planning group (A28, AC48). */
    restoreMove: GroupMoveFence;
    /** The Trash state of each item of the plan as the first read saw it: true for an item in Trash (a restore row). */
    trashed: ReadonlyMap<string, boolean>;
    /** `id|unit key` of each WO of each trashed item that a row restores, as the first read saw it. */
    restoreIdentity: ReadonlyMap<string, string>;
    /** The units that a restore row of the item puts its WOs back into: the units of the stored group and of the new group. */
    restoreUnits: ReadonlyMap<string, readonly SignOffUnit[]>;
};

/**
 * Steps 1 and 2 of an item import batch. Call it after `planItemBatch` and before the supplier and item row locks of the
 * batch. It reads, without a lock, the group of each item and its months (update rows), the group of each trashed item and its
 * months (restore rows), and the units that hold a WO of each trashed item, then takes the EXCLUSIVE locks of all those units in
 * one statement (lock 2).
 */
export const lockItemBatchUnits = async (
    tx: Prisma.TransactionClient,
    type: ItemType,
    plan: ItemBatchPlan,
): Promise<ItemBatchFence> => {
    const restoreIds = [...plan.restoreDestinations.keys()];
    const [before, restoreBefore] = await Promise.all([
        readItemGroupStates(tx, [...plan.destinations.keys()]),
        readItemGroupStates(tx, restoreIds, true),
    ]);
    const moves = movesOf(plan.destinations, before);
    const restoreMoves = movesOf(plan.restoreDestinations, restoreBefore);
    const [stored, moved] = await Promise.all([
        unitsOfItemsWorkOrders(tx, restoreIds, type, true),
        unitsOfItemsWorkOrders(tx, restoreIds, type, true, plan.restoreDestinations),
    ]);
    const restoreUnits = new Map(restoreIds.map((id) => [id, unique([...(stored.get(id) ?? []), ...(moved.get(id) ?? [])].map((wo) => wo.unit))]));
    const moveUnits = unitsOfMoves(moves);
    const restoreMoveUnits = unitsOfMoves(restoreMoves);
    await lockUnits(tx, unique([...moveUnits, ...restoreMoveUnits, ...[...restoreUnits.values()].flat()]), "EXCLUSIVE");
    return {
        type,
        move: { destinations: plan.destinations, before, moves, units: moveUnits },
        restoreMove: { destinations: plan.restoreDestinations, before: restoreBefore, moves: restoreMoves, units: restoreMoveUnits },
        trashed: new Map<string, boolean>([...[...plan.destinations.keys()].map((id): [string, boolean] => [id, false]), ...restoreIds.map((id): [string, boolean] => [id, true])]),
        restoreIdentity: new Map(restoreIds.map((id) => [id, identityOf(stored.get(id) ?? [])])),
        restoreUnits,
    };
};

/**
 * Step 3, after the item row locks. The Trash state of each item of the plan is read again: an item that the first read
 * classified as live and that is in Trash now (or the other way) has the wrong lock set, and so does an item that the first
 * read missed (C1-R1-F2). Then the group and the months of each live item, the group of each trashed item, and the units that
 * hold a WO of each trashed item are read again. A difference means a unit that this batch did not lock: 409
 * RECOMMENDATION_LOCK_SET_CHANGED. An item that no row holds any more is the caller's answer.
 * `locked` are the rows that the batch locked by SKU: a row of the batch type that the first plan did not know is an item that
 * another writer created after the plan (with its WOs), so its units were not locked: 409 as well (C1-R2-F1).
 */
export const assertItemBatchFence = async (
    tx: Prisma.TransactionClient,
    fence: ItemBatchFence,
    locked: ReadonlyArray<{ id: string; type: string }> = [],
): Promise<void> => {
    if (locked.some((row) => row.type === fence.type && !fence.trashed.has(row.id))) throw lockSetChanged();
    const ids = [...fence.trashed.keys()];
    if (ids.length > 0) {
        const rows = await tx.item.findMany({ where: { id: { in: ids }, type: fence.type }, select: { id: true, deleted_at: true } });
        for (const row of rows) {
            if ((row.deleted_at !== null) !== fence.trashed.get(row.id)) throw lockSetChanged();
        }
    }
    await assertGroupMoveFence(tx, fence.move);
    await assertGroupMoveFence(tx, fence.restoreMove, true);
    const restoreIds = [...fence.restoreIdentity.keys()];
    if (restoreIds.length === 0) return;
    const now = await unitsOfItemsWorkOrders(tx, restoreIds, fence.type, true);
    for (const id of restoreIds) {
        if (identityOf(now.get(id) ?? []) !== fence.restoreIdentity.get(id)) throw lockSetChanged();
    }
};

/** The batch rows that the batch writes: the items of the update rows, and among them the trashed items that it restores. */
export type ItemBatchWritten = { itemIds: ReadonlySet<string>; restoredIds: ReadonlySet<string> };

export type ItemBatchGuard = { move: GroupMoveFence; moved: MovedWorkOrder[]; restoredUnits: SignOffUnit[] };

/**
 * Steps 4 and 5, before the first write, for the rows that the batch writes only: a WO of an unfinished legacy unit, an
 * APPROVED WO, or a WO with an allocation refuses the batch (A28), and a WAITING_APPROVAL or APPROVED unit refuses it (BR3).
 * A restore row follows the guard of the Trash and restore of T25: a legacy unit keeps its old rule. A restore row that changes
 * the planning group of its item is a move as well: its WOs follow the same A28 refusals and write the same move rows (C1-R1-F6).
 */
export const guardItemBatch = async (tx: Prisma.TransactionClient, fence: ItemBatchFence, written: ItemBatchWritten): Promise<ItemBatchGuard> => {
    const kept = <T>(entries: ReadonlyMap<string, T>) => new Map([...entries].filter(([id]) => written.itemIds.has(id)));
    const narrowed: GroupMoveFence = {
        destinations: new Map([...kept(fence.move.destinations), ...kept(fence.restoreMove.destinations)]),
        before: new Map([...kept(fence.move.before), ...kept(fence.restoreMove.before)]),
        moves: [...fence.move.moves, ...fence.restoreMove.moves].filter((move) => written.itemIds.has(move.itemId)),
        units: unique([...fence.move.units, ...fence.restoreMove.units]),
    };
    const moved = await guardGroupMove(tx, narrowed);
    const restoredUnits = unique([...written.restoredIds].flatMap((id) => fence.restoreUnits.get(id) ?? []));
    if (restoredUnits.length > 0) {
        const legacy = await findLegacyUnitKeys(tx, restoredUnits);
        await assertUnitStage(tx, restoredUnits.filter((unit) => !legacy.has(unitKeyOf(unit))), WRITER_GATE);
    }
    return { move: narrowed, moved, restoredUnits };
};

/** Steps 6 and 7, after the batch write: the move rows, and the end of an empty confirmation that a restored WO above 0 breaks. */
export const recordItemBatch = async (tx: Prisma.TransactionClient, guarded: ItemBatchGuard, actorEmail: string): Promise<void> => {
    await recordGroupMove(tx, guarded.move, guarded.moved, actorEmail);
    if (guarded.restoredUnits.length > 0) await endStaleEmptyConfirmations(tx, guarded.restoredUnits, actorEmail);
};
