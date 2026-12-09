import { Prisma, type RecommendationSignOff, type RecommendationSignOffRole } from "@prisma/client";
import type { RecommendationStageDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { AppError } from "../../../../../lib/errors.js";
import { fetchPlanningGroupMap } from "../../rm/internal/rm-planning.legacy.shared.js";
import { resolveItemPlanningGroups } from "../../rm/internal/rm-planning.item-scope.shared.js";
import { loadUnitContents, unitKeyOf, type SignOffUnit, type UnitContent } from "./sign-off-content.shared.js";

export { unitKeyOf };

/**
 * Stage of a Recommendation unit (docs/modules/forecast/wo-signature/flow.md → Unit stages, BR21-BR30).
 * The stage is computed, never stored: from the active MAKER row (valid against the current fingerprint) and the
 * active APPROVER row. A stale maker row counts as DRAFT (A8). It takes the database client as an argument:
 * `forecast/internal` never imports the Prisma singleton.
 */
export type UnitStage = RecommendationStageDTO;

export type UnitState = {
    stage: UnitStage;
    fingerprint: string;
    workOrderIds: number[];
    maker: RecommendationSignOff | null;
    approver: RecommendationSignOff | null;
};

/** The active row of a unit for one role (partial unique: at most one). */
export const unitWhere = (unit: SignOffUnit, role: RecommendationSignOffRole): Prisma.RecommendationSignOffWhereInput => ({
    scope: unit.scope,
    month: unit.month,
    year: unit.year,
    role,
    ended_at: null,
    ...(unit.scope === "RM_GROUP" ? { planning_group: unit.group } : {}),
    ...(unit.scope === "PRODEV" ? { prodev_projection_id: unit.projectionId } : {}),
});

/** The map key of the active sign-off row of a unit. It matches `unitKeyOf` of the unit that the row belongs to. */
const unitKeyOfRow = (row: RecommendationSignOff): string => {
    const period = `${row.year}-${String(row.month).padStart(2, "0")}`;
    if (row.scope === "RM_GROUP") return `RM_GROUP:${row.planning_group}:${period}`;
    if (row.scope === "PRODEV") return `PRODEV:${row.prodev_projection_id}:${period}`;
    return `DISCONTINUE:${period}`;
};

/**
 * Computes the stage of many units, keyed by `unitKeyOf`. A DIRILIS unit needs an approver row signed against the current
 * fingerprint. The content reads are one per scope and the active rows are one read, so the number of queries does not
 * depend on the number of units (D09).
 */
export const computeUnitStages = async (db: Prisma.TransactionClient, units: readonly SignOffUnit[]): Promise<Map<string, UnitState>> => {
    const distinct = new Map<string, SignOffUnit>();
    for (const unit of units) distinct.set(unitKeyOf(unit), unit);
    if (distinct.size === 0) return new Map();
    const contents = await loadUnitContents(db, [...distinct.values()]);
    const rows = await db.recommendationSignOff.findMany({
        where: { OR: [...distinct.values()].flatMap((unit) => [unitWhere(unit, "MAKER"), unitWhere(unit, "APPROVER")]) },
    });
    const active = new Map<string, { maker: RecommendationSignOff | null; approver: RecommendationSignOff | null }>();
    for (const row of rows) {
        const entry = active.get(unitKeyOfRow(row)) ?? { maker: null, approver: null };
        if (row.role === "MAKER") entry.maker = row;
        else entry.approver = row;
        active.set(unitKeyOfRow(row), entry);
    }
    return new Map([...distinct.keys()].map((key): [string, UnitState] => {
        const content = contents.get(key) as UnitContent;
        const { maker, approver } = active.get(key) ?? { maker: null, approver: null };
        const makerValid = maker !== null && maker.fingerprint === content.fingerprint;
        const stage: UnitStage = !makerValid ? "DRAFT" : approver !== null && approver.fingerprint === content.fingerprint ? "DIRILIS" : "DIAJUKAN";
        return [key, { stage, fingerprint: content.fingerprint, workOrderIds: content.workOrderIds, maker, approver }];
    }));
};

/** Computes the stage of one unit (the batch reader with one unit). */
export const computeUnitStage = async (db: Prisma.TransactionClient, unit: SignOffUnit): Promise<UnitState> =>
    (await computeUnitStages(db, [unit])).get(unitKeyOf(unit)) as UnitState;

const LOCK_NAMESPACE = "recommendation_unit";

/**
 * Transaction-scoped advisory lock per unit (flow.md → Concurrency; pattern of `forecast.period-lock.shared.ts`).
 * Maker and approver sign and revoke take EXCLUSIVE as their first lock. WO writers, approve, correction, and the PO
 * writers that add an allocation take SHARED for every unit they touch. Keys are taken in ascending order.
 */
export const lockUnits = async (
    tx: Prisma.TransactionClient,
    units: ReadonlyArray<SignOffUnit | null>,
    mode: "SHARED" | "EXCLUSIVE",
): Promise<void> => {
    const keys = [...new Set(units.flatMap((unit) => (unit ? [unitKeyOf(unit)] : [])))].sort();
    for (const key of keys) {
        if (mode === "SHARED") await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(hashtext(${LOCK_NAMESPACE}), hashtext(${key}))::text AS locked`;
        else await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${LOCK_NAMESPACE}), hashtext(${key}))::text AS locked`;
    }
};

/** What decides the unit of a Work Order. A Work Order that does not exist yet has no `id`. */
export type WorkOrderRef = {
    id?: number;
    /** Old Work Orders carry `rm_id`; an item Work Order (S3b-1, BR3) carries `item_id` and a null `rm_id`. */
    rm_id: string | null;
    item_id?: string | null;
    month: number;
    year: number;
    source: "GENERAL" | "PRODEV" | "DISCONTINUE";
    prodev_projection_id: string | null;
};

/**
 * The unit of each Work Order, in the order of `refs` (one batched group read, D09). A General WO takes the planning
 * group of its RM now; an RM with no group is in no unit, so the unit is null (that WO can never be signed).
 */
export const unitsOfWorkOrders = async (
    db: Prisma.TransactionClient,
    refs: readonly WorkOrderRef[],
): Promise<Array<SignOffUnit | null>> => {
    const generalRefs = refs.filter((ref) => ref.source === "GENERAL");
    const generalRms = [...new Set(generalRefs.flatMap((ref) => (ref.item_id ? [] : ref.rm_id ? [ref.rm_id] : [])))];
    const generalItems = [...new Set(generalRefs.flatMap((ref) => (ref.item_id ? [ref.item_id] : [])))];
    const [groups, itemGroups] = await Promise.all([
        fetchPlanningGroupMap(db, generalRms),
        generalItems.length > 0 ? resolveItemGroupsOf(db, generalItems) : Promise.resolve(new Map<string, RmPlanningGroupDTO>()),
    ]);
    return refs.map((ref): SignOffUnit | null => {
        if (ref.source === "DISCONTINUE") return { scope: "DISCONTINUE", month: ref.month, year: ref.year };
        if (ref.source === "PRODEV") {
            return ref.prodev_projection_id ? { scope: "PRODEV", projectionId: ref.prodev_projection_id, month: ref.month, year: ref.year } : null;
        }
        const group = ref.item_id ? itemGroups.get(ref.item_id) ?? null : ref.rm_id ? groups.get(ref.rm_id)?.group ?? null : null;
        return group ? { scope: "RM_GROUP", group, month: ref.month, year: ref.year } : null;
    });
};

/** Planning group of each item (BR10, BR11), in two batched reads; an item that is not live has no group. */
const resolveItemGroupsOf = async (db: Prisma.TransactionClient, itemIds: readonly string[]): Promise<Map<string, RmPlanningGroupDTO>> => {
    const items = await db.item.findMany({
        where: { id: { in: [...itemIds] }, deleted_at: null },
        select: { id: true, sku: true, type: true, plan_purchase: true },
    });
    const info = await resolveItemPlanningGroups(db, items);
    return new Map(items.flatMap((item) => { const group = info.get(item.id)?.group; return group ? [[item.id, group] as const] : []; }));
};

/** Same as `unitsOfWorkOrders`, keyed by Work Order id (refs without an id are skipped). */
export const resolveWorkOrderUnits = async (
    db: Prisma.TransactionClient,
    refs: readonly WorkOrderRef[],
): Promise<Map<number, SignOffUnit | null>> => {
    const units = await unitsOfWorkOrders(db, refs);
    const result = new Map<number, SignOffUnit | null>();
    refs.forEach((ref, index) => { if (ref.id !== undefined) result.set(ref.id, units[index] ?? null); });
    return result;
};

/** Stage of each distinct unit, keyed by `unitKeyOf`. Batched: the number of queries does not depend on the number of units (D09). */
export const loadStages = async (db: Prisma.TransactionClient, units: ReadonlyArray<SignOffUnit | null>): Promise<Map<string, UnitStage>> => {
    const states = await computeUnitStages(db, units.filter((unit): unit is SignOffUnit => unit !== null));
    return new Map([...states].map(([key, state]) => [key, state.stage]));
};

/** A unit that is null (no group) cannot be signed, so it is DRAFT. */
export const stageOf = (stages: ReadonlyMap<string, UnitStage>, unit: SignOffUnit | null): UnitStage =>
    unit ? stages.get(unitKeyOf(unit)) ?? "DRAFT" : "DRAFT";

export type StageGate = { allow: readonly UnitStage[]; refuse: (stage: UnitStage, unit: SignOffUnit | null) => AppError };

/**
 * The gate every WO writer, approve, correction, and PO allocation writer runs (flow.md → Gate points). Call it after the
 * unit locks and the row locks. It throws `gate.refuse(stage)` for the first unit whose stage is not allowed.
 * Callers drop legacy Work Orders (BR30) from `units` before the call when the gate admits them.
 */
export const assertUnitStage = async (
    db: Prisma.TransactionClient,
    units: ReadonlyArray<SignOffUnit | null>,
    gate: StageGate,
): Promise<void> => {
    const stages = await loadStages(db, units);
    for (const unit of units) {
        const stage = stageOf(stages, unit);
        if (!gate.allow.includes(stage)) throw gate.refuse(stage, unit);
    }
};

/**
 * Ids of the legacy Work Orders (BR30): approved before `released_at`, or with a PO allocation created before it.
 * One set-based query. Without a setting row no Work Order is legacy.
 */
export const findLegacyWorkOrderIds = async (db: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<Set<number>> => {
    if (workOrderIds.length === 0) return new Set();
    const rows = await db.$queryRaw<Array<{ id: number }>>(Prisma.sql`
        SELECT wo.id FROM "rm_work_orders" wo
        JOIN "recommendation_release_settings" s ON s.id = 1
        WHERE wo.id IN (${Prisma.join([...workOrderIds])})
          AND ((wo.status = 'APPROVED' AND wo.approved_at < s.released_at)
            OR EXISTS (SELECT 1 FROM "po_work_order_allocations" a WHERE a.work_order_id = wo.id AND a.created_at < s.released_at))
    `);
    return new Set(rows.map((row) => row.id));
};

/** The ids among `workOrderIds` that have a live PO allocation (BR27): quantity left and the PO not cancelled. One query. */
export const findWorkOrderIdsWithPoAllocation = async (db: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<Set<number>> => {
    if (workOrderIds.length === 0) return new Set();
    const rows = await db.$queryRaw<Array<{ work_order_id: number }>>(Prisma.sql`
        SELECT DISTINCT a.work_order_id FROM "po_work_order_allocations" a
        JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
        JOIN "purchase_orders" po ON po.id = poi.po_id
        WHERE a.work_order_id IN (${Prisma.join([...workOrderIds])}) AND a.allocated_qty > a.cancelled_qty AND po.status <> 'CANCELLED'
    `);
    return new Set(rows.map((row) => row.work_order_id));
};

/** True when a Work Order of the unit has a live PO allocation (BR27). */
export const unitHasPoAllocation = async (db: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<boolean> =>
    (await findWorkOrderIdsWithPoAllocation(db, workOrderIds)).size > 0;
