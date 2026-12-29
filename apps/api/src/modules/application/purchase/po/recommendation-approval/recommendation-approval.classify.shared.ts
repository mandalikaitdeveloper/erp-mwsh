import { Prisma } from "@prisma/client";
import type {
    RecommendationApprovalStageDTO, RecommendationItemRowDTO, RecommendationUnitCauseDTO, RecommendationUnitDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { RmPlanningGroupSchema } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { chunk } from "../../../../../lib/utils/chunk.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { floorToItemUnit } from "../../../../../lib/item-unit-quantity.js";
import type { SignOffUnit } from "../../../forecast/internal/sign-off/sign-off-content.shared.js";
import { unitKeyOf, type RecommendationUnitState } from "../../../forecast/internal/sign-off/recommendation-stage.shared.js";
import { findApprovalRateSnapshot, workOrderPeriodKey } from "../../../forecast/rm/internal/rm-work-order.shared.js";
import { WORK_ORDER_QUANTITY_MAX } from "@erp/shared/forecast/rm/rm-forecast.numeric";
import { fetchReservedByWorkOrder } from "../po.service.js";
import type { PlanLine } from "./recommendation-approval.plan.shared.js";
import {
    planWorkOrderAdjustment, readDraftAdjustScope, readDraftAllocations, type AllocationChange, type UnitDraftAdjustment,
} from "./recommendation-approval.draft-adjust.shared.js";

/**
 * The classification of the entries of an approve and of its preview (docs/modules/forecast/recommendation-approval/flow.md
 * → Approve algorithm, steps 2 to 4). The approve (T36, T37) runs the same code under its locks; the preview runs it
 * without locks, so a preview never promises a result. Every read is set-based over the whole request and every `IN` list
 * runs in chunks of 1000 ids (R18, D09). The order of the checks is the stage, then the id, then the content (R34).
 */
export const RECOMMENDATION_MAX_BATCH_WORK_ORDERS = 2000;
const CHUNK = 1000;

export const BATCH_TOO_LARGE_CODE = "RECOMMENDATION_BATCH_TOO_LARGE";

/** The exchange-rate snapshot that an approval locks (`findApprovalRateSnapshot`). */
export type RateSnapshot = { id: string; fetched_at: Date };

/** The entry of a request after the schema parse. */
export type ApproveEntry = RecommendationApproveEntryDTO;

/**
 * The entry with the sign-off id in one form (lower case, as the database stores it). The schema accepts a GUID in any case, so
 * the stage check, the replay hash, and the write all read this form (S11, BR12; A1-R1-F7, A2-R1-F6).
 */
export const normalizeApproveEntry = (entry: ApproveEntry): ApproveEntry =>
    entry.mode === "SIGNED"
        ? { ...entry, maker_sign_off_id: entry.maker_sign_off_id.toLowerCase() }
        : { ...entry, lifecycle_id: entry.lifecycle_id === null ? null : entry.lifecycle_id.toLowerCase() };

export type SkippedOutcome = {
    type: "SKIPPED";
    cause: RecommendationUnitCauseDTO;
    currentStage: RecommendationApprovalStageDTO | null;
    rows: RecommendationItemRowDTO[];
};

export type ClassifiedEntry = {
    entry: ApproveEntry;
    unit: SignOffUnit;
    outcome:
        | {
            type: "SIGNED";
            /** The WOs above 0 that the approve signs. */
            workOrderCount: number;
            workOrderIds: number[];
            lines: PlanLine[];
            /** BR16: the draft allocations of the WOs of a revised unit and their changes. Absent before the content checks. */
            adjustment?: UnitDraftAdjustment;
        }
        | { type: "EMPTY" }
        | SkippedOutcome;
};

/** The `SignOffUnit` of a body unit. The schema already checked that the key fits the kind. */
export const toSignOffUnit = (unit: RecommendationUnitDTO): SignOffUnit => {
    if (unit.kind === "RM_GROUP") return { scope: "RM_GROUP", group: RmPlanningGroupSchema.parse(unit.key), month: unit.month, year: unit.year };
    if (unit.kind === "PRODEV") return { scope: "PRODEV", projectionId: unit.key, month: unit.month, year: unit.year };
    return { scope: "DISCONTINUE", month: unit.month, year: unit.year };
};

const unitStateOf = (states: ReadonlyMap<string, RecommendationUnitState>, unit: SignOffUnit): RecommendationUnitState => {
    const state = states.get(unitKeyOf(unit));
    if (!state) throw new Error(`No state for the unit ${unitKeyOf(unit)}`);
    return state;
};

/**
 * 422 RECOMMENDATION_BATCH_TOO_LARGE: a request of several units holds at most 2000 WOs over its `SIGNED` and `EMPTY` entries
 * (S15, AC54b). The count is all WO rows of each unit, also WOs of quantity 0. A request of one unit has no bound (A15, AC54).
 */
export const assertBatchWorkOrderBound = (
    entries: readonly ApproveEntry[],
    states: ReadonlyMap<string, RecommendationUnitState>,
): void => {
    if (entries.length <= 1) return;
    const total = entries.reduce((sum, entry) => sum + unitStateOf(states, toSignOffUnit(entry.unit)).workOrderIds.length, 0);
    if (total > RECOMMENDATION_MAX_BATCH_WORK_ORDERS) {
        throw new ValidationError(
            `Terlalu banyak Work Order dalam satu proses (${total}). Maksimal ${RECOMMENDATION_MAX_BATCH_WORK_ORDERS} untuk beberapa unit; proses unit besar satu per satu.`,
            undefined, 422, BATCH_TOO_LARGE_CODE,
        );
    }
};

const skipped = (cause: RecommendationUnitCauseDTO, state: RecommendationUnitState | null = null, rows: RecommendationItemRowDTO[] = []): SkippedOutcome => ({
    type: "SKIPPED", cause, currentStage: state?.flow === "RECOMMENDATION" ? state.approvalStage : null, rows,
});

/** The stage, id, and fingerprint checks of one entry (steps 3.1 to 3.3, then the branch of the kind). Null means "go on to the content checks". */
const classifyByState = (entry: ApproveEntry, state: RecommendationUnitState): SkippedOutcome | { type: "EMPTY" } | null => {
    if (state.flow === "LEGACY") return skipped("LEGACY");
    if (entry.mode === "EMPTY") {
        // The stale empty confirmation reads DRAFT in the stage table, so it passes this check (S1-F5).
        if (state.approvalStage !== "DRAFT" && state.approvalStage !== "REVISION_REQUIRED") return skipped("WRONG_STAGE", state);
        if (entry.lifecycle_id !== state.lifecycleId) return skipped("SIGN_OFF_STALE", state);
        if (state.hasPositiveWorkOrder) return skipped("NOT_EMPTY", state);
        if (entry.fingerprint !== state.fingerprint) return skipped("SIGN_OFF_STALE", state);
        return { type: "EMPTY" };
    }
    const approver = state.approver;
    if (approver && !approver.is_empty_confirmation && approver.maker_sign_off_id === entry.maker_sign_off_id) return skipped("ALREADY_APPROVED", state);
    if (state.approvalStage !== "WAITING_APPROVAL") return skipped("WRONG_STAGE", state);
    if (state.maker?.id !== entry.maker_sign_off_id) return skipped("SIGN_OFF_STALE", state);
    if (entry.fingerprint !== state.fingerprint || state.fingerprint !== state.maker.fingerprint) return skipped("SIGN_OFF_STALE", state);
    return null;
};

type WorkOrderRow = { id: number; item_id: string; month: number; year: number; quantity: Prisma.Decimal; priority: PlanLine["priority"] };
type Link = { supplierId: number; currency: string; minBuy: Prisma.Decimal | null };

/** The period rows that are FINALIZED, keyed by `workOrderPeriodKey`. A plain read: the approve locks the rows in its own step. */
const findFinalizedPeriods = async (
    db: Prisma.TransactionClient,
    periods: ReadonlyArray<{ itemId: string; month: number; year: number }>,
): Promise<Set<string>> => {
    const found = new Set<string>();
    for (const part of chunk(periods, CHUNK)) {
        const rows = await db.$queryRaw<Array<{ item_id: string; month: number; year: number }>>(Prisma.sql`
            SELECT f.item_id, f.month, f.year FROM rm_forecasts f
            JOIN unnest(${part.map((period) => period.itemId)}::text[], ${part.map((period) => period.month)}::int[], ${part.map((period) => period.year)}::int[])
              AS p(item_id, month, year) ON f.item_id = p.item_id AND f.month = p.month AND f.year = p.year
            WHERE f.status = 'FINALIZED'
        `);
        for (const row of rows) found.add(workOrderPeriodKey(row.item_id, row.month, row.year));
    }
    return found;
};

const readInChunks = async <T>(ids: readonly (string | number)[], read: (part: Array<string | number>) => Promise<T[]>): Promise<T[]> =>
    (await Promise.all(chunk(ids, CHUNK).map(read))).flat();

/** The SIGNED entries that no state check refused: the content checks run on them (steps 3.4 to 3.6). */
const openEntriesOf = (classified: readonly ClassifiedEntry[]): ClassifiedEntry[] =>
    classified.filter((item) => item.entry.mode === "SIGNED" && item.outcome.type === "SIGNED");

/** The reads of the content checks for the open entries. Every WO row of a unit is read, also a WO of quantity 0 (its period counts, BR8). */
type Content = {
    workOrders: Map<number, WorkOrderRow>;
    items: Map<string, { id: string; sku: string; name: string; type: "FG" | "RM" }>;
    links: Map<string, Link[]>;
};

const readContent = async (
    db: Prisma.TransactionClient,
    open: readonly ClassifiedEntry[],
    states: ReadonlyMap<string, RecommendationUnitState>,
): Promise<Content> => {
    const workOrderIds = open.flatMap((item) => unitStateOf(states, item.unit).workOrderIds);
    const workOrders = new Map((await readInChunks(workOrderIds, (part) => db.$queryRaw<WorkOrderRow[]>(Prisma.sql`
        SELECT id, item_id, month, year, quantity, priority::text AS priority FROM rm_work_orders
        WHERE id IN (${Prisma.join(part)}) AND item_id IS NOT NULL
    `))).map((row) => [row.id, row]));
    // The items, suppliers, and rates matter only for a WO above 0: a WO of 0 is never signed, bought, or priced.
    const itemIds = [...new Set([...workOrders.values()].filter((row) => row.quantity.gt(0)).map((row) => row.item_id))];
    const items = new Map((await readInChunks(itemIds, (part) =>
        db.item.findMany({ where: { id: { in: part.map(String) } }, select: { id: true, sku: true, name: true, type: true } }))).map((row) => [row.id, row]));
    // An active preferred supplier link of each item (BR5). A deleted supplier never counts. The partial unique index allows
    // one preferred row per item; the count stays a count, so two rows would still be refused.
    const links = new Map<string, Link[]>();
    for (const row of await readInChunks(itemIds, (part) => db.itemSupplier.findMany({
        where: { item_id: { in: part.map(String) }, is_preferred: true, supplier: { deleted_at: null } },
        select: { item_id: true, supplier_id: true, currency: true, min_buy: true },
    }))) {
        links.set(row.item_id, [...(links.get(row.item_id) ?? []), { supplierId: row.supplier_id, currency: row.currency, minBuy: row.min_buy }]);
    }
    return { workOrders, items, links };
};

/** The WO rows of a unit: all of them, and the ones above 0. */
const workOrdersOf = (state: RecommendationUnitState, workOrders: ReadonlyMap<number, WorkOrderRow>) => {
    const all = state.workOrderIds.flatMap((id) => { const row = workOrders.get(id); return row ? [row] : []; });
    return { all, positive: all.filter((row) => row.quantity.gt(0)) };
};

/**
 * What the approve must lock before it decides (flow.md → Lock order): the preferred suppliers and the items of every WO above 0,
 * the period rows of every WO, and the WO rows above 0. It comes from the open entries only and ignores the later causes (the
 * rate, the remaining quantity, a missing supplier), because those causes are decided again after the locks. A first read that
 * skipped a unit for such a cause would leave its items unlocked when the second read lets it pass (A1-R1-F2, A2-R1-F2).
 * `supplierOfItem` is the first read of the item to supplier map of each open unit; an item with no or two links has no entry.
 */
export type ApproveLockScope = {
    supplierIds: number[];
    itemIds: string[];
    workOrderIds: number[];
    periods: Array<{ itemId: string; month: number; year: number }>;
    supplierOfItem: Map<string, Map<string, number>>;
    /** The Draft POs that hold an allocation of a WO of an open unit (BR16, flow.md → Draft adjustment, step 2): lock 4 takes them. */
    draftPoIds: string[];
};

export const readApproveLockScope = async (
    db: Prisma.TransactionClient,
    entries: readonly ApproveEntry[],
    states: ReadonlyMap<string, RecommendationUnitState>,
): Promise<ApproveLockScope> => {
    const classified = entries.map(normalizeApproveEntry).map((entry): ClassifiedEntry => {
        const unit = toSignOffUnit(entry.unit);
        return { entry, unit, outcome: classifyByState(entry, unitStateOf(states, unit)) ?? { type: "SIGNED", workOrderCount: 0, workOrderIds: [], lines: [] } };
    });
    const open = openEntriesOf(classified);
    const scope: ApproveLockScope = { supplierIds: [], itemIds: [], workOrderIds: [], periods: [], supplierOfItem: new Map(), draftPoIds: [] };
    if (open.length === 0) return scope;
    const content = await readContent(db, open, states);
    const supplierIds = new Set<number>();
    const itemIds = new Set<string>();
    const periods = new Map<string, { itemId: string; month: number; year: number }>();
    const workOrderIds = new Set<number>();
    // BR16: a WO of a revised unit may hold an allocation on a Draft PO, also a WO at 0. Its draft, supplier, item, and WO row join the lock set.
    const drafts = await readDraftAdjustScope(db, open.flatMap((item) => workOrdersOf(unitStateOf(states, item.unit), content.workOrders).all.map((row) => row.id)));
    for (const id of drafts.supplierIds) supplierIds.add(id);
    for (const id of drafts.itemIds) itemIds.add(id);
    for (const id of drafts.workOrderIds) workOrderIds.add(id);
    for (const item of open) {
        const { all, positive } = workOrdersOf(unitStateOf(states, item.unit), content.workOrders);
        const supplierOfItem = new Map<string, number>();
        for (const row of all) periods.set(workOrderPeriodKey(row.item_id, row.month, row.year), { itemId: row.item_id, month: row.month, year: row.year });
        for (const row of positive) {
            workOrderIds.add(row.id);
            itemIds.add(row.item_id);
            const links = content.links.get(row.item_id) ?? [];
            for (const link of links) supplierIds.add(link.supplierId);
            const [only] = links;
            if (links.length === 1 && only) supplierOfItem.set(row.item_id, only.supplierId);
        }
        scope.supplierOfItem.set(unitKeyOf(item.unit), supplierOfItem);
    }
    scope.supplierIds = [...supplierIds];
    scope.itemIds = [...itemIds];
    scope.workOrderIds = [...workOrderIds];
    scope.periods = [...periods.values()];
    scope.draftPoIds = drafts.poIds;
    return scope;
};

/**
 * Classifies every entry of a request. `states` come from the caller: the snapshot read for the unlocked preview, or the
 * transaction of the approve that holds the unit locks. The content reads (WOs, items, preferred links, finalized periods,
 * the rate snapshot, the reserved quantities) run once for all units that pass the state checks.
 */
export const classifyEntries = async (
    db: Prisma.TransactionClient,
    requested: readonly ApproveEntry[],
    states: ReadonlyMap<string, RecommendationUnitState>,
    /** The approve reads the rate snapshot once, after its locks, and passes it, so the check and the stored rate use one row (T36). Undefined: read it here, only when a line needs it. */
    options: {
        snapshot?: RateSnapshot | null;
        /** The item to supplier map of each unit from the first read (`ApproveLockScope.supplierOfItem`), keyed by `unitKeyOf`. The preview passes none. */
        supplierBaseline?: ReadonlyMap<string, ReadonlyMap<string, number>>;
    } = {},
): Promise<ClassifiedEntry[]> => {
    const classified = requested.map(normalizeApproveEntry).map((entry): ClassifiedEntry => {
        const unit = toSignOffUnit(entry.unit);
        const outcome = classifyByState(entry, unitStateOf(states, unit));
        return { entry, unit, outcome: outcome ?? { type: "SIGNED", workOrderCount: 0, workOrderIds: [], lines: [] } };
    });
    const open = openEntriesOf(classified);
    if (open.length === 0) return classified;

    const { workOrders, items, links } = await readContent(db, open, states);
    const finalized = await findFinalizedPeriods(db, [...workOrders.values()].map((row) => ({ itemId: row.item_id, month: row.month, year: row.year })));

    const rowsOf = (itemIdList: Iterable<string>, cause: RecommendationItemRowDTO["cause"]): RecommendationItemRowDTO[] =>
        [...new Set(itemIdList)].flatMap((id) => {
            const item = items.get(id);
            return item ? [{ item_id: item.id, sku: item.sku, name: item.name, cause }] : [];
        }).sort((left, right) => left.sku.localeCompare(right.sku) || left.item_id.localeCompare(right.item_id));

    // Step 3.4 and 3.5 for each open unit, in this order; the first failing check sets the cause. The period check reads every WO
    // of the unit (BR8); the supplier check reads the WOs above 0 only.
    const passing: ClassifiedEntry[] = [];
    for (const item of open) {
        const state = unitStateOf(states, item.unit);
        const { all, positive } = workOrdersOf(state, workOrders);
        if (all.some((row) => finalized.has(workOrderPeriodKey(row.item_id, row.month, row.year)))) {
            item.outcome = skipped("RM_PERIOD_FINALIZED", state);
            continue;
        }
        const ownItems = [...new Set(positive.map((row) => row.item_id))];
        const noSupplier = ownItems.filter((id) => (links.get(id)?.length ?? 0) === 0);
        const manySuppliers = ownItems.filter((id) => (links.get(id)?.length ?? 0) > 1);
        if (noSupplier.length > 0 || manySuppliers.length > 0) {
            item.outcome = skipped("SUPPLIER_MISSING", state, [...rowsOf(noSupplier, "NO_PREFERRED_SUPPLIER"), ...rowsOf(manySuppliers, "MULTIPLE_PREFERRED_SUPPLIERS")]);
            continue;
        }
        // The approve compares the item to supplier map of its first read with the map under the locks, for every item with a WO above 0
        // (also one with no line), before the remainder and the rate: a changed supplier answers its own code (flow.md step 3.5; A1-R2-F1).
        const first = options.supplierBaseline?.get(unitKeyOf(item.unit));
        if (options.supplierBaseline !== undefined && ownItems.some((id) => first?.get(id) !== links.get(id)?.[0]?.supplierId)) {
            item.outcome = skipped("SUPPLIER_CHANGED", state);
            continue;
        }
        passing.push(item);
    }

    // Step 4: the line of a WO is its quantity minus what the non-CANCELLED POs already reserve, cut down to the item unit; a line of 0 or below is not made.
    // BR16: the reads cover every WO of the unit, also a WO at 0, because a draft allocation of a WO at 0 is cut to 0. A WO with a draft
    // allocation gets no remainder line: the draft adjustment owns its quantity (a new line only for a WO with no draft allocation).
    const passingWorkOrders = passing.flatMap((item) => workOrdersOf(unitStateOf(states, item.unit), workOrders).all);
    const reserved = new Map<number, Prisma.Decimal>();
    for (const part of chunk(passingWorkOrders.map((row) => row.id), CHUNK)) {
        for (const [id, total] of await fetchReservedByWorkOrder(db, part)) reserved.set(id, total);
    }
    const draftsOfWorkOrder = await readDraftAllocations(db, passingWorkOrders.map((row) => row.id));
    const built = passing.map((item) => {
        const { all, positive } = workOrdersOf(unitStateOf(states, item.unit), workOrders);
        const adjustment: UnitDraftAdjustment = { changes: [], approvedByWorkOrder: new Map() };
        let notExact = false;
        for (const row of all) {
            const drafts = draftsOfWorkOrder.get(row.id);
            if (!drafts) continue;
            // The floor of BR12 is what non-draft POs hold: the reserved quantity minus the draft allocations.
            const draftTotal = drafts.reduce((sum, allocation) => sum.plus(allocation.allocatedQty), new Prisma.Decimal(0));
            const itemType = items.get(row.item_id)?.type ?? "RM";
            const planned: AllocationChange[] | null = planWorkOrderAdjustment({
                quantity: row.quantity, priority: row.priority, allocations: drafts,
                nonDraftReserved: (reserved.get(row.id) ?? new Prisma.Decimal(0)).minus(draftTotal), floor: (quantity) => floorToItemUnit(quantity, itemType),
            });
            if (planned === null) { notExact = true; break; }
            adjustment.changes.push(...planned);
            adjustment.approvedByWorkOrder.set(row.id, row.quantity);
        }
        const lines = positive.flatMap((row): PlanLine[] => {
            const link = links.get(row.item_id)?.[0];
            const info = items.get(row.item_id);
            if (!link || !info || draftsOfWorkOrder.has(row.id)) return [];
            const remaining = floorToItemUnit(row.quantity.minus(reserved.get(row.id) ?? 0), info.type);
            if (!remaining.gt(0)) return [];
            return [{
                workOrderId: row.id, itemId: row.item_id, sku: info.sku, name: info.name, supplierId: link.supplierId, currency: link.currency,
                priority: row.priority, quantity: remaining, minBuy: link.minBuy, month: row.month, year: row.year,
            }];
        });
        return { item, positive, lines, adjustment, notExact };
    });

    // Step 3.6 after step 4: only a non-IDR line that is made needs the rate. One snapshot per request, as the approve locks once
    // (flow.md step 6.1). Null when no valid snapshot exists. A unit with no line, or only IDR lines, never needs it (A2-R1-F3).
    const needsRate = built.some((entry) => entry.lines.some((line) => line.currency !== "IDR"));
    const snapshot = options.snapshot !== undefined ? options.snapshot : needsRate ? await findApprovalRateSnapshot(db) : null;
    for (const { item, positive, lines, adjustment, notExact } of built) {
        // BR16, flow.md → Draft adjustment step 3: a change that does not convert exactly into the line unit writes nothing for the unit.
        if (notExact) {
            item.outcome = skipped("DRAFT_ADJUSTMENT_NOT_EXACT", unitStateOf(states, item.unit));
            continue;
        }
        // BE-R2-F3 (BR28): a line above the bound of a PO line would fail the Draft PO write and roll the batch back, so the unit is
        // skipped before it (a WO above the bound exists only from before the contract bound or from a write that skipped it).
        if (lines.some((line) => line.quantity.gt(WORK_ORDER_QUANTITY_MAX))) {
            item.outcome = skipped("QUANTITY_OVER_LIMIT", unitStateOf(states, item.unit));
            continue;
        }
        const foreign = lines.filter((line) => line.currency !== "IDR");
        if (foreign.length > 0 && !snapshot) {
            item.outcome = skipped("RATE_MISSING", unitStateOf(states, item.unit), rowsOf(foreign.map((line) => line.itemId), "RATE_MISSING"));
            continue;
        }
        item.outcome = { type: "SIGNED", workOrderCount: positive.length, workOrderIds: positive.map((row) => row.id), lines, adjustment };
    }
    return classified;
};
