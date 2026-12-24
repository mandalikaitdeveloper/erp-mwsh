import {
    Prisma, type PrismaClient, type RecommendationSignOff,type RecommendationSignOffEndReason, type RecommendationSignOffRole,
} from "@prisma/client";
import type { RecommendationStageDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import type { RecommendationApprovalStageDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { AppError } from "../../../../../lib/errors.js";
import { resolveItemPlanningGroups } from "../../rm/internal/rm-planning.item-scope.shared.js";
import { loadUnitContents, unitKeyOf, unitKeyOfShape, type SignOffUnit, type UnitContent } from "./sign-off-content.shared.js";

export { unitKeyOf };

/**
 * Stage of a Recommendation unit (docs/modules/forecast/wo-signature/flow.md → Unit stages, BR21-BR30).
 * The stage is computed, never stored: from the active MAKER row (valid against the current fingerprint) and the
 * active APPROVER row. A stale maker row counts as DRAFT (A8). It takes the database client as an argument:
 * `forecast/internal` never imports the Prisma singleton.
 */
export type UnitStage = RecommendationStageDTO;

/** Stage of a unit of the new flow (docs/modules/forecast/recommendation-approval/flow.md → Stage computation). */
export type ApprovalStage = RecommendationApprovalStageDTO;

export type UnitState = {
    stage: UnitStage;
    fingerprint: string;
    workOrderIds: number[];
    maker: RecommendationSignOff | null;
    approver: RecommendationSignOff | null;
};

/** The latest sign-off row of a unit: the greatest `seq` (R15). A timestamp never decides the order (S1-R3-F7). */
export type LatestSignOff = { id: string; role: RecommendationSignOffRole; end_reason: RecommendationSignOffEndReason | null; seq: bigint };

/**
 * The state of a unit in both flows. `stage` keeps the old stage union for the current callers (transition interface,
 * P1-R3-F5, L446). `approvalStage` is the stage of the new flow; it is null for a legacy unit (BR20).
 */
export type RecommendationUnitState = UnitState & (
    | { flow: "LEGACY"; approvalStage: null }
    | { flow: "RECOMMENDATION"; approvalStage: ApprovalStage }
) & {
    /** The active APPROVER id, else the active MAKER id, else the latest row id, else null (flow.md → lifecycle id). */
    lifecycleId: string | null;
    latest: LatestSignOff | null;
    hasPositiveWorkOrder: boolean;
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

/** The same unit once, keyed by `unitKeyOf`, in the order of the first appearance. */
const distinctUnits = (units: readonly SignOffUnit[]): Map<string, SignOffUnit> => {
    const distinct = new Map<string, SignOffUnit>();
    for (const unit of units) distinct.set(unitKeyOf(unit), unit);
    return distinct;
};

/** The SQL match of every sign-off row of a unit (any role, active or ended). */
const signOffRowsOf = (unit: SignOffUnit): Prisma.Sql => {
    const period = Prisma.sql`s.scope = ${unit.scope}::"RecommendationSignOffScope" AND s.year = ${unit.year} AND s.month = ${unit.month}`;
    if (unit.scope === "RM_GROUP") return Prisma.sql`(${period} AND s.planning_group = ${unit.group}::"RmPlanningGroup")`;
    if (unit.scope === "PRODEV") return Prisma.sql`(${period} AND s.prodev_projection_id = ${unit.projectionId})`;
    return Prisma.sql`(${period})`;
};

type LatestSignOffRow = LatestSignOff & { scope: SignOffUnit["scope"]; planning_group: string | null; prodev_projection_id: string | null; month: number; year: number };

/** The latest row of each unit (greatest `seq`), keyed by `unitKeyOf`: one `DISTINCT ON` query for all units (D09). */
const loadLatestSignOffs = async (db: Prisma.TransactionClient, units: readonly SignOffUnit[]): Promise<Map<string, LatestSignOff>> => {
    const rows = await db.$queryRaw<LatestSignOffRow[]>(Prisma.sql`
        SELECT DISTINCT ON (s.scope, s.planning_group, s.prodev_projection_id, s.year, s.month)
               s.id, s.scope::text AS scope, s.planning_group::text AS planning_group, s.prodev_projection_id, s.month, s.year,
               s.role::text AS role, s.end_reason::text AS end_reason, s.seq
        FROM "recommendation_sign_offs" s
        WHERE ${Prisma.join(units.map(signOffRowsOf), " OR ")}
        ORDER BY s.scope, s.planning_group, s.prodev_projection_id, s.year, s.month, s.seq DESC
    `);
    return new Map(rows.map((row) => [unitKeyOfShape(row), { id: row.id, role: row.role, end_reason: row.end_reason, seq: row.seq }]));
};

/**
 * The new-flow stage table (flow.md → Stage computation): the first matching row wins. The fingerprint never chooses
 * the stage (AC8b); a stale empty confirmation reads DRAFT until the recovery ends it (S1-F5).
 */
const approvalStageOf = (
    maker: RecommendationSignOff | null,
    approver: RecommendationSignOff | null,
    latest: LatestSignOff | null,
    hasPositiveWorkOrder: boolean,
): ApprovalStage => {
    if (approver?.is_empty_confirmation && !hasPositiveWorkOrder) return "CONFIRMED_EMPTY";
    if (approver && !approver.is_empty_confirmation && maker) return "APPROVED";
    if (maker && !approver) return "WAITING_APPROVAL";
    if (!maker && !approver && (latest?.end_reason === "REJECTED" || latest?.end_reason === "REVISED")) return "REVISION_REQUIRED";
    return "DRAFT";
};

/**
 * Computes the state of many units in both flows, keyed by `unitKeyOf`. The reads are the content (one per scope, plus
 * the legacy unit read), the active rows, and the latest rows, so the number of queries does not depend on the number of
 * units (D09). `stage` keeps the old rule for every unit: a DIRILIS unit needs an approver row signed against the current
 * fingerprint. `approvalStage` follows the new stage table for a unit of the new flow.
 */
export const computeRecommendationStates = async (
    db: Prisma.TransactionClient,
    units: readonly SignOffUnit[],
): Promise<Map<string, RecommendationUnitState>> => {
    const distinct = distinctUnits(units);
    if (distinct.size === 0) return new Map();
    const list = [...distinct.values()];
    const contents = await loadUnitContents(db, list);
    const rows = await db.recommendationSignOff.findMany({
        where: { OR: list.flatMap((unit) => [unitWhere(unit, "MAKER"), unitWhere(unit, "APPROVER")]) },
    });
    const latestByUnit = await loadLatestSignOffs(db, list);
    const active = new Map<string, { maker: RecommendationSignOff | null; approver: RecommendationSignOff | null }>();
    for (const row of rows) {
        const key = unitKeyOfShape(row);
        const entry = active.get(key) ?? { maker: null, approver: null };
        if (row.role === "MAKER") entry.maker = row;
        else entry.approver = row;
        active.set(key, entry);
    }
    return new Map([...distinct.keys()].map((key): [string, RecommendationUnitState] => {
        const content = contents.get(key) as UnitContent;
        const { maker, approver } = active.get(key) ?? { maker: null, approver: null };
        const latest = latestByUnit.get(key) ?? null;
        const makerValid = maker !== null && maker.fingerprint === content.fingerprint;
        const stage: UnitStage = !makerValid ? "DRAFT" : approver !== null && approver.fingerprint === content.fingerprint ? "DIRILIS" : "DIAJUKAN";
        const base = {
            stage, fingerprint: content.fingerprint, workOrderIds: content.workOrderIds, maker, approver, latest,
            lifecycleId: approver?.id ?? maker?.id ?? latest?.id ?? null, hasPositiveWorkOrder: content.hasPositiveWorkOrder,
        };
        return [key, content.flow === "LEGACY"
            ? { ...base, flow: "LEGACY", approvalStage: null }
            : { ...base, flow: "RECOMMENDATION", approvalStage: approvalStageOf(maker, approver, latest, content.hasPositiveWorkOrder) }];
    }));
};

/**
 * The unlocked reader: runs `computeRecommendationStates` in one read-only `RepeatableRead` transaction, so the content,
 * the active rows, and the latest rows come from one snapshot (BR4, BR14b, B1-R1-F2). Without it, a writer that commits
 * between two statements (a WO fill that ends an empty confirmation) gives a state that never existed.
 * EVERY caller that reads a stage without the unit locks must use this wrapper (the read endpoints and the Trash filter).
 * A caller that holds the unit locks keeps passing its own transaction to `computeRecommendationStates`.
 */
export const computeRecommendationStatesSnapshot = async (
    db: Pick<PrismaClient, "$transaction">,
    units: readonly SignOffUnit[],
): Promise<Map<string, RecommendationUnitState>> => {
    if (units.length === 0) return new Map();
    return db.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return computeRecommendationStates(tx, units);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
};

/** Computes the state of one unit in both flows (the batch reader with one unit). */
export const computeRecommendationState =async (db: Prisma.TransactionClient, unit: SignOffUnit): Promise<RecommendationUnitState> =>
    (await computeRecommendationStates(db, [unit])).get(unitKeyOf(unit)) as RecommendationUnitState;

/**
 * Computes the old stage of many units, keyed by `unitKeyOf` (the transition interface of the current callers, L446).
 * Same reads as `computeRecommendationStates`.
 */
export const computeUnitStages = async (db: Prisma.TransactionClient, units: readonly SignOffUnit[]): Promise<Map<string, UnitState>> =>
    computeRecommendationStates(db, units);

/** Computes the stage of one unit (the batch reader with one unit). */
export const computeUnitStage = async (db: Prisma.TransactionClient, unit: SignOffUnit): Promise<UnitState> =>
    (await computeUnitStages(db, [unit])).get(unitKeyOf(unit)) as UnitState;

/**
 * Recovery of a stale empty confirmation (flow.md → Stage computation, S1-F5, AC16l): ends with `EMPTY_ENDED` each active
 * empty confirmation of a new-flow unit that has a WO above 0. Every action that takes the EXCLUSIVE unit lock runs it
 * first, under that lock. Returns the ids of the rows it ended, in id order.
 */
export const endStaleEmptyConfirmations = async (
    tx: Prisma.TransactionClient,
    units: readonly SignOffUnit[],
    actorEmail: string,
): Promise<string[]> => {
    const states = await computeRecommendationStates(tx, units);
    const staleIds = [...states.values()].flatMap((state) =>
        state.flow === "RECOMMENDATION" && state.approver?.is_empty_confirmation && state.hasPositiveWorkOrder ? [state.approver.id] : []);
    if (staleIds.length === 0) return [];
    const ended = await tx.recommendationSignOff.updateManyAndReturn({
        where: { id: { in: staleIds }, ended_at: null },
        data: { ended_at: new Date(), ended_by: actorEmail, end_reason: "EMPTY_ENDED" },
        select: { id: true },
    });
    return ended.map((row) => row.id).sort();
};

const LOCK_NAMESPACE = "recommendation_unit";

/**
 * Transaction-scoped advisory lock per unit (flow.md → Concurrency and Lock order; pattern of
 * `forecast.period-lock.shared.ts`). Maker and approver sign and revoke take EXCLUSIVE as their first lock. WO writers,
 * approve, correction, and the PO writers that add an allocation take SHARED for every unit they touch. One set-based
 * query takes the keys in ascending order: the ordered subquery keeps the order of the sorted array (PD2, L061).
 */
export const lockUnits = async (
    tx: Prisma.TransactionClient,
    units: ReadonlyArray<SignOffUnit | null>,
    mode: "SHARED" | "EXCLUSIVE",
): Promise<void> => lockUnitsByMode(tx, units, () => mode);

/**
 * `lockUnits` with a mode per unit, still one statement and one ascending key order for all modes (D14): two writers that
 * lock the same units in different modes never take them in different orders. A key that two units share takes
 * EXCLUSIVE when any of them asks for it.
 */
export const lockUnitsByMode = async (
    tx: Prisma.TransactionClient,
    units: ReadonlyArray<SignOffUnit | null>,
    modeOf: (unit: SignOffUnit) => "SHARED" | "EXCLUSIVE",
): Promise<void> => {
    const modes = new Map<string, "SHARED" | "EXCLUSIVE">();
    for (const unit of units) {
        if (!unit) continue;
        const key = unitKeyOf(unit);
        const mode = modeOf(unit);
        if (mode === "EXCLUSIVE" || !modes.has(key)) modes.set(key, mode);
    }
    const keys = [...modes.keys()].sort();
    if (keys.length === 0) return;
    const exclusive = keys.map((key) => modes.get(key) === "EXCLUSIVE");
    const ordered = Prisma.sql`(SELECT t.key, t.exclusive FROM unnest(${keys}::text[], ${exclusive}::boolean[]) WITH ORDINALITY AS t(key, exclusive, n) ORDER BY t.n) k`;
    await tx.$queryRaw`SELECT CASE WHEN k.exclusive
        THEN pg_advisory_xact_lock(hashtext(${LOCK_NAMESPACE}), hashtext(k.key))::text
        ELSE pg_advisory_xact_lock_shared(hashtext(${LOCK_NAMESPACE}), hashtext(k.key))::text END AS locked FROM ${ordered}`;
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
 * group of its item now; an item with no group is in no unit, so the unit is null (that WO can never be signed). A General
 * ref that carries only an old `rm_id` has no unit either: after the S12a script every old row has an item (Q22, BR14).
 */
export const unitsOfWorkOrders = async (
    db: Prisma.TransactionClient,
    refs: readonly WorkOrderRef[],
): Promise<Array<SignOffUnit | null>> => {
    const generalItems = [...new Set(refs.flatMap((ref) => (ref.source === "GENERAL" && ref.item_id ? [ref.item_id] : [])))];
    const itemGroups = generalItems.length > 0 ? await resolveItemGroupsOf(db, generalItems) : new Map<string, RmPlanningGroupDTO>();
    return refs.map((ref): SignOffUnit | null => {
        if (ref.source === "DISCONTINUE") return { scope: "DISCONTINUE", month: ref.month, year: ref.year };
        if (ref.source === "PRODEV") {
            return ref.prodev_projection_id ? { scope: "PRODEV", projectionId: ref.prodev_projection_id, month: ref.month, year: ref.year } : null;
        }
        const group = ref.item_id ? itemGroups.get(ref.item_id) ?? null : null;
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

export type StageGate = {
    allow: readonly UnitStage[];
    refuse: (stage: UnitStage, unit: SignOffUnit | null) => AppError;
    /**
     * The rule for a unit of the new flow (recommendation-approval api.md → Changed behavior). Without it, the gate checks
     * the old stage of every unit, as before the new flow.
     */
    recommendation?: { allow: readonly ApprovalStage[]; refuse: (stage: ApprovalStage, unit: SignOffUnit) => AppError };
};

/**
 * The gate every WO writer, approve, correction, and PO allocation writer runs (flow.md → Gate points). Call it after the
 * unit locks and the row locks. It throws the refusal of the first unit whose stage is not allowed: a legacy unit (and a
 * null unit) checks its old stage, and a new-flow unit checks its new stage when the gate has a `recommendation` rule.
 * Callers drop legacy Work Orders (BR30) from `units` before the call when the gate admits them.
 */
export const assertUnitStage = async (
    db: Prisma.TransactionClient,
    units: ReadonlyArray<SignOffUnit | null>,
    gate: StageGate,
): Promise<void> => {
    const states = await computeRecommendationStates(db, units.filter((unit): unit is SignOffUnit => unit !== null));
    for (const unit of units) {
        const state = unit ? states.get(unitKeyOf(unit)) : undefined;
        if (unit && state?.flow === "RECOMMENDATION" && gate.recommendation) {
            if (!gate.recommendation.allow.includes(state.approvalStage)) throw gate.recommendation.refuse(state.approvalStage, unit);
            continue;
        }
        const stage = state?.stage ?? "DRAFT";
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
